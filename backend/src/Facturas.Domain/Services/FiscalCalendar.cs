namespace Facturas.Domain.Services;

/// <summary>
/// Centralizes all fiscal-calendar calculations for Spanish tax legislation.
///
/// LEGAL BASIS:
///   - Código de Comercio (CCom) Art. 30: accounting records retained for 6 years
///     from the close of the accounting year (31-Dec) in which they were created.
///   - RD 1007/2023 Art. 3.6: VeriFactu audit logs retained for at least 4 years.
///   - RD 1007/2023 Annex I: hash timestamps must use Spain local time with offset.
///
/// TZ NOTE:
///   Spain observes CET (UTC+1) in winter and CEST (UTC+2) in summer.
///   All date calculations that determine the fiscal year must use Spain local time
///   to avoid misclassifying invoices issued at UTC midnight into the wrong year.
///   Fallback to UTC+1 (CET, winter time) when IANA timezone data is unavailable
///   (e.g. Windows without timezone database, Docker slim images without tzdata).
/// </summary>
public static class FiscalCalendar
{
    private const string SpainTimezoneId = "Europe/Madrid";

    // ── Public API ────────────────────────────────────────────────────────────

    /// <summary>
    /// Returns the fiscal year (in Spain local time) for the given DateTimeOffset.
    /// </summary>
    public static int FiscalYear(DateTimeOffset date)
        => ToSpainTime(date).Year;

    /// <summary>
    /// Returns midnight on 31-Dec of the fiscal year that contains <paramref name="date"/>,
    /// expressed as a UTC DateTimeOffset.
    ///
    /// Example: date = 2024-12-31 23:30 UTC (= 2025-01-01 00:30 CET)
    ///          → fiscal year 2025 → end = 2025-12-31 23:59:59 UTC
    /// </summary>
    public static DateTimeOffset EndOfFiscalYear(DateTimeOffset date)
    {
        var year = FiscalYear(date);
        return new DateTimeOffset(year, 12, 31, 23, 59, 59, TimeSpan.Zero);
    }

    /// <summary>
    /// Calculates the mandatory retention deadline for an invoice or fiscal record.
    /// CCom Art. 30: 6 years from the close of the accounting year of issue.
    /// </summary>
    public static DateTimeOffset InvoiceRetainUntil(DateTimeOffset issueDate)
        => EndOfFiscalYear(issueDate).AddYears(6);

    /// <summary>
    /// Calculates the mandatory retention deadline for an audit log entry.
    /// RD 1007/2023 Art. 3.6: at least 4 years from the close of the fiscal year
    /// in which the event occurred.
    /// </summary>
    public static DateTimeOffset AuditLogRetainUntil(DateTimeOffset eventDate)
        => EndOfFiscalYear(eventDate).AddYears(4);

    /// <summary>
    /// Converts a UTC (or any-offset) DateTimeOffset to Spain local time (CET/CEST).
    /// Required for VeriFactu hash timestamps (FechaHoraHusoHorarioFirma) and for
    /// determining the correct fiscal year of an invoice issued near midnight UTC.
    /// </summary>
    public static DateTimeOffset ToSpainTime(DateTimeOffset date)
    {
        try
        {
            var zone = TimeZoneInfo.FindSystemTimeZoneById(SpainTimezoneId);
            return TimeZoneInfo.ConvertTime(date, zone);
        }
        catch
        {
            // Fallback: UTC+1 (CET, Spain winter time) — conservative; CEST (UTC+2) invoices
            // issued between 00:00–01:00 CEST could land in the wrong fiscal year, but this
            // is an edge case and only affects systems with no timezone database installed.
            return date.ToOffset(TimeSpan.FromHours(1));
        }
    }
}
