using System.Security.Claims;
using System.Text.Json;
using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/account")]
[Authorize]
[Produces("application/json")]
public sealed class AccountController : ControllerBase
{
    private readonly IGdprExportRepository _gdpr;

    public AccountController(IGdprExportRepository gdpr) => _gdpr = gdpr;

    /// <summary>
    /// GDPR Art. 20 — Right to data portability.
    /// Returns a machine-readable JSON export of all personal and fiscal data
    /// stored for the authenticated tenant. The file can be used to migrate to
    /// another system or to exercise audit rights.
    ///
    /// Rate-limited to prevent abuse: 3 exports per hour per tenant.
    /// </summary>
    [HttpGet("data-export")]
    [EnableRateLimiting("export")]
    [SwaggerOperation(
        Summary     = "GDPR Art. 20 — Export all tenant data as JSON",
        Description = "Returns a downloadable JSON file with the complete personal and fiscal data " +
                      "stored for the authenticated tenant. Rate-limited to 3 requests per hour.")]
    [ProducesResponseType(typeof(GdprExportDto), StatusCodes.Status200OK)]
    [Produces("application/json")]
    public async Task<IActionResult> DataExport(CancellationToken ct)
    {
        var tenantId = GetTenantId();
        if (tenantId == Guid.Empty) return Unauthorized();

        // SuperAdmins operate across tenants — block them from this self-service endpoint
        if (User.IsInRole("SuperAdmin")) return Forbid();

        var export = await _gdpr.BuildExportAsync(tenantId, ct);

        var json = JsonSerializer.Serialize(export, new JsonSerializerOptions
        {
            WriteIndented      = true,
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        });

        var filename = $"datos-facturas-{export.ExportedAt:yyyy-MM-dd}.json";

        return File(
            System.Text.Encoding.UTF8.GetBytes(json),
            "application/json",
            filename);
    }

    // ─────────────────────────────────────────────────────────────────────────

    private Guid GetTenantId()
    {
        var v = User.FindFirst("tenantId")?.Value
             ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return Guid.TryParse(v, out var g) ? g : Guid.Empty;
    }
}
