using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using MediatR;

namespace Facturas.Application.Queries.GetAuditLogs;

public sealed class GetAuditLogsQueryHandler
    : IRequestHandler<GetAuditLogsQuery, IReadOnlyList<AuditLogDto>>
{
    private readonly IAuditLogRepository _auditLogs;

    public GetAuditLogsQueryHandler(IAuditLogRepository auditLogs)
        => _auditLogs = auditLogs;

    public async Task<IReadOnlyList<AuditLogDto>> Handle(GetAuditLogsQuery request, CancellationToken ct)
    {
        var logs = await _auditLogs.GetByEntityAsync(request.EntityType, request.EntityId, ct);
        return logs
            .Select(l => new AuditLogDto(
                l.Id, l.EntityType, l.EntityId,
                l.Action, l.UserId, l.UserEmail,
                l.IpAddress, l.ChangesJson, l.CreatedAt))
            .ToList();
    }
}
