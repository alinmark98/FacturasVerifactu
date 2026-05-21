using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Facturas.Infrastructure.Persistence.Repositories;

public sealed class AnalyticsRepository : IAnalyticsRepository
{
    private readonly IDbContextFactory<FacturasDbContext> _dbFactory;

    public AnalyticsRepository(IDbContextFactory<FacturasDbContext> dbFactory)
        => _dbFactory = dbFactory;

    // ── Revenue ───────────────────────────────────────────────────────────────

    public async Task<RevenueAnalyticsDto> GetRevenueAsync(
        Guid issuerId, int year, string granularity, CancellationToken ct = default)
    {
        var yearStart = new DateTimeOffset(year,     1, 1, 0, 0, 0, TimeSpan.Zero);
        var yearEnd   = new DateTimeOffset(year + 1, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var prevStart = new DateTimeOffset(year - 1, 1, 1, 0, 0, 0, TimeSpan.Zero);

        // Fan out 3 independent queries in parallel across separate contexts
        await using var ctxMonthly = await _dbFactory.CreateDbContextAsync(ct);
        await using var ctxCur     = await _dbFactory.CreateDbContextAsync(ct);
        await using var ctxPrev    = await _dbFactory.CreateDbContextAsync(ct);

        var monthlyTask  = QueryMonthlyRevenue(ctxMonthly, issuerId, yearStart, yearEnd, ct);
        var curTotTask   = QueryYearTotals(ctxCur,  issuerId, yearStart, yearEnd,  ct);
        var prevTotTask  = QueryYearTotals(ctxPrev, issuerId, prevStart, yearStart, ct);

        await Task.WhenAll(monthlyTask, curTotTask, prevTotTask);

        var monthly  = monthlyTask.Result;
        var curTot   = curTotTask.Result;
        var prevTot  = prevTotTask.Result;

        List<RevenuePeriodDto> periods;
        if (granularity == "quarterly")
        {
            periods = monthly
                .GroupBy(x => (x.Month - 1) / 3 + 1)
                .OrderBy(g => g.Key)
                .Select(g => new RevenuePeriodDto(
                    $"{year}-Q{g.Key}",
                    g.Sum(x => x.Revenue),
                    g.Sum(x => x.Vat),
                    g.Sum(x => x.Irpf),
                    g.Sum(x => x.Total),
                    g.Sum(x => x.Count)))
                .ToList();
        }
        else
        {
            periods = monthly
                .Select(x => new RevenuePeriodDto(
                    $"{x.Year}-{x.Month:D2}",
                    x.Revenue, x.Vat, x.Irpf, x.Total, x.Count))
                .ToList();
        }

        var growth = prevTot.Rev > 0
            ? Math.Round((curTot.Rev - prevTot.Rev) / prevTot.Rev * 100m, 1)
            : curTot.Rev > 0 ? 100m : 0m;

        var comparison = new RevenueComparisonDto(
            new RevenuePeriodDto($"{year}",     curTot.Rev, curTot.Vat, curTot.Irpf, curTot.Total, curTot.Count),
            (prevTot.Rev > 0 || prevTot.Count > 0)
                ? new RevenuePeriodDto($"{year - 1}", prevTot.Rev, prevTot.Vat, prevTot.Irpf, prevTot.Total, prevTot.Count)
                : null,
            growth);

        return new RevenueAnalyticsDto(periods, comparison);
    }

    // ── Tax Estimation ────────────────────────────────────────────────────────

    public async Task<TaxEstimationDto> GetTaxEstimationAsync(
        Guid issuerId, int year, int quarter, CancellationToken ct = default)
    {
        var (qStart, qEnd) = QuarterRange(year, quarter);
        var ytdStart = new DateTimeOffset(year, 1, 1, 0, 0, 0, TimeSpan.Zero);

        // Fan out 4 independent queries in parallel
        await using var ctx1 = await _dbFactory.CreateDbContextAsync(ct);
        await using var ctx2 = await _dbFactory.CreateDbContextAsync(ct);
        await using var ctx3 = await _dbFactory.CreateDbContextAsync(ct);
        await using var ctx4 = await _dbFactory.CreateDbContextAsync(ct);

        var ivaTask = ctx1.InvoiceLines
            .Join(ctx1.Invoices,
                l => l.InvoiceId,
                i => i.Id,
                (l, i) => new { l, i })
            .Where(x =>
                x.i.IssuerId == issuerId &&
                x.i.Status != InvoiceStatus.Draft &&
                x.i.Status != InvoiceStatus.Cancelled &&
                x.i.IssueDate >= qStart && x.i.IssueDate <= qEnd &&
                x.l.TaxType == TaxType.IVA)
            .GroupBy(x => x.l.TaxRate)
            .Select(g => new { Rate = g.Key, Base = g.Sum(x => x.l.TaxableBase), Amount = g.Sum(x => x.l.TaxAmount) })
            .OrderByDescending(x => x.Rate)
            .ToListAsync(ct);

        var ytdTask = ctx2.Invoices
            .Where(i =>
                i.IssuerId == issuerId &&
                i.Status != InvoiceStatus.Draft &&
                i.Status != InvoiceStatus.Cancelled &&
                i.InvoiceType != InvoiceType.R1 && i.InvoiceType != InvoiceType.R2 &&
                i.InvoiceType != InvoiceType.R3 && i.InvoiceType != InvoiceType.R4 &&
                i.InvoiceType != InvoiceType.R5 &&
                i.IssueDate >= ytdStart && i.IssueDate <= qEnd)
            .GroupBy(_ => 1)
            .Select(g => new
            {
                IngresosYtd    = g.Sum(i => i.TotalTaxableBase),
                RetencionesYtd = g.Sum(i => i.TotalWithholdingAmount),
            })
            .FirstOrDefaultAsync(ct);

        var quarterRevenueTask = ctx3.Invoices
            .Where(i =>
                i.IssuerId == issuerId &&
                i.Status != InvoiceStatus.Draft &&
                i.Status != InvoiceStatus.Cancelled &&
                i.InvoiceType != InvoiceType.R1 && i.InvoiceType != InvoiceType.R2 &&
                i.InvoiceType != InvoiceType.R3 && i.InvoiceType != InvoiceType.R4 &&
                i.InvoiceType != InvoiceType.R5 &&
                i.IssueDate >= qStart && i.IssueDate <= qEnd)
            .SumAsync(i => (decimal?)i.TotalTaxableBase, ct);

        var irpfTask = ctx4.Invoices
            .Where(i =>
                i.IssuerId == issuerId &&
                i.Status != InvoiceStatus.Draft &&
                i.Status != InvoiceStatus.Cancelled &&
                i.IssueDate >= qStart && i.IssueDate <= qEnd)
            .SumAsync(i => (decimal?)i.TotalWithholdingAmount, ct);

        await Task.WhenAll(ivaTask, ytdTask, quarterRevenueTask, irpfTask);

        var ivaLines       = ivaTask.Result;
        var ytdAgg         = ytdTask.Result;
        var quarterRevenue = quarterRevenueTask.Result ?? 0m;
        var irpfThisQuarter = irpfTask.Result ?? 0m;

        var vatBreakdowns      = ivaLines.Select(x => new VatBreakdownDto(x.Rate, x.Base, x.Amount)).ToList();
        var totalVatDevengado   = vatBreakdowns.Sum(x => x.Amount);
        var ingresosYtd         = ytdAgg?.IngresosYtd    ?? 0m;
        var retencionesYtd      = ytdAgg?.RetencionesYtd ?? 0m;
        var rendimientoNeto     = ingresosYtd;
        var cuotaEstimada       = Math.Max(0m, rendimientoNeto * 0.20m - retencionesYtd);

        return new TaxEstimationDto(
            new Modelo303Dto(year, quarter, vatBreakdowns, totalVatDevengado, 0m, totalVatDevengado),
            new Modelo130Dto(year, quarter, quarterRevenue, ingresosYtd, 0m,
                rendimientoNeto, retencionesYtd, Math.Round(cuotaEstimada, 2),
                TrimestralDueDate(year, quarter)),
            irpfThisQuarter);
    }

    // ── Invoice Status ────────────────────────────────────────────────────────

    public async Task<InvoiceStatusAnalyticsDto> GetInvoiceStatusAsync(
        Guid issuerId, DateTimeOffset dateFrom, DateTimeOffset dateTo, CancellationToken ct = default)
    {
        var thirtyDaysAgo = DateTimeOffset.UtcNow.AddDays(-30);

        // Query 1: status breakdown + late indicator merged into one GROUP BY.
        // LateCount uses a conditional COUNT so the late-invoices scan is eliminated.
        await using var ctx1 = await _dbFactory.CreateDbContextAsync(ct);
        var statusTask = ctx1.Invoices
            .Where(i => i.IssuerId == issuerId && i.IssueDate >= dateFrom && i.IssueDate <= dateTo)
            .GroupBy(i => i.Status)
            .Select(g => new
            {
                Status    = g.Key,
                Count     = g.Count(),
                Amount    = g.Sum(i => i.TotalAmount),
                LateCount = g.Count(i => i.IssueDate < thirtyDaysAgo),
            })
            .ToListAsync(ct);

        // Query 2: avg days from issue to AEAT acknowledgement.
        // SelectMany over a filtered navigation property and TotalDays on DateTimeOffset
        // subtraction are not translatable by EF Core/Npgsql — use an explicit Join to
        // InvoiceRecords and compute TotalDays client-side after ToListAsync.
        await using var ctx2 = await _dbFactory.CreateDbContextAsync(ct);
        var avgDaysTask = ctx2.Invoices
            .Where(i => i.IssuerId == issuerId && i.IssueDate >= dateFrom && i.IssueDate <= dateTo)
            .Join(
                ctx2.InvoiceRecords.Where(r => r.AcknowledgedAt.HasValue),
                i => i.Id,
                r => r.InvoiceId,
                (i, r) => new { i.IssueDate, AcknowledgedAt = r.AcknowledgedAt!.Value })
            .ToListAsync(ct);

        await Task.WhenAll(statusTask, avgDaysTask);

        var byStatus    = statusTask.Result;
        var avgDaysRows = avgDaysTask.Result;
        var avgDays     = avgDaysRows.Count == 0
            ? 0.0
            : avgDaysRows.Average(x => (x.AcknowledgedAt - x.IssueDate).TotalDays);

        InvoiceStatusCountDto For(InvoiceStatus s)
        {
            var x = byStatus.FirstOrDefault(b => b.Status == s);
            return new InvoiceStatusCountDto(x?.Count ?? 0, x?.Amount ?? 0m);
        }

        var totalCount = byStatus.Sum(x => x.Count);
        var lateCount  = byStatus
            .Where(x => x.Status == InvoiceStatus.Issued || x.Status == InvoiceStatus.Submitted)
            .Sum(x => x.LateCount);
        var lateRatio = totalCount > 0 ? Math.Round((double)lateCount / totalCount, 4) : 0.0;

        return new InvoiceStatusAnalyticsDto(
            For(InvoiceStatus.Draft),
            For(InvoiceStatus.Issued),
            For(InvoiceStatus.Submitted),
            For(InvoiceStatus.Accepted),
            For(InvoiceStatus.Rejected),
            For(InvoiceStatus.Cancelled),
            totalCount,
            byStatus.Sum(x => x.Amount),
            lateRatio,
            Math.Round(avgDays, 1));
    }

    // ── Customer Analytics ────────────────────────────────────────────────────

    public async Task<CustomerAnalyticsDto> GetCustomerAnalyticsAsync(
        Guid issuerId, DateTimeOffset dateFrom, DateTimeOffset dateTo,
        int topN = 10, CancellationToken ct = default)
    {
        // totalRevenue, totalCustomers, and topN breakdown are independent — run in parallel
        await using var ctx1 = await _dbFactory.CreateDbContextAsync(ct);
        await using var ctx2 = await _dbFactory.CreateDbContextAsync(ct);
        await using var ctx3 = await _dbFactory.CreateDbContextAsync(ct);

        static IQueryable<Invoice> BaseQuery(FacturasDbContext ctx, Guid issuerId,
            DateTimeOffset dateFrom, DateTimeOffset dateTo) =>
            ctx.Invoices.Where(i =>
                i.IssuerId == issuerId &&
                i.Status != InvoiceStatus.Draft &&
                i.Status != InvoiceStatus.Cancelled &&
                i.InvoiceType != InvoiceType.R1 && i.InvoiceType != InvoiceType.R2 &&
                i.InvoiceType != InvoiceType.R3 && i.InvoiceType != InvoiceType.R4 &&
                i.InvoiceType != InvoiceType.R5 &&
                i.IssueDate >= dateFrom && i.IssueDate <= dateTo);

        var totalRevenueTask   = BaseQuery(ctx1, issuerId, dateFrom, dateTo)
            .SumAsync(i => (decimal?)i.TotalTaxableBase, ct);

        var totalCustomersTask = BaseQuery(ctx2, issuerId, dateFrom, dateTo)
            .Select(i => i.CustomerId).Distinct().CountAsync(ct);

        var rawTask = BaseQuery(ctx3, issuerId, dateFrom, dateTo)
            .Join(ctx3.Customers, i => i.CustomerId, c => c.Id, (i, c) => new { i, c })
            .GroupBy(x => new { x.i.CustomerId, x.c.Name, x.c.TaxId })
            .Select(g => new
            {
                CustomerId    = g.Key.CustomerId,
                Name          = g.Key.Name,
                TaxId         = g.Key.TaxId,
                Revenue       = g.Sum(x => x.i.TotalTaxableBase),
                Count         = g.Count(),
                AvgInvoice    = g.Average(x => x.i.TotalAmount),
                FirstInPeriod = g.Min(x => x.i.IssueDate),
            })
            .OrderByDescending(x => x.Revenue)
            .Take(topN)
            .ToListAsync(ct);

        await Task.WhenAll(totalRevenueTask, totalCustomersTask, rawTask);

        var totalRevenue   = totalRevenueTask.Result   ?? 0m;
        var totalCustomers = totalCustomersTask.Result;
        var raw            = rawTask.Result;

        // Query 4: firstEver dates for "isNew" detection — depends on raw result
        var customerIds = raw.Select(x => x.CustomerId).ToList();
        await using var ctx4 = await _dbFactory.CreateDbContextAsync(ct);
        var firstEverMap = await ctx4.Invoices
            .Where(i => i.IssuerId == issuerId && customerIds.Contains(i.CustomerId))
            .GroupBy(i => i.CustomerId)
            .Select(g => new { CustomerId = g.Key, FirstEver = g.Min(i => i.IssueDate) })
            .ToDictionaryAsync(x => x.CustomerId, x => x.FirstEver, ct);

        var customers = raw.Select(x =>
        {
            var firstEver = firstEverMap.GetValueOrDefault(x.CustomerId, x.FirstInPeriod);
            var pct       = totalRevenue > 0 ? Math.Round(x.Revenue / totalRevenue * 100m, 1) : 0m;
            return new CustomerRevenueDto(
                x.CustomerId, x.Name, x.TaxId,
                x.Revenue, pct, x.Count,
                Math.Round(x.AvgInvoice, 2), IsNew: firstEver >= dateFrom);
        }).ToList();

        return new CustomerAnalyticsDto(
            customers,
            totalCustomers,
            NewCustomers:       customers.Count(c => c.IsNew),
            ReturningCustomers: customers.Count(c => !c.IsNew),
            totalRevenue,
            customers.FirstOrDefault());
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private static async Task<List<MonthlyRow>> QueryMonthlyRevenue(
        FacturasDbContext ctx, Guid issuerId,
        DateTimeOffset from, DateTimeOffset to, CancellationToken ct)
    {
        // EF Core cannot translate positional record constructors inside GroupBy+Select to SQL.
        // Project into an anonymous type (fully translatable), then map client-side.
        var raw = await RevenueBase(ctx, issuerId)
            .Where(i => i.IssueDate >= from && i.IssueDate < to)
            .GroupBy(i => new { i.IssueDate.Year, i.IssueDate.Month })
            .Select(g => new
            {
                g.Key.Year,
                g.Key.Month,
                Revenue = g.Sum(i => i.TotalTaxableBase),
                Vat     = g.Sum(i => i.TotalTaxAmount),
                Irpf    = g.Sum(i => i.TotalWithholdingAmount),
                Total   = g.Sum(i => i.TotalAmount),
                Count   = g.Count(),
            })
            .OrderBy(x => x.Year).ThenBy(x => x.Month)
            .ToListAsync(ct);

        return raw.Select(x => new MonthlyRow(x.Year, x.Month, x.Revenue, x.Vat, x.Irpf, x.Total, x.Count)).ToList();
    }

    private static async Task<YearTotal> QueryYearTotals(
        FacturasDbContext ctx, Guid issuerId,
        DateTimeOffset from, DateTimeOffset to, CancellationToken ct)
    {
        var agg = await RevenueBase(ctx, issuerId)
            .Where(i => i.IssueDate >= from && i.IssueDate < to)
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Rev   = g.Sum(i => i.TotalTaxableBase),
                Vat   = g.Sum(i => i.TotalTaxAmount),
                Irpf  = g.Sum(i => i.TotalWithholdingAmount),
                Total = g.Sum(i => i.TotalAmount),
                Count = g.Count(),
            })
            .FirstOrDefaultAsync(ct);

        return agg is null
            ? new YearTotal(0, 0, 0, 0, 0)
            : new YearTotal(agg.Rev, agg.Vat, agg.Irpf, agg.Total, agg.Count);
    }

    private static IQueryable<Invoice> RevenueBase(FacturasDbContext ctx, Guid issuerId) =>
        ctx.Invoices.Where(i =>
            i.IssuerId == issuerId &&
            i.Status != InvoiceStatus.Draft &&
            i.Status != InvoiceStatus.Cancelled &&
            i.InvoiceType != InvoiceType.R1 && i.InvoiceType != InvoiceType.R2 &&
            i.InvoiceType != InvoiceType.R3 && i.InvoiceType != InvoiceType.R4 &&
            i.InvoiceType != InvoiceType.R5);

    private static (DateTimeOffset Start, DateTimeOffset End) QuarterRange(int year, int quarter)
    {
        var (sm, em) = quarter switch
        {
            1 => (1, 3), 2 => (4, 6), 3 => (7, 9), 4 => (10, 12),
            _ => throw new ArgumentOutOfRangeException(nameof(quarter)),
        };
        return (
            new DateTimeOffset(year, sm, 1, 0, 0, 0, TimeSpan.Zero),
            new DateTimeOffset(year, em, DateTime.DaysInMonth(year, em), 23, 59, 59, TimeSpan.Zero));
    }

    private static string TrimestralDueDate(int year, int quarter) => quarter switch
    {
        1 => $"20/04/{year}", 2 => $"20/07/{year}",
        3 => $"20/10/{year}", 4 => $"30/01/{year + 1}",
        _ => throw new ArgumentOutOfRangeException(nameof(quarter)),
    };

    private sealed record MonthlyRow(int Year, int Month,
        decimal Revenue, decimal Vat, decimal Irpf, decimal Total, int Count);

    private sealed record YearTotal(
        decimal Rev, decimal Vat, decimal Irpf, decimal Total, int Count);
}
