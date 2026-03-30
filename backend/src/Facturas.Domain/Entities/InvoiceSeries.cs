namespace Facturas.Domain.Entities;

/// <summary>
/// Tracks the last assigned invoice number for a (issuer, series) pair.
///
/// NEVER modify LastNumber directly. Always use
/// IInvoiceSeriesRepository.AcquireNextNumberAsync, which executes an atomic
/// PostgreSQL UPSERT (INSERT … ON CONFLICT DO UPDATE … RETURNING) inside the
/// handler's transaction. This guarantees:
///   - Correlative (no gaps): rollback undoes the counter increment.
///   - No duplicates: the UPSERT is serialized by PostgreSQL.
///   - Backend-generated: the frontend never sends an invoice number.
/// </summary>
public sealed class InvoiceSeries : BaseEntity
{
    public Guid   IssuerId   { get; private set; }
    public string SeriesCode { get; private set; } = default!;
    public long   LastNumber { get; private set; } = 0;

    private InvoiceSeries() { }

    /// <summary>
    /// Formats a raw counter value as the padded invoice number stored in the DB.
    /// Example: FormatNumber(1) → "0001", FormatNumber(42) → "0042".
    /// The full display number is "{SeriesCode}-{FormatNumber(n)}" e.g. "F-0001".
    /// </summary>
    public static string FormatNumber(long n) => n.ToString("D4");
}
