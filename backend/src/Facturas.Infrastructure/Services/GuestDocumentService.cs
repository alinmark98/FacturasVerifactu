using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;

namespace Facturas.Infrastructure.Services;

public sealed class GuestDocumentService : IGuestDocumentService
{
    private readonly IFacturaeXmlService _xml;
    private readonly IPdfService         _pdf;

    public GuestDocumentService(IFacturaeXmlService xml, IPdfService pdf)
    {
        _xml = xml;
        _pdf = pdf;
    }

    public async Task<GuestDocumentResult> GenerateAsync(
        GuestInvoiceRequest request,
        CancellationToken ct = default)
    {
        var computedLines = request.Lines
            .Select((l, i) => GuestComputedLine.From(l, i))
            .ToList();

        // Generate PDF and XML in parallel (both are CPU-bound / synchronous internally)
        var pdfTask = _pdf.GenerateInvoicePdfAsync(request, computedLines, ct);
        var xmlTask = _xml.GenerateXmlFromGuestAsync(request, computedLines, ct);

        await Task.WhenAll(pdfTask, xmlTask);

        var pdfBase64 = Convert.ToBase64String(await pdfTask);
        var xml       = await xmlTask;
        var fileName  = SanitizeFileName($"{request.SeriesCode}-{request.InvoiceNumber}");

        return new GuestDocumentResult(pdfBase64, xml, fileName);
    }

    private static string SanitizeFileName(string name)
    {
        var invalid = System.IO.Path.GetInvalidFileNameChars();
        return string.Concat(name.Select(c => invalid.Contains(c) ? '_' : c));
    }
}
