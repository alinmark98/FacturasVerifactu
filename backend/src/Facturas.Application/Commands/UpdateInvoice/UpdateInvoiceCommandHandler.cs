using System.Text.Json;
using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Commands.UpdateInvoice;

public sealed class UpdateInvoiceCommandHandler
    : IRequestHandler<UpdateInvoiceCommand, InvoiceDto>
{
    private readonly IInvoiceRepository  _invoices;
    private readonly ICustomerRepository _customers;
    private readonly IAuditLogRepository _auditLogs;
    private readonly IUnitOfWork         _uow;

    public UpdateInvoiceCommandHandler(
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

    public async Task<InvoiceDto> Handle(UpdateInvoiceCommand command, CancellationToken ct)
    {
        var dto = command.Dto;

        // Load with lines so EF Core can track orphan deletions
        var invoice = await _invoices.GetByIdWithLinesAsync(command.InvoiceId, ct)
            ?? throw new DomainException("INVOICE_NOT_FOUND",
                $"Invoice '{command.InvoiceId}' not found.");

        var customer = await _customers.GetByIdAsync(dto.CustomerId, ct)
            ?? throw new DomainException("CUSTOMER_NOT_FOUND",
                $"Customer '{dto.CustomerId}' not found.");

        if (customer.IssuerId != invoice.IssuerId)
            throw new DomainException("CUSTOMER_ISSUER_MISMATCH",
                "Customer does not belong to the same issuer as the invoice.");

        Domain.Enums.RectificationMethod? rectMethod = null;
        if (!string.IsNullOrWhiteSpace(dto.RectificationMethod) &&
            Enum.TryParse<Domain.Enums.RectificationMethod>(
                dto.RectificationMethod, ignoreCase: true, out var parsed))
        {
            rectMethod = parsed;
        }

        var newLines = dto.Lines
            .Select((l, i) => InvoiceLine.Create(
                invoice.Id, i + 1,
                l.Description,
                l.Quantity,
                l.UnitPriceWithoutTax,
                l.TaxType,
                l.TaxRate,
                l.DiscountRate,
                l.WithholdingRate))
            .ToList();

        // Domain enforces Draft-only constraint
        invoice.UpdateDraft(
            dto.CustomerId,
            dto.SeriesCode,
            dto.InvoiceType,
            dto.IssueDate,
            newLines,
            dto.CurrencyCode,
            dto.ExchangeRate,
            dto.OperationDate,
            dto.Notes,
            dto.RectificationReason,
            rectMethod);

        var audit = AuditLog.Create(
            "Invoice", invoice.Id, "INVOICE_DRAFT_UPDATED",
            command.UserId, command.UserEmail,
            JsonSerializer.Serialize(new
            {
                invoice.SeriesCode,
                invoice.TotalAmount,
                LineCount = newLines.Count,
            }),
            command.IpAddress);
        await _auditLogs.AddAsync(audit, ct);

        await _uow.SaveChangesAsync(ct);

        return MapToDto(invoice, newLines, customer);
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
