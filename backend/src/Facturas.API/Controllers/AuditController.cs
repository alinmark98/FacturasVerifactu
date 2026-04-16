using System.Security.Claims;
using Facturas.Application.DTOs;
using Facturas.Application.Queries.GetAuditLogs;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/audit")]
[Authorize]
[Produces("application/json")]
public sealed class AuditController : ControllerBase
{
    private readonly IMediator _mediator;

    public AuditController(IMediator mediator) => _mediator = mediator;

    /// <summary>
    /// Retrieves the full immutable audit trail for any entity.
    /// Required for GDPR accountability and Anti-Fraud Law traceability.
    ///
    /// SECURITY: non-SuperAdmin callers can only access audit logs for entities
    /// that belong to their own tenant. The handler verifies ownership.
    /// </summary>
    [HttpGet("{entityType}/{entityId:guid}")]
    [SwaggerOperation(
        Summary = "Get audit trail for an entity",
        Description = "Returns all immutable audit log entries for a given entity. GDPR Art. 5(2). " +
                      "Non-SuperAdmin users can only query their own tenant's entities.")]
    [ProducesResponseType(typeof(IReadOnlyList<AuditLogDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetAuditLog(
        string entityType,
        Guid entityId,
        CancellationToken ct)
    {
        // Pass the caller's tenant so the handler can verify ownership.
        // SuperAdmins have callerTenantId = null → unrestricted access.
        Guid? callerTenantId = null;
        if (!User.IsInRole("SuperAdmin"))
        {
            var v = User.FindFirstValue("tenantId") ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (Guid.TryParse(v, out var tid))
                callerTenantId = tid;
        }

        var logs = await _mediator.Send(
            new GetAuditLogsQuery(entityType, entityId, callerTenantId), ct);

        return Ok(logs);
    }
}
