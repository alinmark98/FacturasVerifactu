using Facturas.Domain.Services;

namespace Facturas.Domain.Entities;

/// <summary>
/// Immutable audit trail entry. Every state change in the system creates one of these.
/// Satisfies GDPR Art. 5(2) accountability and Anti-Fraud Law traceability requirements.
/// </summary>
public sealed class AuditLog : BaseEntity
{
    public string EntityType { get; private set; } = default!;   // e.g. "Invoice"
    public Guid EntityId { get; private set; }
    public string Action { get; private set; } = default!;        // e.g. "INVOICE_ISSUED"

    // ── Actor ─────────────────────────────────────────────────────────────────
    public string UserId { get; private set; } = default!;
    public string UserEmail { get; private set; } = default!;
    public string? IpAddress { get; private set; }
    public string? UserAgent { get; private set; }

    /// <summary>
    /// Before/after snapshot of the changed fields, stored as jsonb.
    /// GDPR: Only stores data necessary for the audit purpose.
    /// </summary>
    public string ChangesJson { get; private set; } = "{}";

    // ── Retention (RD 1007/2023 Art. 3.6 — mínimo 4 años desde el cierre del ejercicio fiscal) ──
    public DateTimeOffset RetainUntil { get; private set; }

    private AuditLog() { }

    public static AuditLog Create(
        string entityType,
        Guid entityId,
        string action,
        string userId,
        string userEmail,
        string? changesJson = null,
        string? ipAddress = null,
        string? userAgent = null)
    {
        return new AuditLog
        {
            EntityType = entityType,
            EntityId = entityId,
            Action = action,
            UserId = userId,
            UserEmail = userEmail,
            IpAddress = ipAddress,
            UserAgent = userAgent,
            ChangesJson = changesJson ?? "{}",
            // CL-004 FIX: 4 years from END of fiscal year (RD 1007/2023 Art. 3.6).
            // Previously used DateTimeOffset.UtcNow.AddYears(4), which could purge
            // logs up to 11 months before the legal minimum (for Jan events).
            RetainUntil = FiscalCalendar.AuditLogRetainUntil(DateTimeOffset.UtcNow)
        };
    }
}
