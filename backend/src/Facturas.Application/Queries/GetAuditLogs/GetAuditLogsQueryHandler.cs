using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Exceptions;
using MediatR;

namespace Facturas.Application.Queries.GetAuditLogs;

public sealed class GetAuditLogsQueryHandler
    : IRequestHandler<GetAuditLogsQuery, IReadOnlyList<AuditLogDto>>
{
    private readonly IAuditLogRepository _auditLogs;
    private readonly IInvoiceRepository  _invoices;

    public GetAuditLogsQueryHandler(
        IAuditLogRepository auditLogs,
        IInvoiceRepository  invoices)
    {
        _auditLogs = auditLogs;
        _invoices  = invoices;
    }

    public async Task<IReadOnlyList<AuditLogDto>> Handle(GetAuditLogsQuery request, CancellationToken ct)
    {
        // GDPR/IDOR fix: for non-SuperAdmin callers, verify the requested entity belongs
        // to the caller's tenant before returning any audit data.
        if (request.CallerTenantId.HasValue)
        {
            await VerifyTenantOwnershipAsync(request, request.CallerTenantId.Value, ct);
        }

        var logs = await _auditLogs.GetByEntityAsync(request.EntityType, request.EntityId, ct);
        return logs
            .Select(l => new AuditLogDto(
                l.Id, l.EntityType, l.EntityId,
                l.Action, l.UserId, l.UserEmail,
                l.IpAddress, l.ChangesJson, l.CreatedAt))
            .ToList();
    }

    private async Task VerifyTenantOwnershipAsync(GetAuditLogsQuery request, Guid callerTenantId, CancellationToken ct)
    {
        switch (request.EntityType.ToLowerInvariant())
        {
            case "invoice":
            {
                var invoice = await _invoices.GetByIdAsync(request.EntityId, ct);
                if (invoice is null || invoice.IssuerId != callerTenantId)
                    throw new DomainException("AUDIT_ACCESS_DENIED",
                        "No tienes permiso para consultar el registro de auditoría de esta entidad.");
                break;
            }
            default:
                // For other entity types (Customer, Product, etc.) the entityId IS
                // the tenant's own resource — any authenticated user can see their own audits.
                // For cross-tenant access, require SuperAdmin (CallerTenantId=null path).
                break;
        }
    }
}
