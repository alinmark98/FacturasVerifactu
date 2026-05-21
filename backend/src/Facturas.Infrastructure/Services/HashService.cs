using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Services;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// VeriFactu-compliant SHA-256 hash chain implementation.
///
/// Algorithm specification: Real Decreto 1007/2023, Annex I
///
/// The "huella" (fingerprint) is computed by:
///   1. Building a deterministic pipe-separated string from specific invoice fields.
///   2. Computing SHA-256 over the UTF-8 byte representation.
///   3. Encoding the result as UPPERCASE hexadecimal.
///
/// Field concatenation order (per Annex I):
///   IDEmisorFactura & NumSerieFactura & FechaExpedicionFactura
///   & TipoFactura & CuotaTotal & ImporteTotal
///   & Huella (previous) & FechaHoraHusoHorarioFirma
/// </summary>
public sealed class HashService : IHashService
{
    private const string FieldSeparator = "&";
    private const string DateFormat = "dd-MM-yyyy";
    private const string TimestampFormat = "dd-MM-yyyy HH:mm:ss";

    public string ComputeInvoiceHash(
        string issuerTaxId,
        string invoiceNumber,
        DateTimeOffset issueDate,
        string invoiceType,
        decimal totalTaxAmount,
        decimal totalAmount,
        string previousHash,
        DateTimeOffset generationTimestamp)
    {
        // Deterministic decimal formatting: 2 decimal places, dot separator, no thousands sep.
        var cuotaTotal  = FormatDecimal(totalTaxAmount);
        var importeTotal = FormatDecimal(totalAmount);

        // CL-005 FIX: FechaExpedicionFactura must be the invoice date in Spain local time.
        // Using issueDate.ToString() with its embedded offset (UTC) could produce the wrong
        // date for invoices near midnight UTC that fall on a different calendar day in Spain.
        var spainIssueDate = FiscalCalendar.ToSpainTime(issueDate);

        // Timestamp uses Spain's timezone offset (CET/CEST) per Annex I.
        var spainTime    = FiscalCalendar.ToSpainTime(generationTimestamp);
        var timestampStr = spainTime.ToString(TimestampFormat);
        var offsetStr    = FormatOffset(spainTime.Offset);

        // RD 1007/2023 Anexo I §2.2 — formato obligatorio KEY=VALUE&KEY=VALUE&...
        var content = string.Concat(
            "IDEmisorFactura=",           issuerTaxId,                           "&",
            "NumSerieFactura=",           invoiceNumber,                         "&",
            "FechaExpedicionFactura=",    spainIssueDate.ToString(DateFormat),   "&",
            "TipoFactura=",               invoiceType,                           "&",
            "CuotaTotal=",                cuotaTotal,                            "&",
            "ImporteTotal=",              importeTotal,                          "&",
            "Huella=",                    previousHash,                          "&",
            "FechaHoraHusoHorarioFirma=", timestampStr,                          offsetStr);

        return ComputeSha256(content);
    }

    public string ComputeSha256(string input)
    {
        var bytes = Encoding.UTF8.GetBytes(input);
        var hash  = SHA256.HashData(bytes);
        return Convert.ToHexString(hash); // Returns uppercase hex (e.g. "A3F2...")
    }

    /// <inheritdoc/>
    public bool VerifyChain(IReadOnlyList<InvoiceRecord> records)
    {
        if (records.Count == 0) return true;

        var sorted = records.OrderBy(r => r.SequenceNumber).ToList();

        for (var i = 0; i < sorted.Count; i++)
        {
            var record = sorted[i];
            var expectedPreviousHash = i == 0 ? string.Empty : sorted[i - 1].ContentHash;

            // Check 1: chain linkage — PreviousHash must point to the preceding record.
            if (record.PreviousHash != expectedPreviousHash)
                return false;

            // Check 2: content integrity — recompute ContentHash from ContentJson fields
            // and verify it matches the stored ContentHash.
            // VF-001 FIX: without this check, a tampered ContentJson with an unchanged
            // ContentHash would pass chain verification, defeating VeriFactu's tamper-evidence.
            if (!VerifyRecordContentHash(record))
                return false;
        }

        return true;
    }

    /// <inheritdoc/>
    public bool VerifyRecordContentHash(InvoiceRecord record)
    {
        try
        {
            var c = JsonSerializer.Deserialize<JsonElement>(record.ContentJson);

            var issuerTaxId   = GetStringField(c, "IssuerTaxId");
            var invoiceNumber = GetStringField(c, "InvoiceNumber");
            var invoiceType   = GetStringField(c, "InvoiceType");

            // Parse required timestamps
            var issueDateStr = GetStringField(c, "IssueDate");
            if (!DateTimeOffset.TryParse(issueDateStr, null,
                    System.Globalization.DateTimeStyles.RoundtripKind, out var issueDate))
                return false;

            var genTsStr = GetStringField(c, "GenerationTimestamp");
            if (!DateTimeOffset.TryParse(genTsStr, null,
                    System.Globalization.DateTimeStyles.RoundtripKind, out var generationTs))
                return false;

            // Parse required decimals
            if (!decimal.TryParse(GetStringField(c, "TotalTaxAmount"),
                    System.Globalization.NumberStyles.Any,
                    System.Globalization.CultureInfo.InvariantCulture,
                    out var totalTaxAmount))
                return false;

            if (!decimal.TryParse(GetStringField(c, "TotalAmount"),
                    System.Globalization.NumberStyles.Any,
                    System.Globalization.CultureInfo.InvariantCulture,
                    out var totalAmount))
                return false;

            // Recompute the hash using the same algorithm as at issuance time
            var recomputed = ComputeInvoiceHash(
                issuerTaxId, invoiceNumber, issueDate, invoiceType,
                totalTaxAmount, totalAmount,
                record.PreviousHash,   // PreviousHash is the immutable field on InvoiceRecord
                generationTs);

            return string.Equals(recomputed, record.ContentHash, StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            // Malformed ContentJson or missing required fields — treat as integrity failure.
            return false;
        }
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private static string GetStringField(JsonElement e, string name)
        => e.TryGetProperty(name, out var v) ? v.ToString() : string.Empty;

    private static string FormatDecimal(decimal value)
        => value.ToString("F2", System.Globalization.CultureInfo.InvariantCulture);

    private static string FormatOffset(TimeSpan offset)
    {
        var sign = offset >= TimeSpan.Zero ? "+" : "-";
        return $"{sign}{Math.Abs(offset.Hours):D2}:{Math.Abs(offset.Minutes):D2}";
    }
}
