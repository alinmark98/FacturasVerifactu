using Facturas.Application.Interfaces;
using Facturas.Domain.Enums;
using MediatR;

namespace Facturas.Application.Queries.GetInvoiceQr;

public sealed class GetInvoiceQrQueryHandler : IRequestHandler<GetInvoiceQrQuery, byte[]?>
{
    private readonly IInvoiceRepository         _invoices;
    private readonly IIssuerRepository          _issuers;
    private readonly IInvoiceRecordRepository   _records;
    private readonly IQrCodeService             _qr;

    public GetInvoiceQrQueryHandler(
        IInvoiceRepository       invoices,
        IIssuerRepository        issuers,
        IInvoiceRecordRepository records,
        IQrCodeService           qr)
    {
        _invoices = invoices;
        _issuers  = issuers;
        _records  = records;
        _qr       = qr;
    }

    public async Task<byte[]?> Handle(GetInvoiceQrQuery request, CancellationToken ct)
    {
        var invoice = await _invoices.GetByIdAsync(request.InvoiceId, ct);
        if (invoice is null) return null;

        // QR only available for issued invoices (needs the VeriFactu hash).
        var altaRecord = (await _records.GetByInvoiceIdAsync(invoice.Id, ct))
            .FirstOrDefault(r => r.RecordType == RecordType.Alta);

        if (altaRecord is null) return null;

        var issuer = await _issuers.GetByIdAsync(invoice.IssuerId, ct);
        if (issuer is null) return null;

        return _qr.GenerateVerificationQrBytes(
            issuerTaxId:   issuer.TaxId,
            invoiceNumber: invoice.InvoiceNumber!, // Non-null: QR only available for issued invoices
            issueDate:     invoice.IssueDate,
            totalAmount:   invoice.TotalAmount,
            contentHash:   altaRecord.ContentHash);
    }
}
