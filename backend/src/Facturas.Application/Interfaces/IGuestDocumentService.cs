using Facturas.Application.DTOs;

namespace Facturas.Application.Interfaces;

public interface IGuestDocumentService
{
    Task<GuestDocumentResult> GenerateAsync(
        GuestInvoiceRequest request,
        CancellationToken ct = default);
}
