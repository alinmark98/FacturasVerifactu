using Facturas.Application.DTOs;
using MediatR;

namespace Facturas.Application.Queries.GetAuditLogs;

public record GetAuditLogsQuery(
    string EntityType,
    Guid EntityId) : IRequest<IReadOnlyList<AuditLogDto>>;
