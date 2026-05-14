using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using QuestPDF.Fluent;
using QuestPDF.Infrastructure;

namespace Facturas.Infrastructure.Services;

public sealed class PdfService : IPdfService
{
    static PdfService()
    {
        // Community license — free for revenue < $1M / open source projects.
        // Set once at startup (static constructor ensures single initialization).
        QuestPDF.Settings.License = LicenseType.Community;
    }

    public Task<byte[]> GenerateInvoicePdfAsync(
        GuestInvoiceRequest request,
        IReadOnlyList<GuestComputedLine> computedLines,
        CancellationToken ct = default)
    {
        var document = new InvoicePdfDocument(request, computedLines);
        var bytes    = document.GeneratePdf();
        return Task.FromResult(bytes);
    }
}
