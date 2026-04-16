using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/team")]
[Authorize]
[Produces("application/json")]
public sealed class TeamController : ControllerBase
{
    private const int InviteTokenExpiryHours = 48;

    private readonly ITenantUserRepository _tenantUsers;
    private readonly IIssuerRepository     _issuers;
    private readonly IEmailService         _email;
    private readonly IUnitOfWork           _uow;
    private readonly IConfiguration        _config;

    public TeamController(
        ITenantUserRepository tenantUsers,
        IIssuerRepository     issuers,
        IEmailService         email,
        IUnitOfWork           uow,
        IConfiguration        config)
    {
        _tenantUsers = tenantUsers;
        _issuers     = issuers;
        _email       = email;
        _uow         = uow;
        _config      = config;
    }

    /// <summary>Returns all users in the current tenant (active, inactive and pending invitations).</summary>
    [HttpGet]
    [SwaggerOperation(Summary = "List team members")]
    [ProducesResponseType(typeof(IReadOnlyList<TeamMemberDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var members = await _tenantUsers.GetByIssuerAsync(GetTenantId(), ct);

        var dtos = members.Select(m => new TeamMemberDto(
            Id:            m.Id.ToString(),
            Email:         m.Email,
            Role:          m.Role.ToString(),
            IsActive:      m.IsActive,
            EmailConfirmed: m.EmailConfirmed,
            InvitePending: m.InviteTokenHash is not null && m.InviteTokenExpiresAt > DateTimeOffset.UtcNow,
            CreatedAt:     m.CreatedAt))
        .ToList();

        return Ok(dtos);
    }

    /// <summary>
    /// Sends an invitation email to a new collaborator (Owner only).
    /// The invited user receives a link valid for 48 hours to set their password and activate their account.
    /// </summary>
    [HttpPost("invite")]
    [SwaggerOperation(Summary = "Invite a user to join the tenant")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Invite([FromBody] InviteTeamMemberDto dto, CancellationToken ct)
    {
        RequireOwner();

        if (dto.Role == TenantUserRole.Owner)
            return BadRequest(new ProblemDetails
            {
                Title  = "ROLE_NOT_INVITABLE",
                Detail = "No se puede invitar con rol Owner. Invita con otro rol y promociónalo después si es necesario."
            });

        var email = dto.Email.Trim().ToLowerInvariant();

        if (await _tenantUsers.ExistsByEmailAsync(email, ct))
            return Conflict(new ProblemDetails
            {
                Title  = "EMAIL_ALREADY_EXISTS",
                Detail = "Este email ya está registrado en la plataforma."
            });

        var issuer = await _issuers.GetByIdAsync(GetTenantId(), ct)
            ?? throw new DomainException("ISSUER_NOT_FOUND", "Tenant not found.");

        var user = TenantUser.CreateInvited(issuer.Id, email, dto.Role);

        var rawToken  = GenerateToken();
        var tokenHash = HashToken(rawToken);
        user.SetInviteToken(tokenHash, DateTimeOffset.UtcNow.AddHours(InviteTokenExpiryHours));

        await _tenantUsers.AddAsync(user, ct);
        await _uow.SaveChangesAsync(ct);

        var inviteLink = $"{FrontendBase()}/accept-invite?token={Uri.EscapeDataString(rawToken)}";
        await _email.SendUserInvitationAsync(
            toEmail:     email,
            inviterName: GetUserEmail(),
            tenantName:  issuer.TradeName ?? issuer.Name,
            inviteLink:  inviteLink,
            appName:     _config["AppName"] ?? "Facturas",
            ct:          ct);

        return Ok(new { message = "Invitación enviada correctamente.", userId = user.Id });
    }

    /// <summary>Changes the role of a team member. Owner only. Cannot demote yourself.</summary>
    [HttpPut("{userId:guid}/role")]
    [SwaggerOperation(Summary = "Change a team member's role")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> ChangeRole(Guid userId, [FromBody] ChangeRoleDto dto, CancellationToken ct)
    {
        RequireOwner();

        var member = await LoadMemberFromCurrentTenant(userId, ct);
        if (member is null) return NotFound();

        if (member.Id == GetCurrentUserId())
            return UnprocessableEntity(new ProblemDetails
            {
                Title  = "SELF_ROLE_CHANGE",
                Detail = "No puedes cambiar tu propio rol."
            });

        member.ChangeRole(dto.Role);
        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// Deactivates a team member and immediately revokes their session.
    /// The last active Owner cannot be deactivated.
    /// </summary>
    [HttpPost("{userId:guid}/deactivate")]
    [SwaggerOperation(Summary = "Deactivate a team member (revokes session)")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Deactivate(Guid userId, CancellationToken ct)
    {
        RequireOwner();

        var member = await LoadMemberFromCurrentTenant(userId, ct);
        if (member is null) return NotFound();

        if (member.Id == GetCurrentUserId())
            return UnprocessableEntity(new ProblemDetails
            {
                Title  = "SELF_DEACTIVATE",
                Detail = "No puedes desactivar tu propia cuenta."
            });

        if (member.Role == TenantUserRole.Owner)
        {
            var all = await _tenantUsers.GetByIssuerAsync(GetTenantId(), ct);
            if (all.Count(o => o.Role == TenantUserRole.Owner && o.IsActive) <= 1)
                return UnprocessableEntity(new ProblemDetails
                {
                    Title  = "LAST_OWNER",
                    Detail = "El tenant debe tener al menos un Owner activo. Promete otro usuario a Owner primero."
                });
        }

        member.Deactivate();
        await _tenantUsers.RevokeSessionAsync(userId, ct);
        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Reactivates a previously deactivated team member (Owner only).</summary>
    [HttpPost("{userId:guid}/activate")]
    [SwaggerOperation(Summary = "Reactivate a team member")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Activate(Guid userId, CancellationToken ct)
    {
        RequireOwner();

        var member = await LoadMemberFromCurrentTenant(userId, ct);
        if (member is null) return NotFound();

        member.Activate();
        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// Removes a team member (soft delete — data retained for audit trail).
    /// Equivalent to deactivation. Owner only.
    /// </summary>
    [HttpDelete("{userId:guid}")]
    [SwaggerOperation(Summary = "Remove a team member (soft delete)")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public Task<IActionResult> Remove(Guid userId, CancellationToken ct)
        => Deactivate(userId, ct);

    // ── Helpers ───────────────────────────────────────────────────────────────

    private async Task<TenantUser?> LoadMemberFromCurrentTenant(Guid userId, CancellationToken ct)
    {
        var member = await _tenantUsers.GetByIdAsync(userId, ct);
        return member?.IssuerId == GetTenantId() ? member : null;
    }

    private Guid GetTenantId()
    {
        var v = User.FindFirst("tenantId")?.Value
             ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return Guid.TryParse(v, out var g) ? g : Guid.Empty;
    }

    private Guid GetCurrentUserId()
    {
        var v = User.FindFirst(ClaimTypes.NameIdentifier)?.Value
             ?? User.FindFirst("sub")?.Value;
        return Guid.TryParse(v, out var g) ? g : Guid.Empty;
    }

    private string GetUserEmail()
        => User.FindFirst(ClaimTypes.Email)?.Value
        ?? User.FindFirst("email")?.Value
        ?? "unknown@unknown.com";

    private void RequireOwner()
    {
        if (!User.IsInRole("Owner") && !User.IsInRole("SuperAdmin"))
            throw new DomainException("FORBIDDEN", "Solo los Owners pueden gestionar el equipo.");
    }

    private string FrontendBase()
        => _config.GetSection("Cors:AllowedOrigins")
                  .GetChildren()
                  .FirstOrDefault()?.Value
           ?? "http://localhost:5173";

    private static string GenerateToken()
        => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                  .Replace('+', '-').Replace('/', '_').TrimEnd('=');

    private static string HashToken(string rawToken)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken)))
                  .ToLowerInvariant();
}

// ── DTOs ─────────────────────────────────────────────────────────────────────
public record TeamMemberDto(
    string         Id,
    string         Email,
    string         Role,
    bool           IsActive,
    bool           EmailConfirmed,
    bool           InvitePending,
    DateTimeOffset CreatedAt);

public record InviteTeamMemberDto(string Email, TenantUserRole Role);
public record ChangeRoleDto(TenantUserRole Role);
