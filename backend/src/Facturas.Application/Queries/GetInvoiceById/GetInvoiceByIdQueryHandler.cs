using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Enums;
using MediatR;

namespace Facturas.Application.Queries.GetInvoiceById;

public sealed class GetInvoiceByIdQueryHandler : IRequestHandler<GetInvoiceByIdQuery, InvoiceDto?>
{
    private readonly IInvoiceRepository _invoices;

    public GetInvoiceByIdQueryHandler(IInvoiceRepository invoices)
        => _invoices = invoices;

    public async Task<InvoiceDto?> Handle(GetInvoiceByIdQuery request, CancellationToken ct)
    {
        var invoice = await _invoices.GetByIdAsync(request.InvoiceId, ct);
        if (invoice is null) return null;

        var lineDtos = invoice.Lines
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

        var rejectionError = invoice.Records
            .Where(r => r.SubmissionState is SubmissionState.Rejected or SubmissionState.Error)
            .OrderByDescending(r => r.AcknowledgedAt ?? r.CreatedAt)
            .Select(r => r.AEATResponseJson)
            .FirstOrDefault();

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
            invoice.Customer?.Name        ?? "",
            invoice.Customer?.TaxId       ?? "",
            invoice.Customer?.Address     ?? "",
            invoice.Customer?.PostalCode  ?? "",
            invoice.Customer?.City        ?? "",
            rejectionError);
    }
}
