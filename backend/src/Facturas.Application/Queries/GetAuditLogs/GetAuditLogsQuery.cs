using Facturas.Application.DTOs;
using MediatR;

namespace Facturas.Application.Queries.GetAuditLogs;

public record GetAuditLogsQuery(
    string EntityType,
    Guid EntityId,
    /// <summary>
    /// The caller's tenant (from JWT). Used to verify the entity belongs to this tenant.
    /// Null only for SuperAdmin calls (unrestricted access).
    /// </summary>
    Guid? CallerTenantId) : IRequest<IReadOnlyList<AuditLogDto>>;
