using Facturas.Application.DTOs;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// QuestPDF document — generates a professional A4 invoice PDF.
/// Supports logo, IVA breakdown, IRPF (withholding), multi-line items.
/// Includes a compliance disclaimer footer for Free-tier documents.
/// </summary>
internal sealed class InvoicePdfDocument : IDocument
{
    // ── Design tokens ──────────────────────────────────────────────────────────
    private const string Primary     = "#1d4ed8"; // blue-700
    private const string PrimaryDark = "#1e3a8a"; // blue-900
    private const string RowAlt      = "#f8fafc"; // slate-50
    private const string Border      = "#e2e8f0"; // slate-200
    private const string TextMain    = "#0f172a"; // slate-900
    private const string TextMuted   = "#64748b"; // slate-500
    private const string White       = "#ffffff";

    private readonly GuestInvoiceRequest             _req;
    private readonly IReadOnlyList<GuestComputedLine> _lines;
    private readonly byte[]?                          _logoBytes;

    public InvoicePdfDocument(
        GuestInvoiceRequest req,
        IReadOnlyList<GuestComputedLine> lines)
    {
        _req   = req;
        _lines = lines;
        _logoBytes = string.IsNullOrWhiteSpace(req.LogoBase64)
            ? null
            : Convert.FromBase64String(req.LogoBase64.Contains(',')
                ? req.LogoBase64.Split(',')[1]
                : req.LogoBase64);
    }

    public DocumentMetadata GetMetadata() => new()
    {
        Title    = $"Factura {_req.SeriesCode}-{_req.InvoiceNumber}",
        Author   = _req.Issuer.Name,
        Subject  = "Factura",
        Keywords = "factura,spain,iva"
    };

    public void Compose(IDocumentContainer container)
    {
        container.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(36);
            page.DefaultTextStyle(x => x.FontSize(9).FontColor(TextMain));

            page.Header().Element(ComposeHeader);
            page.Content().Element(ComposeContent);
            page.Footer().Element(ComposeFooter);
        });
    }

    // ── Header ─────────────────────────────────────────────────────────────────

    private void ComposeHeader(IContainer c)
    {
        c.Column(col =>
        {
            col.Item().PaddingBottom(12).Row(row =>
            {
                // Left: logo or company name large
                row.RelativeItem(3).Column(inner =>
                {
                    if (_logoBytes is not null)
                    {
                        inner.Item().MaxHeight(60).MaxWidth(160).Image(_logoBytes).FitArea();
                    }
                    else
                    {
                        inner.Item()
                             .Text(_req.Issuer.TradeName ?? _req.Issuer.Name)
                             .Bold().FontSize(16).FontColor(Primary);
                    }
                    inner.Item().PaddingTop(4).Text(_req.Issuer.Name).FontSize(8).FontColor(TextMuted);
                });

                // Right: "FACTURA" + number/date
                row.RelativeItem(2).Column(inner =>
                {
                    inner.Item().AlignRight()
                         .Text("FACTURA")
                         .Bold().FontSize(22).FontColor(Primary);

                    inner.Item().AlignRight().PaddingTop(4).Table(t =>
                    {
                        t.ColumnsDefinition(c2 => { c2.RelativeColumn(); c2.RelativeColumn(); });

                        void MetaRow(string label, string value)
                        {
                            t.Cell().AlignRight().Text(label).FontSize(8).FontColor(TextMuted);
                            t.Cell().AlignRight().Text(value).Bold().FontSize(9);
                        }

                        MetaRow("Nº",    $"{_req.SeriesCode}-{_req.InvoiceNumber}");
                        MetaRow("Fecha", _req.IssueDate.ToString("dd/MM/yyyy"));
                        if (!string.IsNullOrWhiteSpace(_req.Issuer.Iban))
                            MetaRow("IBAN", FormatIban(_req.Issuer.Iban));
                    });
                });
            });

            // Divider
            col.Item().Height(1).Background(Primary);
        });
    }

    // ── Content ────────────────────────────────────────────────────────────────

    private void ComposeContent(IContainer c)
    {
        c.Column(col =>
        {
            // Parties row
            col.Item().PaddingVertical(14).Row(row =>
            {
                row.RelativeItem().Column(party =>
                {
                    party.Item().Text("EMISOR").Bold().FontSize(8).FontColor(Primary);
                    party.Item().PaddingTop(4).Element(x => ComposeParty(x,
                        _req.Issuer.Name, _req.Issuer.TaxId,
                        _req.Issuer.Address,
                        $"{_req.Issuer.PostalCode} {_req.Issuer.City}",
                        _req.Issuer.Email, _req.Issuer.Phone));
                });

                row.ConstantItem(1).Background(Border);

                row.RelativeItem().PaddingLeft(16).Column(party =>
                {
                    party.Item().Text("RECEPTOR").Bold().FontSize(8).FontColor(Primary);
                    party.Item().PaddingTop(4).Element(x => ComposeParty(x,
                        _req.Customer.Name,
                        _req.Customer.TaxId,
                        _req.Customer.Address,
                        _req.Customer.PostalCode is not null && _req.Customer.City is not null
                            ? $"{_req.Customer.PostalCode} {_req.Customer.City}" : null,
                        null, null));
                });
            });

            // Separator
            col.Item().Height(1).Background(Border);

            // Line items table
            col.Item().PaddingTop(12).Element(ComposeLineItemsTable);

            // Totals
            col.Item().PaddingTop(8).Element(ComposeTotals);

            // Notes
            if (!string.IsNullOrWhiteSpace(_req.Notes))
            {
                col.Item().PaddingTop(16).Column(n =>
                {
                    n.Item().Text("NOTAS").Bold().FontSize(8).FontColor(TextMuted);
                    n.Item().PaddingTop(3)
                            .Background(RowAlt)
                            .Padding(8)
                            .Text(_req.Notes).FontSize(8).FontColor(TextMain);
                });
            }
        });
    }

    private static void ComposeParty(
        IContainer c,
        string name, string? taxId,
        string? address, string? cityLine,
        string? email, string? phone)
    {
        c.Column(col =>
        {
            col.Item().Text(name).Bold().FontSize(9);
            if (!string.IsNullOrWhiteSpace(taxId))
                col.Item().Text($"NIF/CIF: {taxId}").FontSize(8).FontColor(TextMuted);
            if (!string.IsNullOrWhiteSpace(address))
                col.Item().Text(address).FontSize(8).FontColor(TextMuted);
            if (!string.IsNullOrWhiteSpace(cityLine))
                col.Item().Text(cityLine).FontSize(8).FontColor(TextMuted);
            if (!string.IsNullOrWhiteSpace(email))
                col.Item().Text(email).FontSize(8).FontColor(TextMuted);
            if (!string.IsNullOrWhiteSpace(phone))
                col.Item().Text(phone).FontSize(8).FontColor(TextMuted);
        });
    }

    private void ComposeLineItemsTable(IContainer c)
    {
        c.Table(table =>
        {
            table.ColumnsDefinition(cols =>
            {
                cols.RelativeColumn(5);    // Descripción
                cols.RelativeColumn(1.2f); // Cant.
                cols.RelativeColumn(1.8f); // P. Unit.
                cols.RelativeColumn(1f);   // IVA %
                cols.RelativeColumn(1f);   // Desc. %
                cols.RelativeColumn(2f);   // Total
            });

            // Header
            string[] headers = { "Descripción", "Cant.", "P. Unit.", "IVA %", "Desc. %", "Total" };
            table.Header(header =>
            {
                foreach (var h in headers)
                {
                    header.Cell()
                          .Background(Primary).Padding(6)
                          .Text(h).Bold().FontSize(8).FontColor(White);
                }
            });

            // Rows
            bool alt = false;
            foreach (var line in _lines.OrderBy(l => l.LineNumber))
            {
                var bg = alt ? RowAlt : White;
                alt = !alt;

                void Cell(string text, bool rightAlign = false)
                {
                    var cell = table.Cell().Background(bg).Padding(5);
                    var txt  = cell.Text(text).FontSize(8);
                    if (rightAlign)
                        cell.AlignRight().Text(text).FontSize(8);
                    else
                        cell.Text(text).FontSize(8);
                }

                table.Cell().Background(bg).Padding(5).Text(line.Description).FontSize(8);
                table.Cell().Background(bg).Padding(5).AlignRight().Text(FormatQty(line.Quantity)).FontSize(8);
                table.Cell().Background(bg).Padding(5).AlignRight().Text(FormatMoney(line.UnitPriceWithoutTax)).FontSize(8);
                table.Cell().Background(bg).Padding(5).AlignCenter().Text($"{line.TaxRate:0.##}%").FontSize(8);
                table.Cell().Background(bg).Padding(5).AlignCenter()
                     .Text(line.DiscountRate > 0 ? $"{line.DiscountRate:0.##}%" : "—").FontSize(8);
                table.Cell().Background(bg).Padding(5).AlignRight().Text(FormatMoney(line.TotalAmount)).Bold().FontSize(8);
            }
        });
    }

    private void ComposeTotals(IContainer c)
    {
        var totalTaxableBase = _lines.Sum(l => l.TaxableBase);
        var totalWithholding = _lines.Sum(l => l.WithholdingAmount);
        var total            = _lines.Sum(l => l.TotalAmount);

        c.Row(row =>
        {
            row.RelativeItem(3); // spacer

            row.RelativeItem(2).Column(col =>
            {
                col.Item().Height(1).Background(Border);

                void TotalRow(string label, string value, bool bold = false, string? bg = null)
                {
                    var item = col.Item();
                    if (bg is not null) item = item.Background(bg);

                    item.Row(r =>
                    {
                        r.RelativeItem().PaddingLeft(8).PaddingVertical(4)
                         .Text(label).FontSize(9).FontColor(bold ? TextMain : TextMuted)
                         .BoldIf(bold);
                        r.ConstantItem(90).AlignRight().PaddingRight(8).PaddingVertical(4)
                         .Text(value).FontSize(9).BoldIf(bold);
                    });
                }

                TotalRow("Base imponible", FormatMoney(totalTaxableBase));

                // IVA breakdown per rate
                foreach (var g in _lines.GroupBy(l => l.TaxRate).OrderBy(g => g.Key))
                {
                    var groupTax = g.Sum(l => l.TaxAmount);
                    TotalRow($"IVA {g.Key:0.##}%", FormatMoney(groupTax));
                }

                if (totalWithholding > 0)
                    TotalRow("IRPF (retención)", $"- {FormatMoney(totalWithholding)}");

                col.Item().Height(1).Background(Border);

                TotalRow("TOTAL", FormatMoney(total), bold: true, bg: Primary.Replace("#", "#") + "1a");

                // Show currency if not EUR
                if (_req.CurrencyCode != "EUR")
                    col.Item().AlignRight().PaddingRight(8)
                              .Text(_req.CurrencyCode).FontSize(7).FontColor(TextMuted);
            });
        });
    }

    // ── Footer ─────────────────────────────────────────────────────────────────

    private void ComposeFooter(IContainer c)
    {
        c.BorderTop(1).BorderColor(Border).PaddingTop(6).Column(col =>
        {
            col.Item().Row(row =>
            {
                row.RelativeItem().Text(text =>
                {
                    text.Span("⚠ Documento NO registrado en VeriFactu (AEAT). ")
                        .FontSize(7).FontColor(TextMuted);
                    text.Span("Activa el Plan Compliance en facturas.app para cumplimiento fiscal oficial.")
                        .FontSize(7).FontColor(TextMuted);
                });

                row.ConstantItem(80).AlignRight()
                   .Text(text =>
                   {
                       text.Span("facturas.app").FontSize(7).FontColor(Primary);
                       text.Span($" · Pág. ").FontSize(7).FontColor(TextMuted);
                       text.CurrentPageNumber().FontSize(7).FontColor(TextMuted);
                       text.Span(" / ").FontSize(7).FontColor(TextMuted);
                       text.TotalPages().FontSize(7).FontColor(TextMuted);
                   });
            });
        });
    }

    // ── Helpers ────────────────────────────────────────────────────────────────

    private static string FormatMoney(decimal v)
        => v.ToString("N2", System.Globalization.CultureInfo.GetCultureInfo("es-ES")) + " €";

    private static string FormatQty(decimal v)
        => v == Math.Floor(v) ? v.ToString("0") : v.ToString("0.##");

    private static string FormatIban(string iban)
    {
        var clean = iban.Replace(" ", "").ToUpperInvariant();
        return string.Concat(clean.Select((c, i) => i > 0 && i % 4 == 0 ? " " + c : c.ToString()));
    }
}

internal static class TextStyleExtensions
{
    public static TextSpanDescriptor BoldIf(this TextSpanDescriptor t, bool bold)
        => bold ? t.Bold() : t;
}
