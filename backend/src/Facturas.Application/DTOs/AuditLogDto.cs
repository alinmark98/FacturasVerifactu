namespace Facturas.Application.DTOs;

public record AuditLogDto(
    Guid Id,
    string EntityType,
    Guid EntityId,
    string Action,
    string UserId,
    string UserEmail,
    string? IpAddress,
    string ChangesJson,
    DateTimeOffset CreatedAt);
