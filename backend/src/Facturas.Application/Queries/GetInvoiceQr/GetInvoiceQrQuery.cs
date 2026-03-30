using MediatR;

namespace Facturas.Application.Queries.GetInvoiceQr;

/// <summary>
/// Returns PNG bytes of the VeriFactu verification QR for an issued invoice.
/// Returns null if the invoice exists but has not been issued yet (no InvoiceRecord).
/// </summary>
public record GetInvoiceQrQuery(Guid InvoiceId) : IRequest<byte[]?>;
