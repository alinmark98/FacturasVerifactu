using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;

namespace Facturas.Infrastructure.Persistence.Repositories;

/// <summary>
/// Atomic invoice-number and VeriFactu-sequence acquisition using PostgreSQL's
/// INSERT … ON CONFLICT DO UPDATE … RETURNING.
///
/// Why raw SQL instead of EF Core LINQ?
///   EF Core has no first-class API for UPSERT with RETURNING. The ADO.NET
///   command is enlisted in the current EF Core transaction, so rollback undoes
///   the counter update — guaranteeing gap-free numbering.
/// </summary>
public sealed class InvoiceSeriesRepository : IInvoiceSeriesRepository
{
    // Reserved series code for the global VeriFactu sequence counter per issuer.
    // Users cannot create a series with this name (validated in the handler).
    private const string VeriFactuSeriesCode = "__VFT__";

    // Namespace for VeriFactu advisory locks to avoid collision with any other
    // advisory lock usage elsewhere in the application.
    // Encodes "VERIFACT" in ASCII: V=0x56 E=0x45 R=0x52 I=0x49 F=0x46 A=0x41 C=0x43 T=0x54
    private const long VeriFactuLockNamespace = 0x5645524946414354L;

    private readonly FacturasDbContext _db;

    public InvoiceSeriesRepository(FacturasDbContext db) => _db = db;

    public async Task<string> AcquireNextNumberAsync(
        Guid issuerId, string seriesCode, CancellationToken ct = default)
    {
        var n = await AcquireInvoiceNumberAsync(issuerId, seriesCode, ct);
        return InvoiceSeries.FormatNumber(n);
    }

    /// <inheritdoc/>
    public async Task<(long SequenceNumber, string PreviousHash, string? PreviousContentJson)>
        AcquireNextVeriFactuSequenceWithPreviousHashAsync(
            Guid issuerId, CancellationToken ct = default)
    {
        var conn = (NpgsqlConnection)_db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync(ct);

        var dbTx = (NpgsqlTransaction?)_db.Database.CurrentTransaction?.GetDbTransaction();

        // Derive a stable int64 advisory lock key from the issuer GUID.
        // XOR of the two 8-byte halves, then XOR with the VeriFactu namespace constant.
        // This produces a unique lock key per issuer with negligible collision probability.
        var guidBytes   = issuerId.ToByteArray();
        var lo          = BitConverter.ToInt64(guidBytes, 0);
        var hi          = BitConverter.ToInt64(guidBytes, 8);
        var lockKey     = (lo ^ hi) ^ VeriFactuLockNamespace;

        // Step 1 — Acquire exclusive transaction-level advisory lock per issuer.
        // Any concurrent transaction attempting the same lock for this issuer BLOCKS
        // here until we commit or rollback. This serializes the entire
        // (read previousHash → increment sequence) operation, preventing the race
        // condition where two transactions each see the same previousHash and then
        // both write records referencing it.
        await using (var lockCmd = new NpgsqlCommand(
            "SELECT pg_advisory_xact_lock(@k)", conn, dbTx))
        {
            lockCmd.Parameters.AddWithValue("k", lockKey);
            await lockCmd.ExecuteNonQueryAsync(ct);
        }

        // Step 2 — Read the previous record's ContentHash and ContentJson.
        // This read is now safe: no other transaction can insert a new record
        // for this issuer while we hold the advisory lock above.
        string  previousHash        = string.Empty;
        string? previousContentJson = null;

        await using (var prevCmd = new NpgsqlCommand("""
            SELECT content_hash, content_json
            FROM   public.invoice_records
            WHERE  issuer_id = @issuerId
            ORDER  BY sequence_number DESC
            LIMIT  1
            """, conn, dbTx))
        {
            prevCmd.Parameters.AddWithValue("issuerId", issuerId);
            await using var reader = await prevCmd.ExecuteReaderAsync(ct);
            if (await reader.ReadAsync(ct))
            {
                previousHash        = reader.GetString(0);
                previousContentJson = reader.GetString(1);
            }
        }

        // Step 3 — Atomically increment the VeriFactu sequence counter.
        await using var seqCmd = new NpgsqlCommand("""
            INSERT INTO public.invoice_series (id, issuer_id, series_code, last_number, created_at)
            VALUES (
                gen_random_uuid(),
                @issuerId,
                @seriesCode,
                COALESCE((
                    SELECT MAX(r.sequence_number)
                    FROM   public.invoice_records r
                    JOIN   public.invoices        i ON i.id = r.invoice_id
                    WHERE  i.issuer_id = @issuerId
                ), 0) + 1,
                NOW()
            )
            ON CONFLICT (issuer_id, series_code)
            DO UPDATE SET last_number = invoice_series.last_number + 1
            RETURNING last_number
            """, conn, dbTx);

        seqCmd.Parameters.AddWithValue("issuerId",   issuerId);
        seqCmd.Parameters.AddWithValue("seriesCode", VeriFactuSeriesCode);

        var scalar         = await seqCmd.ExecuteScalarAsync(ct);
        var sequenceNumber = Convert.ToInt64(scalar);

        return (sequenceNumber, previousHash, previousContentJson);
    }

    // ── VeriFactu sequence UPSERT (legacy — kept for any direct callers) ──────
    // Seeds from MAX(invoice_records.sequence_number) on first insert so that
    // a fresh invoice_series row never duplicates an already-existing ledger entry.

    private async Task<long> AcquireVeriFactuAsync(Guid issuerId, CancellationToken ct)
    {
        var (seq, _, _) = await AcquireNextVeriFactuSequenceWithPreviousHashAsync(issuerId, ct);
        return seq;
    }

    // ── Invoice-number series UPSERT ──────────────────────────────────────────
    // Seeds from MAX(invoice_number) for this issuer+series on first insert so
    // that existing invoices are never overwritten with a duplicate number.

    private async Task<long> AcquireInvoiceNumberAsync(
        Guid issuerId, string seriesCode, CancellationToken ct)
    {
        var conn = (NpgsqlConnection)_db.Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync(ct);

        var dbTx = (NpgsqlTransaction?)_db.Database.CurrentTransaction?.GetDbTransaction();

        await using var cmd = new NpgsqlCommand("""
            INSERT INTO public.invoice_series (id, issuer_id, series_code, last_number, created_at)
            VALUES (
                gen_random_uuid(),
                @issuerId,
                @seriesCode,
                COALESCE((
                    SELECT MAX(CAST(i.invoice_number AS bigint))
                    FROM   public.invoices i
                    WHERE  i.issuer_id   = @issuerId
                      AND  i.series_code = @seriesCode
                      AND  i.invoice_number ~ '^[0-9]+$'
                ), 0) + 1,
                NOW()
            )
            ON CONFLICT (issuer_id, series_code)
            DO UPDATE SET last_number = invoice_series.last_number + 1
            RETURNING last_number
            """, conn, dbTx);

        cmd.Parameters.AddWithValue("issuerId",   issuerId);
        cmd.Parameters.AddWithValue("seriesCode", seriesCode);

        var scalar = await cmd.ExecuteScalarAsync(ct);
        return Convert.ToInt64(scalar);
    }
}
