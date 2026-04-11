using System.Text.Json;
using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.CreateInvoice;

public sealed class CreateInvoiceCommandHandler : IRequestHandler<CreateInvoiceCommand, InvoiceDto>
{
    private readonly IInvoiceRepository       _invoices;
    private readonly IInvoiceSeriesRepository _series;
    private readonly IIssuerRepository        _issuers;
    private readonly ICustomerRepository      _customers;
    private readonly IAuditLogRepository      _auditLogs;
    private readonly IUnitOfWork              _uow;

    public CreateInvoiceCommandHandler(
        IInvoiceRepository invoices,
        IInvoiceSeriesRepository series,
        IIssuerRepository issuers,
        ICustomerRepository customers,
        IAuditLogRepository auditLogs,
        IUnitOfWork uow)
    {
        _invoices  = invoices;
        _series    = series;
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

        // ── Transaction wrapped in execution strategy ─────────────────────────
        // NpgsqlRetryingExecutionStrategy requires all operations inside a user
        // transaction to be wrapped via CreateExecutionStrategy().
        return await _uow.ExecuteInTransactionAsync(async () =>
        {
            // ── Acquire next number (atomic UPSERT, concurrent-safe) ──────────
            var invoiceNumber = await _series.AcquireNextNumberAsync(dto.IssuerId, seriesCode, ct);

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
                    l.DiscountRate))
                .ToList();

            // ── Build invoice aggregate (stays as Draft) ──────────────────────
            var invoice = Invoice.Create(
                dto.IssuerId, dto.CustomerId,
                seriesCode, invoiceNumber,
                dto.InvoiceType, dto.IssueDate, lines,
                dto.CurrencyCode, dto.ExchangeRate,
                dto.OperationDate, dto.Notes,
                dto.RectifiedInvoiceId, dto.RectificationReason,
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
        }, ct);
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
                l.TaxType, l.TaxRate, l.TaxAmount, l.TotalAmount))
            .ToList();

        return new InvoiceDto(
            invoice.Id, invoice.IssuerId, invoice.CustomerId,
            invoice.SeriesCode, invoice.InvoiceNumber,
            invoice.InvoiceType, invoice.Status,
            invoice.IssueDate, invoice.OperationDate,
            invoice.CurrencyCode, invoice.ExchangeRate,
            invoice.TotalTaxableBase, invoice.TotalTaxAmount, invoice.TotalAmount,
            invoice.Notes, invoice.RectifiedInvoiceId, invoice.RectificationReason,
            invoice.CreatedAt, lineDtos,
            customer.Name,        customer.TaxId,
            customer.Address,     customer.PostalCode,   customer.City);
    }
}
