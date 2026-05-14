using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/analytics")]
[Authorize]
[Produces("application/json")]
public sealed class AnalyticsController : ControllerBase
{
    private readonly IAnalyticsRepository _analytics;

    public AnalyticsController(IAnalyticsRepository analytics)
        => _analytics = analytics;

    /// <summary>Revenue breakdown by month or quarter for a given year.</summary>
    [HttpGet("revenue")]
    [SwaggerOperation(Summary = "Revenue analytics (monthly or quarterly)")]
    [ProducesResponseType(typeof(RevenueAnalyticsDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> Revenue(
        [FromQuery] int    year        = 0,
        [FromQuery] string granularity = "monthly",
        CancellationToken ct           = default)
    {
        if (year == 0) year = DateTimeOffset.UtcNow.Year;
        if (granularity != "monthly" && granularity != "quarterly")
            granularity = "monthly";

        var result = await _analytics.GetRevenueAsync(GetTenantId(), year, granularity, ct);
        return Ok(result);
    }

    /// <summary>
    /// Spanish tax estimation: Modelo 303 (IVA) and Modelo 130 (IRPF pagos fraccionados).
    /// </summary>
    [HttpGet("tax")]
    [SwaggerOperation(Summary = "Tax estimation — Modelo 303 + 130")]
    [ProducesResponseType(typeof(TaxEstimationDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> Tax(
        [FromQuery] int year    = 0,
        [FromQuery] int quarter = 0,
        CancellationToken ct    = default)
    {
        var now = DateTimeOffset.UtcNow;
        if (year    == 0) year    = now.Year;
        if (quarter == 0) quarter = (now.Month - 1) / 3 + 1;
        if (quarter is < 1 or > 4) return BadRequest("quarter must be 1–4");

        var result = await _analytics.GetTaxEstimationAsync(GetTenantId(), year, quarter, ct);
        return Ok(result);
    }

    /// <summary>Invoice status breakdown for a date range.</summary>
    [HttpGet("invoices")]
    [SwaggerOperation(Summary = "Invoice status analytics")]
    [ProducesResponseType(typeof(InvoiceStatusAnalyticsDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> Invoices(
        [FromQuery] DateTimeOffset? dateFrom = null,
        [FromQuery] DateTimeOffset? dateTo   = null,
        CancellationToken ct                 = default)
    {
        var now  = DateTimeOffset.UtcNow;
        var from = dateFrom ?? new DateTimeOffset(now.Year, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var to   = dateTo   ?? now;

        var result = await _analytics.GetInvoiceStatusAsync(GetTenantId(), from, to, ct);
        return Ok(result);
    }

    /// <summary>Top customers by revenue for a date range.</summary>
    [HttpGet("customers")]
    [SwaggerOperation(Summary = "Customer analytics — top N by revenue")]
    [ProducesResponseType(typeof(CustomerAnalyticsDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> Customers(
        [FromQuery] DateTimeOffset? dateFrom = null,
        [FromQuery] DateTimeOffset? dateTo   = null,
        [FromQuery] int             topN     = 10,
        CancellationToken ct                 = default)
    {
        var now  = DateTimeOffset.UtcNow;
        var from = dateFrom ?? new DateTimeOffset(now.Year, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var to   = dateTo   ?? now;
        if (topN is < 1 or > 50) topN = 10;

        var result = await _analytics.GetCustomerAnalyticsAsync(GetTenantId(), from, to, topN, ct);
        return Ok(result);
    }

    // ─────────────────────────────────────────────────────────────────────────

    private Guid GetTenantId()
    {
        var v = User.FindFirst("tenantId")?.Value
             ?? User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        return Guid.TryParse(v, out var g) ? g : Guid.Empty;
    }
}
