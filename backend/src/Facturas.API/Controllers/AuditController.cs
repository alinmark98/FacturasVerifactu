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
    /// </summary>
    [HttpGet("{entityType}/{entityId:guid}")]
    [SwaggerOperation(
        Summary = "Get audit trail for an entity",
        Description = "Returns all immutable audit log entries for a given entity. GDPR Art. 5(2).")]
    [ProducesResponseType(typeof(IReadOnlyList<AuditLogDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAuditLog(
        string entityType,
        Guid entityId,
        CancellationToken ct)
    {
        var logs = await _mediator.Send(new GetAuditLogsQuery(entityType, entityId), ct);
        return Ok(logs);
    }
}
