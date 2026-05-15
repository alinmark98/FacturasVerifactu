using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;

namespace Facturas.Infrastructure.Services;

public sealed class GuestDocumentService : IGuestDocumentService
{
    private readonly IFacturaeXmlService _xml;

    public GuestDocumentService(IFacturaeXmlService xml)
    {
        _xml = xml;
    }

    public async Task<GuestDocumentResult> GenerateAsync(
        GuestInvoiceRequest request,
        CancellationToken ct = default)
    {
        var computedLines = request.Lines
            .Select((l, i) => GuestComputedLine.From(l, i))
            .ToList();

        var xml      = await _xml.GenerateXmlFromGuestAsync(request, computedLines, ct);
        var fileName = SanitizeFileName($"{request.SeriesCode}-{request.InvoiceNumber}");

        return new GuestDocumentResult(xml, fileName);
    }

    private static string SanitizeFileName(string name)
    {
        var invalid = System.IO.Path.GetInvalidFileNameChars();
        return string.Concat(name.Select(c => invalid.Contains(c) ? '_' : c));
    }
}
