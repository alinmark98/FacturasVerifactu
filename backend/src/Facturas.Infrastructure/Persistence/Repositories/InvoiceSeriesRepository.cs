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

    private readonly FacturasDbContext _db;

    public InvoiceSeriesRepository(FacturasDbContext db) => _db = db;

    public async Task<string> AcquireNextNumberAsync(
        Guid issuerId, string seriesCode, CancellationToken ct = default)
    {
        var n = await AcquireInvoiceNumberAsync(issuerId, seriesCode, ct);
        return InvoiceSeries.FormatNumber(n);
    }

    public Task<long> AcquireNextVeriFactuSequenceAsync(
        Guid issuerId, CancellationToken ct = default)
        => AcquireVeriFactuAsync(issuerId, ct);

    // ── VeriFactu sequence UPSERT ─────────────────────────────────────────────
    // Seeds from MAX(invoice_records.sequence_number) on first insert so that
    // a fresh invoice_series row never duplicates an already-existing ledger entry.

    private async Task<long> AcquireVeriFactuAsync(Guid issuerId, CancellationToken ct)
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

        cmd.Parameters.AddWithValue("issuerId",   issuerId);
        cmd.Parameters.AddWithValue("seriesCode", VeriFactuSeriesCode);

        var scalar = await cmd.ExecuteScalarAsync(ct);
        return Convert.ToInt64(scalar);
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
