namespace Facturas.Application.Interfaces;

public interface IInvoiceSeriesRepository
{
    /// <summary>
    /// Atomically acquires the next invoice number for (issuerId, seriesCode).
    ///
    /// Uses PostgreSQL INSERT … ON CONFLICT DO UPDATE … RETURNING, which is
    /// serialized at the DB level — no two concurrent transactions can receive
    /// the same number.
    ///
    /// MUST be called inside an active database transaction so that a failed
    /// invoice creation rolls back the counter increment (ensuring gap-free
    /// numbering as required by RD 1007/2023 Art. 3.9).
    ///
    /// Returns the zero-padded 4-digit number string, e.g. "0001", "0042".
    /// </summary>
    Task<string> AcquireNextNumberAsync(
        Guid issuerId, string seriesCode, CancellationToken ct = default);

    /// <summary>
    /// Atomically acquires the next VeriFactu ledger sequence number for the issuer.
    /// Uses the same UPSERT mechanism with a reserved internal series code.
    /// MUST be called inside an active transaction.
    /// </summary>
    Task<long> AcquireNextVeriFactuSequenceAsync(
        Guid issuerId, CancellationToken ct = default);
}
