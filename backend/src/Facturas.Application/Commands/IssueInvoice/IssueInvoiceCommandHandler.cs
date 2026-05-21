using System.Text.Json;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using MediatR;
using Microsoft.Extensions.Logging;

// ARCHITECTURE NOTE:
// IssueInvoiceCommandHandler orchestrates the lifecycle transition from Draft to Issued.
// The behaviour forks based on the issuer's ComplianceMode:
//
//   ComplianceMode.None       → Simple issuance: number assigned, document locked.
//                               No InvoiceRecord, no hash chain, no AEAT submission.
//                               Appropriate for Starter plan / non-mandated businesses.
//
//   ComplianceMode.LocalChain → As None, PLUS: InvoiceRecord created + hash computed.
//                               Record is never submitted to AEAT (worker skips it).
//                               Provides tamper-evident local audit trail.
//
//   ComplianceMode.VeriFactu  → Full compliance: InvoiceRecord + hash + AEAT submission.
//                               Worker picks up Pending records and submits via SOAP.


namespace Facturas.Application.Commands.IssueInvoice;

public sealed class IssueInvoiceCommandHandler
    : IRequestHandler<IssueInvoiceCommand, IssueInvoiceResult>
{
    private readonly IInvoiceRepository            _invoices;
    private readonly IInvoiceRecordRepository      _records;
    private readonly IInvoiceSeriesRepository      _series;
    private readonly IIssuerRepository             _issuers;
    private readonly ICustomerRepository           _customers;
    private readonly IAuditLogRepository           _auditLogs;
    private readonly IHashService                  _hashService;
    private readonly IFeatureGateService           _featureGate;
    private readonly IUnitOfWork                   _uow;
    private readonly ILogger<IssueInvoiceCommandHandler> _logger;

    public IssueInvoiceCommandHandler(
        IInvoiceRepository invoices,
        IInvoiceRecordRepository records,
        IInvoiceSeriesRepository series,
        IIssuerRepository issuers,
        ICustomerRepository customers,
        IAuditLogRepository auditLogs,
        IHashService hashService,
        IFeatureGateService featureGate,
        IUnitOfWork uow,
        ILogger<IssueInvoiceCommandHandler> logger)
    {
        _invoices    = invoices;
        _records     = records;
        _series      = series;
        _issuers     = issuers;
        _customers   = customers;
        _auditLogs   = auditLogs;
        _hashService = hashService;
        _featureGate = featureGate;
        _uow         = uow;
        _logger      = logger;
    }

    public async Task<IssueInvoiceResult> Handle(
        IssueInvoiceCommand command, CancellationToken ct)
    {
        var invoice = await _invoices.GetByIdAsync(command.InvoiceId, ct)
            ?? throw new DomainException("INVOICE_NOT_FOUND",
                $"Invoice '{command.InvoiceId}' not found.");

        // CA-001: Defense-in-depth tenant check. The controller performs an IDOR guard,
        // but handlers must be safe even when invoked outside the HTTP pipeline (tests, workers).
        // IssuerId == default(Guid) means the caller did not provide one (legacy path) — skip.
        if (command.IssuerId != default && invoice.IssuerId != command.IssuerId)
            throw new DomainException("INVOICE_TENANT_MISMATCH",
                "Invoice does not belong to the requesting tenant.");

        var issuer = await _issuers.GetByIdAsync(invoice.IssuerId, ct)
            ?? throw new DomainException("ISSUER_NOT_FOUND",
                $"Issuer '{invoice.IssuerId}' not found.");

        // ── Plan gate: only Starter+ can issue official invoices ─────────────
        if (!_featureGate.CanIssueInvoices(issuer.Plan))
            throw new DomainException("PLAN_UPGRADE_REQUIRED",
                $"El plan '{issuer.Plan}' no permite emitir facturas oficiales. " +
                "Activa el plan Starter o superior.");

        var customer = await _customers.GetByIdAsync(invoice.CustomerId, ct);

        // ── Transaction wrapped in execution strategy ─────────────────────────
        // NpgsqlRetryingExecutionStrategy requires all operations (including queries)
        // inside a user transaction to be wrapped via CreateExecutionStrategy().
        return await _uow.ExecuteInTransactionAsync(async () =>
        {
            // ── Assign invoice number (atomic, gap-free — RD 1007/2023 Art. 3.9) ──
            // Number is acquired HERE, inside the transaction, so that:
            //   1. A cancelled Draft never consumes a number → no gaps.
            //   2. If anything below fails, the transaction rolls back and the
            //      counter reverts, keeping the sequence gap-free.
            var invoiceNumber = await _series.AcquireNextNumberAsync(
                invoice.IssuerId, invoice.SeriesCode, ct);
            invoice.AssignNumber(invoiceNumber);

            // Transition state: Draft → Issued
            invoice.MarkAsIssued();

            // ── Marcar la factura original como Rectificada al emitir una rectificativa ──
            // VERIFACTU FIX: la rectificativa (R1–R5) ES el mecanismo de corrección en VeriFactu.
            // NO se crea registro Anulacion para la original — AEAT la mantiene como Aceptada.
            // Solo se actualiza el estado local a "Rectified" para distinguirlo de una
            // cancelación explícita (Anulacion). RD 1007/2023 — la rectificativa es el
            // documento fiscal que corrige, no una anulación independiente.
            var isRectificative = invoice.InvoiceType is InvoiceType.R1 or InvoiceType.R2
                or InvoiceType.R3 or InvoiceType.R4 or InvoiceType.R5;

            if (isRectificative && invoice.RectifiedInvoiceId.HasValue)
            {
                var original = await _invoices.GetByIdAsync(invoice.RectifiedInvoiceId.Value, ct);
                if (original is not null &&
                    original.Status is not InvoiceStatus.Cancelled and not InvoiceStatus.Rectified)
                {
                    // If the original was a Draft (never registered in VeriFactu), cancel it.
                    // If it was already issued/submitted/accepted, mark as Rectified (not Cancelled)
                    // so we don't create an Anulacion record that AEAT has never seen.
                    if (original.Status == InvoiceStatus.Draft)
                        original.Cancel();
                    else
                        original.MarkAsRectified();

                    var action = original.Status == InvoiceStatus.Cancelled
                        ? "INVOICE_DISCARDED_BY_RECTIFICATION"
                        : "INVOICE_RECTIFIED";

                    var auditOriginal = AuditLog.Create(
                        "Invoice", original.Id, action,
                        command.UserId, command.UserEmail,
                        JsonSerializer.Serialize(new
                        {
                            RectificativeId     = invoice.Id,
                            RectificativeNumber = $"{invoice.SeriesCode}-{invoiceNumber}",
                        }),
                        command.IpAddress);
                    await _auditLogs.AddAsync(auditOriginal, ct);
                }
            }

            // ── Compliance mode gate ──────────────────────────────────────────────
            // ComplianceMode.None → simple issuance only. No hash chain, no AEAT.
            // The invoice is issued (numbered + locked) but no InvoiceRecord is created.
            // This is the correct behaviour for Starter plan / non-mandated businesses.
            if (!_featureGate.RequiresHashChain(issuer.ComplianceMode))
            {
                _logger.LogInformation(
                    "Issuance: issuer {IssuerId} has ComplianceMode={Mode} — " +
                    "simple issuance only, no hash chain created.",
                    issuer.Id, issuer.ComplianceMode);

                var simpleAudit = AuditLog.Create(
                    "Invoice", invoice.Id, "INVOICE_ISSUED_SIMPLE",
                    command.UserId, command.UserEmail,
                    JsonSerializer.Serialize(new
                    {
                        InvoiceNumber = invoiceNumber,
                        invoice.TotalAmount,
                        ComplianceMode = issuer.ComplianceMode.ToString(),
                    }),
                    command.IpAddress);
                await _auditLogs.AddAsync(simpleAudit, ct);

                await _uow.SaveChangesAsync(ct);
                return new IssueInvoiceResult(invoice.Id, string.Empty, DateTimeOffset.UtcNow);
            }

            if (!_featureGate.RequiresAeatSubmission(issuer.ComplianceMode))
            {
                _logger.LogInformation(
                    "VeriFactu: issuer {IssuerId} has ComplianceMode=LocalChain — " +
                    "hash chain maintained locally, NOT submitted to AEAT.",
                    issuer.Id);
            }

            // ── Acquire VeriFactu sequence number + previous hash (atomic, concurrent-safe) ──
            // CONC-001 FIX: Uses pg_advisory_xact_lock to serialize hash chain operations
            // per issuer. Replaces the previous two-step (GetLatestByIssuerAsync +
            // AcquireNextVeriFactuSequenceAsync) that had a race condition under concurrency.
            var now = DateTimeOffset.UtcNow;
            var (sequenceNumber, previousHash, prevContentJson) =
                await _series.AcquireNextVeriFactuSequenceWithPreviousHashAsync(invoice.IssuerId, ct);

            // ── Build hash chain ──────────────────────────────────────────────
            var contentHash = _hashService.ComputeInvoiceHash(
                issuerTaxId:         issuer.TaxId,
                invoiceNumber:       invoiceNumber,
                issueDate:           invoice.IssueDate,
                invoiceType:         invoice.InvoiceType.ToString(),
                totalTaxAmount:      invoice.TotalTaxAmount,
                totalAmount:         invoice.TotalAmount,
                previousHash:        previousHash,
                generationTimestamp: now);

            // ── Desglose de IVA por tipo (obligatorio en SOAP Desglose — RD 1007/2023 Anexo II) ──
            var vatGroups = invoice.Lines
                .GroupBy(l => l.TaxRate)
                .OrderBy(g => g.Key)
                .Select(g => new
                {
                    TaxRate    = g.Key,
                    BaseAmount = Math.Round(g.Sum(l => l.TaxableBase), 2, MidpointRounding.AwayFromZero),
                    TaxAmount  = Math.Round(g.Sum(l => l.TaxAmount),   2, MidpointRounding.AwayFromZero)
                })
                .ToList();

            // ── Datos del registro anterior para Encadenamiento SOAP (RD 1007/2023 Anexo I §3) ──
            // CONC-001 FIX: prevContentJson now comes from the atomic acquisition above —
            // no separate GetLatestByIssuerAsync call needed.
            string? prevInvoiceNumber = null;
            string? prevIssueDate     = null;
            if (prevContentJson is not null)
            {
                try
                {
                    var prevC = JsonSerializer.Deserialize<JsonElement>(prevContentJson);
                    prevInvoiceNumber = prevC.TryGetProperty("InvoiceNumber", out var pn) ? pn.GetString() : null;
                    prevIssueDate     = prevC.TryGetProperty("IssueDate",     out var pd) ? pd.GetString() : null;
                }
                catch { /* no crítico — encadenamiento usa Huella como fallback */ }
            }

            var contentJson = JsonSerializer.Serialize(new
            {
                InvoiceNumber        = invoiceNumber,
                invoice.SeriesCode,
                InvoiceType          = invoice.InvoiceType.ToString(),
                IssueDate            = invoice.IssueDate.ToString("O"),
                IssuerTaxId          = issuer.TaxId,
                IssuerName           = issuer.Name,
                CustomerTaxId        = customer?.TaxId ?? "",
                CustomerName         = customer?.Name  ?? "",
                DescripcionOperacion = !string.IsNullOrWhiteSpace(invoice.Notes)
                                       ? invoice.Notes
                                       : $"Factura {invoice.InvoiceType} {invoiceNumber}",
                invoice.TotalTaxableBase,
                invoice.TotalTaxAmount,
                invoice.TotalAmount,
                invoice.CurrencyCode,
                VatGroups            = vatGroups,
                // Timestamp exacto usado en el hash — para FechaHoraHusoHorarioFirma en SOAP
                GenerationTimestamp  = now.ToString("O"),
                // Datos del registro anterior para EncadenamientoFacturaAnterior
                PreviousInvoiceNumber = prevInvoiceNumber,
                PreviousIssuerTaxId   = issuer.TaxId,
                PreviousIssueDate     = prevIssueDate,
            });

            var record = InvoiceRecord.Create(
                invoice.IssuerId,
                invoice.Id,
                RecordType.Alta,
                sequenceNumber,
                contentHash,
                previousHash,
                contentJson,
                command.UserId,
                invoice.IssueDate);

            await _records.AddAsync(record, ct);

            var audit = AuditLog.Create(
                "Invoice", invoice.Id, "INVOICE_ISSUED",
                command.UserId, command.UserEmail,
                JsonSerializer.Serialize(new
                {
                    InvoiceNumber = invoiceNumber,
                    invoice.TotalAmount,
                    Hash = contentHash[..Math.Min(16, contentHash.Length)]
                }),
                command.IpAddress);
            await _auditLogs.AddAsync(audit, ct);

            await _uow.SaveChangesAsync(ct);

            return new IssueInvoiceResult(invoice.Id, contentHash, now);
        }, ct);
    }
}
