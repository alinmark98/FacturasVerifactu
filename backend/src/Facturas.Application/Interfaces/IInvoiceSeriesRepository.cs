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
    /// Atomically acquires the next VeriFactu ledger sequence number AND the
    /// ContentHash + ContentJson of the previous record in a single serialized
    /// operation.
    ///
    /// Uses pg_advisory_xact_lock to serialize all concurrent chain operations
    /// for the same issuer. This prevents the race condition where two concurrent
    /// transactions could both read the same PreviousHash before either commits,
    /// which would break the VeriFactu hash chain (RD 1007/2023 Annexo I §3).
    ///
    /// MUST be called inside an active database transaction.
    ///
    /// Returns:
    ///   SequenceNumber    — new monotonically increasing ledger position
    ///   PreviousHash      — ContentHash of the immediately preceding record,
    ///                       or empty string if this is the first record
    ///   PreviousContentJson — ContentJson of the preceding record (for SOAP
    ///                         Encadenamiento metadata), or null if first record
    /// </summary>
    Task<(long SequenceNumber, string PreviousHash, string? PreviousContentJson)>
        AcquireNextVeriFactuSequenceWithPreviousHashAsync(
            Guid issuerId, CancellationToken ct = default);
}
