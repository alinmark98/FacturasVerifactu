using System.Text.Json;
using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.CreateInvoice;

public sealed class CreateInvoiceCommandHandler : IRequestHandler<CreateInvoiceCommand, InvoiceDto>
{
    private readonly IInvoiceRepository  _invoices;
    private readonly IIssuerRepository   _issuers;
    private readonly ICustomerRepository _customers;
    private readonly IAuditLogRepository _auditLogs;
    private readonly IUnitOfWork         _uow;

    public CreateInvoiceCommandHandler(
        IInvoiceRepository invoices,
        IIssuerRepository issuers,
        ICustomerRepository customers,
        IAuditLogRepository auditLogs,
        IUnitOfWork uow)
    {
        _invoices  = invoices;
        _issuers   = issuers;
        _customers = customers;
        _auditLogs = auditLogs;
        _uow       = uow;
    }

    public async Task<InvoiceDto> Handle(CreateInvoiceCommand command, CancellationToken ct)
    {
        var dto = command.Dto;

        // ── Validate referenced entities ──────────────────────────────────────
        var issuer = await _issuers.GetByIdAsync(dto.IssuerId, ct)
            ?? throw new DomainException("ISSUER_NOT_FOUND",
                $"Issuer '{dto.IssuerId}' not found.");

        var customer = await _customers.GetByIdAsync(dto.CustomerId, ct)
            ?? throw new DomainException("CUSTOMER_NOT_FOUND",
                $"Customer '{dto.CustomerId}' not found.");

        if (customer.IssuerId != dto.IssuerId)
            throw new DomainException("CUSTOMER_ISSUER_MISMATCH",
                "Customer does not belong to the specified issuer.");

        var seriesCode = dto.SeriesCode.Trim().ToUpperInvariant();

        // VAL: "__VFT__" is reserved as the internal VeriFactu sequence counter in
        // InvoiceSeriesRepository. A user invoice using this series code would corrupt
        // the global VeriFactu sequence, breaking the hash chain for the entire issuer.
        if (seriesCode == "__VFT__")
            throw new DomainException("INVOICE_SERIES_RESERVED",
                "La serie \"__VFT__\" está reservada para uso interno del sistema VeriFactu " +
                "y no puede utilizarse en facturas. Elige un código de serie diferente.");

        // LEG-003: RD 1619/2012 Art. 15 — rectificativa date must not precede the original.
        var isRectifying = dto.InvoiceType is Domain.Enums.InvoiceType.R1 or Domain.Enums.InvoiceType.R2
            or Domain.Enums.InvoiceType.R3 or Domain.Enums.InvoiceType.R4 or Domain.Enums.InvoiceType.R5;

        if (isRectifying && dto.RectifiedInvoiceId.HasValue)
        {
            var original = await _invoices.GetByIdAsync(dto.RectifiedInvoiceId.Value, ct);
            if (original is not null && dto.IssueDate < original.IssueDate)
                throw new DomainException("INVOICE_RECTIFICATION_DATE_INVALID",
                    $"La fecha de la factura rectificativa ({dto.IssueDate:yyyy-MM-dd}) " +
                    $"no puede ser anterior a la de la factura original ({original.IssueDate:yyyy-MM-dd}). " +
                    "RD 1619/2012 Art. 15.");
        }

        // No transaction needed: draft creation is a simple insert with no number acquisition.
        // The invoice number is assigned atomically inside IssueInvoiceCommandHandler.
        {
            // ── Build lines ───────────────────────────────────────────────────
            var invoiceId = Guid.NewGuid();
            var lines = dto.Lines
                .Select((l, i) => InvoiceLine.Create(
                    invoiceId, i + 1,
                    l.Description,
                    l.Quantity,
                    l.UnitPriceWithoutTax,
                    l.TaxType,
                    l.TaxRate,
                    l.DiscountRate,
                    l.WithholdingRate))
                .ToList();

            // ── Parse RectificationMethod string → enum ───────────────────────
            Domain.Enums.RectificationMethod? rectMethod = null;
            if (!string.IsNullOrWhiteSpace(dto.RectificationMethod) &&
                Enum.TryParse<Domain.Enums.RectificationMethod>(
                    dto.RectificationMethod, ignoreCase: true, out var parsed))
            {
                rectMethod = parsed;
            }

            // ── Build invoice aggregate (Draft — no invoice number yet) ───────
            var invoice = Invoice.Create(
                dto.IssuerId, dto.CustomerId,
                seriesCode,
                dto.InvoiceType, dto.IssueDate, lines,
                dto.CurrencyCode, dto.ExchangeRate,
                dto.OperationDate, dto.Notes,
                dto.RectifiedInvoiceId, dto.RectificationReason,
                rectificationMethod: rectMethod,
                id: invoiceId);

            // ── Persist ───────────────────────────────────────────────────────
            await _invoices.AddAsync(invoice, ct);

            var audit = AuditLog.Create(
                "Invoice", invoice.Id, "INVOICE_DRAFT_CREATED",
                command.UserId, command.UserEmail,
                JsonSerializer.Serialize(new
                {
                    invoice.SeriesCode,
                    invoice.InvoiceNumber,
                    invoice.TotalAmount,
                    Status = "Draft"
                }),
                command.IpAddress);
            await _auditLogs.AddAsync(audit, ct);

            await _uow.SaveChangesAsync(ct);

            return MapToDto(invoice, lines, customer);
        }
    }

    private static InvoiceDto MapToDto(Invoice invoice, List<InvoiceLine> lines, Domain.Entities.Customer customer)
    {
        var lineDtos = lines
            .OrderBy(l => l.LineNumber)
            .Select(l => new InvoiceLineDto(
                l.Id, l.LineNumber, l.Description,
                l.Quantity, l.UnitPriceWithoutTax,
                l.DiscountRate, l.DiscountAmount,
                l.GrossAmount, l.TaxableBase,
                l.TaxType, l.TaxRate, l.TaxAmount,
                l.WithholdingRate, l.WithholdingAmount,
                l.TotalAmount))
            .ToList();

        return new InvoiceDto(
            invoice.Id, invoice.IssuerId, invoice.CustomerId,
            invoice.SeriesCode, invoice.InvoiceNumber,
            invoice.InvoiceType, invoice.Status,
            invoice.IssueDate, invoice.OperationDate,
            invoice.CurrencyCode, invoice.ExchangeRate,
            invoice.TotalTaxableBase, invoice.TotalTaxAmount, invoice.TotalWithholdingAmount,
            invoice.TotalAmount,
            invoice.Notes, invoice.RectifiedInvoiceId, invoice.RectificationReason,
            invoice.CreatedAt, lineDtos,
            customer.Name,        customer.TaxId,
            customer.Address,     customer.PostalCode,   customer.City,
            AeatRejectionError: null);
    }
}
