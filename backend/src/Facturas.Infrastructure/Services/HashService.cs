using System.Security.Cryptography;
using System.Text;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;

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
        var cuotaTotal = FormatDecimal(totalTaxAmount);
        var importeTotal = FormatDecimal(totalAmount);

        // Timestamp uses Spain's timezone offset (CET/CEST).
        // The spec requires the local time with timezone suffix.
        var spainTime = ConvertToSpainTime(generationTimestamp);
        var timestampStr = spainTime.ToString(TimestampFormat);
        var offsetStr = FormatOffset(spainTime.Offset);

        // RD 1007/2023 Anexo I §2.2 — formato obligatorio KEY=VALUE&KEY=VALUE&...
        var content = string.Concat(
            "IDEmisorFactura=",           issuerTaxId,                    "&",
            "NumSerieFactura=",           invoiceNumber,                  "&",
            "FechaExpedicionFactura=",    issueDate.ToString(DateFormat), "&",
            "TipoFactura=",               invoiceType,                    "&",
            "CuotaTotal=",                cuotaTotal,                     "&",
            "ImporteTotal=",              importeTotal,                   "&",
            "Huella=",                    previousHash,                   "&",
            "FechaHoraHusoHorarioFirma=", timestampStr,                   offsetStr);

        return ComputeSha256(content);
    }

    public string ComputeSha256(string input)
    {
        var bytes = Encoding.UTF8.GetBytes(input);
        var hash = SHA256.HashData(bytes);
        return Convert.ToHexString(hash); // Returns uppercase hex (e.g. "A3F2...")
    }

    public bool VerifyChain(IReadOnlyList<InvoiceRecord> records)
    {
        if (records.Count == 0) return true;

        var sorted = records.OrderBy(r => r.SequenceNumber).ToList();

        for (var i = 0; i < sorted.Count; i++)
        {
            var record = sorted[i];
            var expectedPreviousHash = i == 0 ? string.Empty : sorted[i - 1].ContentHash;

            if (record.PreviousHash != expectedPreviousHash)
                return false;
        }

        return true;
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private static string FormatDecimal(decimal value)
        => value.ToString("F2", System.Globalization.CultureInfo.InvariantCulture);

    private static DateTimeOffset ConvertToSpainTime(DateTimeOffset utc)
    {
        try
        {
            var spainZone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Madrid");
            return TimeZoneInfo.ConvertTime(utc, spainZone);
        }
        catch
        {
            // Fallback: use UTC+1 (CET) if timezone data unavailable
            return utc.ToOffset(TimeSpan.FromHours(1));
        }
    }

    private static string FormatOffset(TimeSpan offset)
    {
        // Format as "+01:00" or "+02:00" (CEST)
        var sign = offset >= TimeSpan.Zero ? "+" : "-";
        return $"{sign}{Math.Abs(offset.Hours):D2}:{Math.Abs(offset.Minutes):D2}";
    }
}
