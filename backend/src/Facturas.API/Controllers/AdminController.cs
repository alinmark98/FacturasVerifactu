using System.Security.Claims;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

/// <summary>
/// Platform administration endpoints. Require the "SuperAdmin" JWT role.
///
/// SECURITY DESIGN:
///  - All endpoints are behind [Authorize(Roles = "SuperAdmin")] — no regular tenant
///    can call these regardless of any other claim.
///  - SuperAdmins are READ-ONLY on financial/invoice data (no write endpoints here).
///  - Every admin action is logged to the AuditLog with action prefix "ADMIN_".
///  - The SuperAdmin account itself is never exposed in list responses.
///  - Rate-limited by the "admin" limiter (30 req/min per IP).
/// </summary>
[ApiController]
[Route("api/v1/admin")]
[Authorize(Roles = "SuperAdmin")]
[EnableRateLimiting("admin")]
[Produces("application/json")]
public sealed class AdminController : ControllerBase
{
    private readonly IIssuerRepository      _issuers;
    private readonly ITenantUserRepository  _tenantUsers;
    private readonly IAuditLogRepository    _auditLogs;
    private readonly IUnitOfWork            _uow;
    private readonly FacturasDbContext      _db;
    private readonly ILogger<AdminController> _logger;

    public AdminController(
        IIssuerRepository     issuers,
        ITenantUserRepository tenantUsers,
        IAuditLogRepository   auditLogs,
        IUnitOfWork           uow,
        FacturasDbContext     db,
        ILogger<AdminController> logger)
    {
        _issuers     = issuers;
        _tenantUsers = tenantUsers;
        _auditLogs   = auditLogs;
        _uow         = uow;
        _db          = db;
        _logger      = logger;
    }

    // ── Platform stats ────────────────────────────────────────────────────────

    /// <summary>Returns aggregate platform statistics.</summary>
    [HttpGet("stats")]
    [SwaggerOperation(Summary = "Platform statistics", Description = "Returns aggregate counts for the entire platform. SuperAdmin only.")]
    [ProducesResponseType(typeof(PlatformStatsDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetStats(CancellationToken ct)
    {
        var totalIssuers  = await _db.Issuers.CountAsync(i => !i.IsSuperAdmin, ct);
        var activeIssuers = await _db.Issuers.CountAsync(i => !i.IsSuperAdmin && i.IsActive, ct);
        var withCert      = await _db.Issuers.CountAsync(i => !i.IsSuperAdmin && i.CertificateThumbprint != null, ct);
        var activeSessions= await _tenantUsers.CountActiveSessionsAsync(ct);

        var totalInvoices    = await _db.Invoices.CountAsync(ct);
        var issuedInvoices   = await _db.Invoices.CountAsync(i => i.Status != Domain.Enums.InvoiceStatus.Draft, ct);
        var acceptedByAeat   = await _db.InvoiceRecords.CountAsync(r => r.SubmissionState == Domain.Enums.SubmissionState.Accepted, ct);
        var rejectedByAeat   = await _db.InvoiceRecords.CountAsync(r => r.SubmissionState == Domain.Enums.SubmissionState.Rejected, ct);
        var pendingSubmission= await _db.InvoiceRecords.CountAsync(r => r.SubmissionState == Domain.Enums.SubmissionState.Pending, ct);

        var totalCustomers = await _db.Customers.CountAsync(ct);

        var now = DateTimeOffset.UtcNow;
        var expiredRecords   = await _db.InvoiceRecords.CountAsync(r => r.RetainUntil < now, ct);
        var expiredInvoices  = await _db.Invoices.CountAsync(i => i.RetainUntil < now, ct);
        var expiredAuditLogs = await _db.AuditLogs.CountAsync(a => a.RetainUntil < now, ct);

        return Ok(new PlatformStatsDto(
            TotalIssuers:      totalIssuers,
            ActiveIssuers:     activeIssuers,
            InactiveIssuers:   totalIssuers - activeIssuers,
            IssuersWithCert:   withCert,
            ActiveSessions:    activeSessions,
            TotalInvoices:     totalInvoices,
            IssuedInvoices:    issuedInvoices,
            AcceptedByAeat:    acceptedByAeat,
            RejectedByAeat:    rejectedByAeat,
            PendingSubmission: pendingSubmission,
            TotalCustomers:    totalCustomers,
            ExpiredRecords:    expiredRecords,
            ExpiredInvoices:   expiredInvoices,
            ExpiredAuditLogs:  expiredAuditLogs
        ));
    }

    // ── Issuer management ─────────────────────────────────────────────────────

    /// <summary>Lists all tenant issuers (paginated, searchable). SuperAdmin is excluded.</summary>
    [HttpGet("issuers")]
    [SwaggerOperation(Summary = "List all issuers", Description = "Paginated list of all tenant accounts. SuperAdmin only.")]
    [ProducesResponseType(typeof(PagedResult<AdminIssuerSummaryDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetIssuers(
        [FromQuery] int    page     = 1,
        [FromQuery] int    pageSize = 25,
        [FromQuery] string? search  = null,
        CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 100);
        page     = Math.Max(1, page);

        var (items, total) = await _issuers.GetAllPagedAsync(page, pageSize, search, ct);

        var issuerIds = items.Select(i => i.Id).ToList();

        var invoiceCounts = await _db.Invoices
            .Where(inv => issuerIds.Contains(inv.IssuerId))
            .GroupBy(inv => inv.IssuerId)
            .Select(g => new { IssuerId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.IssuerId, x => x.Count, ct);

        var customerCounts = await _db.Customers
            .Where(c => issuerIds.Contains(c.IssuerId))
            .GroupBy(c => c.IssuerId)
            .Select(g => new { IssuerId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.IssuerId, x => x.Count, ct);

        // Single query: which issuer IDs from this page have at least one active session?
        var activeSessionIssuerIds = await _tenantUsers
            .GetIssuerIdsWithActiveSessionsAsync(issuerIds, ct);

        var dtos = items.Select(i => new AdminIssuerSummaryDto(
            Id:               i.Id,
            TaxId:            i.TaxId,
            Name:             i.Name,
            TradeName:        i.TradeName,
            Email:            i.Email,
            Phone:            i.Phone,
            City:             i.City,
            IsActive:         i.IsActive,
            HasCertificate:   i.CertificateThumbprint is not null,
            HasActiveSession: activeSessionIssuerIds.Contains(i.Id),
            InvoiceCount:     invoiceCounts.GetValueOrDefault(i.Id, 0),
            CustomerCount:    customerCounts.GetValueOrDefault(i.Id, 0),
            CreatedAt:        i.CreatedAt,
            Plan:             i.Plan,
            ComplianceMode:   i.ComplianceMode,
            PlanChangedAt:    i.PlanChangedAt
        )).ToList();

        return Ok(new PagedResult<AdminIssuerSummaryDto>(dtos, total, page, pageSize));
    }

    /// <summary>Returns full detail for a single issuer.</summary>
    [HttpGet("issuers/{id:guid}")]
    [SwaggerOperation(Summary = "Get issuer detail", Description = "Full detail view for a tenant account. SuperAdmin only.")]
    [ProducesResponseType(typeof(AdminIssuerDetailDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetIssuer(Guid id, CancellationToken ct)
    {
        var issuer = await _db.Issuers.FirstOrDefaultAsync(
            i => i.Id == id && !i.IsSuperAdmin, ct);
        if (issuer is null) return NotFound();

        var invoiceCount  = await _db.Invoices.CountAsync(i => i.IssuerId == id, ct);
        var customerCount = await _db.Customers.CountAsync(c => c.IssuerId == id, ct);
        var acceptedCount = await _db.InvoiceRecords.CountAsync(
            r => r.IssuerId == id && r.SubmissionState == Domain.Enums.SubmissionState.Accepted, ct);
        var rejectedCount = await _db.InvoiceRecords.CountAsync(
            r => r.IssuerId == id && r.SubmissionState == Domain.Enums.SubmissionState.Rejected, ct);
        var pendingCount  = await _db.InvoiceRecords.CountAsync(
            r => r.IssuerId == id && r.SubmissionState == Domain.Enums.SubmissionState.Pending, ct);

        var lastAuditLogs = await _db.AuditLogs
            .Where(a => a.UserId == id.ToString())
            .OrderByDescending(a => a.CreatedAt)
            .Take(10)
            .Select(a => new AuditLogSummaryDto(
                a.Id, a.EntityType, a.Action, a.UserEmail,
                a.IpAddress, a.CreatedAt))
            .ToListAsync(ct);

        var now = DateTimeOffset.UtcNow;
        var activeSession = await _db.TenantUsers
            .Where(u => u.IssuerId == id && !u.IsPlatformAdmin
                     && u.RefreshTokenHash != null && u.RefreshTokenExpiresAt > now)
            .Select(u => (DateTimeOffset?)u.RefreshTokenExpiresAt)
            .FirstOrDefaultAsync(ct);

        return Ok(new AdminIssuerDetailDto(
            Id:               issuer.Id,
            TaxId:            issuer.TaxId,
            Name:             issuer.Name,
            TradeName:        issuer.TradeName,
            Email:            issuer.Email,
            Phone:            issuer.Phone,
            Address:          issuer.Address,
            PostalCode:       issuer.PostalCode,
            City:             issuer.City,
            ProvinceCode:     issuer.ProvinceCode,
            CountryCode:      issuer.CountryCode,
            IsActive:         issuer.IsActive,
            HasCertificate:   issuer.CertificateThumbprint is not null,
            CertThumbprint:   issuer.CertificateThumbprint,
            HasActiveSession: activeSession is not null,
            SessionExpiresAt: activeSession,
            InvoiceCount:     invoiceCount,
            CustomerCount:    customerCount,
            AcceptedByAeat:   acceptedCount,
            RejectedByAeat:   rejectedCount,
            PendingAeat:      pendingCount,
            CreatedAt:        issuer.CreatedAt,
            Plan:             issuer.Plan,
            ComplianceMode:   issuer.ComplianceMode,
            PlanChangedAt:    issuer.PlanChangedAt,
            RecentAuditLogs:  lastAuditLogs
        ));
    }

    /// <summary>Deactivates an issuer account and revokes all active sessions.</summary>
    [HttpPost("issuers/{id:guid}/lock")]
    [SwaggerOperation(Summary = "Lock issuer account", Description = "Deactivates the account and revokes sessions. SuperAdmin only. Audited.")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> LockIssuer(Guid id, CancellationToken ct)
    {
        var issuer = await _db.Issuers.FirstOrDefaultAsync(
            i => i.Id == id && !i.IsSuperAdmin, ct);
        if (issuer is null) return NotFound();

        issuer.Deactivate();
        await _tenantUsers.RevokeAllSessionsForIssuerAsync(id, ct);

        _db.AuditLogs.Add(AuditLog.Create(
            entityType: "Issuer",
            entityId:   id,
            action:     "ADMIN_ACCOUNT_LOCKED",
            userId:     GetAdminId(),
            userEmail:  GetAdminEmail(),
            changesJson: $"{{\"targetIssuer\":\"{issuer.Email}\"}}",
            ipAddress:  HttpContext.Connection.RemoteIpAddress?.ToString(),
            userAgent:  Request.Headers.UserAgent.ToString()));

        await _uow.SaveChangesAsync(ct);

        _logger.LogWarning(
            "ADMIN_ACCOUNT_LOCKED — Admin {AdminEmail} locked issuer {IssuerEmail} ({IssuerId})",
            GetAdminEmail(), issuer.Email, id);

        return NoContent();
    }

    /// <summary>Reactivates a previously locked issuer account.</summary>
    [HttpPost("issuers/{id:guid}/unlock")]
    [SwaggerOperation(Summary = "Unlock issuer account", Description = "Reactivates a locked account. SuperAdmin only. Audited.")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> UnlockIssuer(Guid id, CancellationToken ct)
    {
        var issuer = await _db.Issuers.FirstOrDefaultAsync(
            i => i.Id == id && !i.IsSuperAdmin, ct);
        if (issuer is null) return NotFound();

        issuer.Activate();

        _db.AuditLogs.Add(AuditLog.Create(
            entityType: "Issuer",
            entityId:   id,
            action:     "ADMIN_ACCOUNT_UNLOCKED",
            userId:     GetAdminId(),
            userEmail:  GetAdminEmail(),
            changesJson: $"{{\"targetIssuer\":\"{issuer.Email}\"}}",
            ipAddress:  HttpContext.Connection.RemoteIpAddress?.ToString(),
            userAgent:  Request.Headers.UserAgent.ToString()));

        await _uow.SaveChangesAsync(ct);

        _logger.LogInformation(
            "ADMIN_ACCOUNT_UNLOCKED — Admin {AdminEmail} unlocked issuer {IssuerEmail} ({IssuerId})",
            GetAdminEmail(), issuer.Email, id);

        return NoContent();
    }

    /// <summary>Revokes all active sessions for a specific issuer (forces re-login).</summary>
    [HttpPost("issuers/{id:guid}/revoke-sessions")]
    [SwaggerOperation(Summary = "Revoke issuer sessions", Description = "Invalidates refresh token, forcing the user to log in again. SuperAdmin only. Audited.")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> RevokeIssuerSessions(Guid id, CancellationToken ct)
    {
        var issuer = await _db.Issuers.FirstOrDefaultAsync(
            i => i.Id == id && !i.IsSuperAdmin, ct);
        if (issuer is null) return NotFound();

        await _tenantUsers.RevokeAllSessionsForIssuerAsync(id, ct);

        _db.AuditLogs.Add(AuditLog.Create(
            entityType: "Issuer",
            entityId:   id,
            action:     "ADMIN_SESSION_REVOKED",
            userId:     GetAdminId(),
            userEmail:  GetAdminEmail(),
            changesJson: $"{{\"targetIssuer\":\"{issuer.Email}\"}}",
            ipAddress:  HttpContext.Connection.RemoteIpAddress?.ToString(),
            userAgent:  Request.Headers.UserAgent.ToString()));

        await _uow.SaveChangesAsync(ct);

        _logger.LogWarning(
            "ADMIN_SESSION_REVOKED — Admin {AdminEmail} revoked sessions for issuer {IssuerEmail} ({IssuerId})",
            GetAdminEmail(), issuer.Email, id);

        return NoContent();
    }

    /// <summary>
    /// NUCLEAR OPTION — Revokes ALL active sessions across all tenant accounts.
    /// Use only during a confirmed platform-wide security breach.
    /// </summary>
    [HttpPost("security/revoke-all-sessions")]
    [SwaggerOperation(
        Summary     = "Revoke ALL sessions (nuclear)",
        Description = "Forces logout of every tenant account. Use only during a confirmed breach. SuperAdmin only. Audited.")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> RevokeAllSessions(CancellationToken ct)
    {
        await _tenantUsers.RevokeAllSessionsAsync(ct);

        _db.AuditLogs.Add(AuditLog.Create(
            entityType: "Platform",
            entityId:   Guid.Empty,
            action:     "ADMIN_REVOKE_ALL_SESSIONS",
            userId:     GetAdminId(),
            userEmail:  GetAdminEmail(),
            changesJson: "{\"scope\":\"platform-wide\"}",
            ipAddress:  HttpContext.Connection.RemoteIpAddress?.ToString(),
            userAgent:  Request.Headers.UserAgent.ToString()));

        await _uow.SaveChangesAsync(ct);

        _logger.LogCritical(
            "ADMIN_REVOKE_ALL_SESSIONS — Admin {AdminEmail} revoked ALL platform sessions from IP {Ip}",
            GetAdminEmail(), HttpContext.Connection.RemoteIpAddress);

        return NoContent();
    }

    // ── Audit log viewer ──────────────────────────────────────────────────────

    /// <summary>Cross-tenant audit log with filtering. SuperAdmin only.</summary>
    [HttpGet("audit")]
    [SwaggerOperation(Summary = "Cross-tenant audit log", Description = "Paginated, filterable audit log across all tenants. SuperAdmin only.")]
    [ProducesResponseType(typeof(PagedResult<AdminAuditLogDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetAuditLog(
        [FromQuery] int      page        = 1,
        [FromQuery] int      pageSize    = 50,
        [FromQuery] string?  userEmail   = null,
        [FromQuery] string?  action      = null,
        [FromQuery] string?  entityType  = null,
        [FromQuery] DateTimeOffset? from = null,
        [FromQuery] DateTimeOffset? to   = null,
        CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 200);
        page     = Math.Max(1, page);

        var query = _db.AuditLogs.AsQueryable();

        if (!string.IsNullOrWhiteSpace(userEmail))
            query = query.Where(a => a.UserEmail.ToLower().Contains(userEmail.ToLower()));
        if (!string.IsNullOrWhiteSpace(action))
            query = query.Where(a => a.Action.ToLower().Contains(action.ToLower()));
        if (!string.IsNullOrWhiteSpace(entityType))
            query = query.Where(a => a.EntityType == entityType);
        if (from.HasValue)
            query = query.Where(a => a.CreatedAt >= from.Value);
        if (to.HasValue)
            query = query.Where(a => a.CreatedAt <= to.Value);

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(a => a.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new AdminAuditLogDto(
                a.Id,
                a.EntityType,
                a.EntityId,
                a.Action,
                a.UserId,
                a.UserEmail,
                a.IpAddress,
                a.UserAgent,
                a.ChangesJson,
                a.CreatedAt))
            .ToListAsync(ct);

        return Ok(new PagedResult<AdminAuditLogDto>(items, total, page, pageSize));
    }

    /// <summary>Returns only security-related audit events (ADMIN_* and SECURITY_* actions).</summary>
    [HttpGet("security/events")]
    [SwaggerOperation(Summary = "Security events", Description = "Filtered view of admin and security audit events. SuperAdmin only.")]
    [ProducesResponseType(typeof(PagedResult<AdminAuditLogDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetSecurityEvents(
        [FromQuery] int page     = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken ct = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 200);
        page     = Math.Max(1, page);

        var query = _db.AuditLogs
            .Where(a => a.Action.StartsWith("ADMIN_") || a.Action.StartsWith("SECURITY_"));

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(a => a.CreatedAt)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(a => new AdminAuditLogDto(
                a.Id, a.EntityType, a.EntityId, a.Action,
                a.UserId, a.UserEmail, a.IpAddress, a.UserAgent,
                a.ChangesJson, a.CreatedAt))
            .ToListAsync(ct);

        return Ok(new PagedResult<AdminAuditLogDto>(items, total, page, pageSize));
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private string GetAdminId()
        => User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "unknown";

    private string GetAdminEmail()
        => User.FindFirstValue(ClaimTypes.Email) ?? "unknown";
}

// ── DTOs ──────────────────────────────────────────────────────────────────────

public record PlatformStatsDto(
    int TotalIssuers,
    int ActiveIssuers,
    int InactiveIssuers,
    int IssuersWithCert,
    int ActiveSessions,
    int TotalInvoices,
    int IssuedInvoices,
    int AcceptedByAeat,
    int RejectedByAeat,
    int PendingSubmission,
    int TotalCustomers,
    int ExpiredRecords,
    int ExpiredInvoices,
    int ExpiredAuditLogs);

public record AdminIssuerSummaryDto(
    Guid              Id,
    string            TaxId,
    string            Name,
    string?           TradeName,
    string            Email,
    string?           Phone,
    string            City,
    bool              IsActive,
    bool              HasCertificate,
    bool              HasActiveSession,
    int               InvoiceCount,
    int               CustomerCount,
    DateTimeOffset    CreatedAt,
    Facturas.Domain.Enums.SubscriptionPlan Plan,
    Facturas.Domain.Enums.ComplianceMode   ComplianceMode,
    DateTimeOffset?   PlanChangedAt);

public record AdminIssuerDetailDto(
    Guid              Id,
    string            TaxId,
    string            Name,
    string?           TradeName,
    string            Email,
    string?           Phone,
    string            Address,
    string            PostalCode,
    string            City,
    string            ProvinceCode,
    string            CountryCode,
    bool              IsActive,
    bool              HasCertificate,
    string?           CertThumbprint,
    bool              HasActiveSession,
    DateTimeOffset?   SessionExpiresAt,
    int               InvoiceCount,
    int               CustomerCount,
    int               AcceptedByAeat,
    int               RejectedByAeat,
    int               PendingAeat,
    DateTimeOffset    CreatedAt,
    Facturas.Domain.Enums.SubscriptionPlan Plan,
    Facturas.Domain.Enums.ComplianceMode   ComplianceMode,
    DateTimeOffset?   PlanChangedAt,
    IReadOnlyList<AuditLogSummaryDto> RecentAuditLogs);

public record AuditLogSummaryDto(
    Guid           Id,
    string         EntityType,
    string         Action,
    string         UserEmail,
    string?        IpAddress,
    DateTimeOffset CreatedAt);

public record AdminAuditLogDto(
    Guid           Id,
    string         EntityType,
    Guid           EntityId,
    string         Action,
    string         UserId,
    string         UserEmail,
    string?        IpAddress,
    string?        UserAgent,
    string         ChangesJson,
    DateTimeOffset CreatedAt);

public record PagedResult<T>(
    IReadOnlyList<T> Items,
    int              Total,
    int              Page,
    int              PageSize)
{
    public int TotalPages => (int)Math.Ceiling((double)Total / PageSize);
    public bool HasNext   => Page < TotalPages;
    public bool HasPrev   => Page > 1;
}
