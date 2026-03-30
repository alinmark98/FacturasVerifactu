namespace Facturas.Domain.Entities;

/// <summary>
/// Base entity with UUID primary key and immutable audit timestamps.
/// </summary>
public abstract class BaseEntity
{
    public Guid Id { get; protected set; } = Guid.NewGuid();
    public DateTimeOffset CreatedAt { get; protected set; } = DateTimeOffset.UtcNow;

    protected BaseEntity() { }
}
