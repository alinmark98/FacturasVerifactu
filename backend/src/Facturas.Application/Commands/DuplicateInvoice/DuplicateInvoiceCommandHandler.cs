using System.Text.Json;
using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.DuplicateInvoice;

public sealed class DuplicateInvoiceCommandHandler
    : IRequestHandler<DuplicateInvoiceCommand, InvoiceDto>
{
    private readonly IInvoiceRepository  _invoices;
    private readonly ICustomerRepository _customers;
    private readonly IAuditLogRepository _auditLogs;
    private readonly IUnitOfWork         _uow;

    public DuplicateInvoiceCommandHandler(
        IInvoiceRepository  invoices,
        ICustomerRepository customers,
        IAuditLogRepository auditLogs,
        IUnitOfWork         uow)
    {
        _invoices  = invoices;
        _customers = customers;
        _auditLogs = auditLogs;
        _uow       = uow;
    }

    public async Task<InvoiceDto> Handle(DuplicateInvoiceCommand command, CancellationToken ct)
    {
        var source = await _invoices.GetByIdWithLinesAsync(command.SourceInvoiceId, ct)
            ?? throw new DomainException("INVOICE_NOT_FOUND",
                $"Invoice '{command.SourceInvoiceId}' not found.");

        var customer = await _customers.GetByIdAsync(source.CustomerId, ct)
            ?? throw new DomainException("CUSTOMER_NOT_FOUND",
                $"Customer '{source.CustomerId}' not found.");

        // Use today as the issue date on the duplicate — the user can edit it before issuing
        var today     = DateTimeOffset.UtcNow;
        var newId     = Guid.NewGuid();

        var newLines = source.Lines
            .OrderBy(l => l.LineNumber)
            .Select((l, i) => InvoiceLine.Create(
                newId, i + 1,
                l.Description,
                l.Quantity,
                l.UnitPriceWithoutTax,
                l.TaxType,
                l.TaxRate,
                l.DiscountRate,
                l.WithholdingRate))
            .ToList();

        var duplicate = Invoice.Create(
            source.IssuerId,
            source.CustomerId,
            source.SeriesCode,
            source.InvoiceType,
            today,
            newLines,
            source.CurrencyCode,
            source.ExchangeRate,
            operationDate:        null,
            notes:                source.Notes,
            rectifiedInvoiceId:   null,     // duplicates are new documents, not rectifications
            rectificationReason:  null,
            rectificationMethod:  null,
            id: newId);

        await _invoices.AddAsync(duplicate, ct);

        var audit = AuditLog.Create(
            "Invoice", duplicate.Id, "INVOICE_DUPLICATED",
            command.UserId, command.UserEmail,
            JsonSerializer.Serialize(new
            {
                SourceInvoiceId     = source.Id,
                SourceInvoiceNumber = source.InvoiceNumber,
                duplicate.TotalAmount,
            }),
            command.IpAddress);
        await _auditLogs.AddAsync(audit, ct);

        await _uow.SaveChangesAsync(ct);

        return MapToDto(duplicate, newLines, customer);
    }

    private static InvoiceDto MapToDto(
        Invoice invoice, List<InvoiceLine> lines, Domain.Entities.Customer customer)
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
            customer.Name, customer.TaxId,
            customer.Address, customer.PostalCode, customer.City,
            AeatRejectionError: null);
    }
}
