using Facturas.Application.DTOs;

namespace Facturas.Application.Interfaces;

public interface IPdfService
{
    Task<byte[]> GenerateInvoicePdfAsync(
        GuestInvoiceRequest request,
        IReadOnlyList<GuestComputedLine> computedLines,
        CancellationToken ct = default);
}
