using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

/// <summary>
/// Represents an individual person who can authenticate and operate within a tenant (Issuer).
///
/// Design rationale:
///   Previously, authentication data lived directly on the <see cref="Issuer"/> entity,
///   which forced a 1-to-1 mapping between "company" and "user account". This entity
///   separates the two concerns:
///
///   - <see cref="Issuer"/>    = fiscal identity (NIF, razón social, address, VeriFactu cert …)
///   - <see cref="TenantUser"/> = person who logs in (email, password, MFA, sessions …)
///
///   A single Issuer can have multiple TenantUsers, each with their own role.
///   The JWT carries both <c>sub = TenantUser.Id</c> and <c>tenantId = Issuer.Id</c>
///   so that all existing controller IDOR guards (which filter by tenantId) continue to
///   work without modification.
///
/// SECURITY:
///   - Passwords use PBKDF2-SHA256, 100 000 iterations, 16-byte random salt.
///   - All tokens (refresh, reset, invite) are stored as SHA-256 hex hashes.
///   - All comparisons use <see cref="System.Security.Cryptography.CryptographicOperations.FixedTimeEquals"/>.
///   - Google-only accounts have <c>PasswordHash = null</c>; they sign in via OAuth.
/// </summary>
public sealed class TenantUser : BaseEntity
{
    // ── Tenant membership ─────────────────────────────────────────────────────
    /// <summary>The company (tenant) this user belongs to.</summary>
    public Guid IssuerId { get; private set; }

    // ── Credentials ───────────────────────────────────────────────────────────
    /// <summary>Login email. Globally unique across all tenants.</summary>
    public string Email { get; private set; } = default!;

    /// <summary>PBKDF2-SHA256 password hash (null for Google-only accounts).</summary>
    public string? PasswordHash { get; private set; }

    // ── Refresh token ─────────────────────────────────────────────────────────
    /// <summary>SHA-256 hex hash of the current refresh token. Null when no session is active.</summary>
    public string? RefreshTokenHash { get; private set; }
    public DateTimeOffset? RefreshTokenExpiresAt { get; private set; }

    // ── Password reset ────────────────────────────────────────────────────────
    /// <summary>SHA-256 hex hash of the one-time password-reset token.</summary>
    public string? PasswordResetTokenHash { get; private set; }
    public DateTimeOffset? PasswordResetTokenExpiresAt { get; private set; }

    // ── Email verification ────────────────────────────────────────────────────
    /// <summary>
    /// Whether the user has confirmed ownership of their email address.
    /// Google OAuth accounts start as true (Google already verified the address).
    /// </summary>
    public bool EmailConfirmed { get; private set; } = false;

    /// <summary>SHA-256 hex hash of the one-time email-verification token.</summary>
    public string? EmailVerificationTokenHash { get; private set; }
    public DateTimeOffset? EmailVerificationTokenExpiresAt { get; private set; }

    // ── Invitation ────────────────────────────────────────────────────────────
    /// <summary>
    /// SHA-256 hex hash of the one-time invitation token sent by email.
    /// Non-null while the invitation is pending acceptance.
    /// Cleared when <see cref="AcceptInvite"/> is called.
    /// </summary>
    public string? InviteTokenHash { get; private set; }
    public DateTimeOffset? InviteTokenExpiresAt { get; private set; }

    // ── Role & state ──────────────────────────────────────────────────────────
    public TenantUserRole Role { get; private set; } = TenantUserRole.Owner;

    /// <summary>
    /// Platform-level super-admin flag.
    /// Only set via direct database seed — never via the public API.
    /// When true, the JWT receives the "SuperAdmin" role claim, granting cross-tenant access.
    /// </summary>
    public bool IsPlatformAdmin { get; private set; } = false;

    /// <summary>
    /// False for pending-invitation users; true once the invitation is accepted
    /// or the user completes registration directly.
    /// </summary>
    public bool IsActive { get; private set; } = true;

    // ── MFA / TOTP ────────────────────────────────────────────────────────────
    /// <summary>
    /// Base32-encoded TOTP secret (RFC 6238).
    /// Non-null when the user has initiated MFA setup (even before it is confirmed).
    /// </summary>
    public string? MfaTotpSecret { get; private set; }

    /// <summary>True once the user has verified a TOTP code and activated MFA.</summary>
    public bool MfaEnabled { get; private set; } = false;

    // ── Navigation ────────────────────────────────────────────────────────────
    /// <summary>Eager-loaded in auth queries so JWT generation never needs a second round-trip.</summary>
    public Issuer Issuer { get; private set; } = default!;

    private TenantUser() { }

    // ── Factories ─────────────────────────────────────────────────────────────

    /// <summary>
    /// Creates the first (Owner) user for a newly registered company.
    /// Called immediately after <see cref="Issuer.Create"/>.
    /// </summary>
    public static TenantUser CreateOwner(Guid issuerId, string email)
    {
        ValidateIssuerId(issuerId);
        ValidateEmail(email);
        return new TenantUser
        {
            IssuerId = issuerId,
            Email    = email.Trim().ToLowerInvariant(),
            Role     = TenantUserRole.Owner,
            IsActive = true,
        };
    }

    /// <summary>
    /// Creates an invited user who has not yet set a password.
    /// The user is inactive until they call <see cref="AcceptInvite"/>.
    /// </summary>
    public static TenantUser CreateInvited(Guid issuerId, string email, TenantUserRole role)
    {
        ValidateIssuerId(issuerId);
        ValidateEmail(email);
        if (role == TenantUserRole.Owner)
            throw new DomainException("TENANT_USER_CANNOT_INVITE_OWNER",
                "An Owner cannot be assigned via invitation. Promote an existing user instead.");

        return new TenantUser
        {
            IssuerId = issuerId,
            Email    = email.Trim().ToLowerInvariant(),
            Role     = role,
            IsActive = false, // activated on invite acceptance
        };
    }

    // ── Password ──────────────────────────────────────────────────────────────

    public void SetPasswordHash(string passwordHash)
    {
        if (string.IsNullOrWhiteSpace(passwordHash))
            throw new DomainException("PASSWORD_HASH_REQUIRED", "Password hash is required.");
        PasswordHash = passwordHash;
    }

    // ── Refresh token ─────────────────────────────────────────────────────────

    public void SetRefreshToken(string tokenHash, DateTimeOffset expiresAt)
    {
        if (string.IsNullOrWhiteSpace(tokenHash))
            throw new DomainException("REFRESH_TOKEN_REQUIRED", "Refresh token hash is required.");
        RefreshTokenHash      = tokenHash;
        RefreshTokenExpiresAt = expiresAt;
    }

    public void ClearRefreshToken()
    {
        RefreshTokenHash      = null;
        RefreshTokenExpiresAt = null;
    }

    public bool IsRefreshTokenValid(string tokenHash)
    {
        if (RefreshTokenHash is null || RefreshTokenExpiresAt <= DateTimeOffset.UtcNow)
            return false;
        var a = System.Text.Encoding.UTF8.GetBytes(RefreshTokenHash);
        var b = System.Text.Encoding.UTF8.GetBytes(tokenHash);
        return System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(a, b);
    }

    // ── Password reset ────────────────────────────────────────────────────────

    public void SetPasswordResetToken(string tokenHash, DateTimeOffset expiresAt)
    {
        if (string.IsNullOrWhiteSpace(tokenHash))
            throw new DomainException("RESET_TOKEN_REQUIRED", "Reset token hash is required.");
        PasswordResetTokenHash      = tokenHash;
        PasswordResetTokenExpiresAt = expiresAt;
    }

    public void ClearPasswordResetToken()
    {
        PasswordResetTokenHash      = null;
        PasswordResetTokenExpiresAt = null;
    }

    public bool IsPasswordResetTokenValid(string tokenHash)
    {
        if (PasswordResetTokenHash is null || PasswordResetTokenExpiresAt <= DateTimeOffset.UtcNow)
            return false;
        var a = System.Text.Encoding.UTF8.GetBytes(PasswordResetTokenHash);
        var b = System.Text.Encoding.UTF8.GetBytes(tokenHash);
        return System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(a, b);
    }

    // ── Email verification ────────────────────────────────────────────────────

    public void SetEmailVerificationToken(string tokenHash, DateTimeOffset expiresAt)
    {
        if (string.IsNullOrWhiteSpace(tokenHash))
            throw new DomainException("EMAIL_VERIFY_TOKEN_REQUIRED", "Email verification token hash is required.");
        EmailVerificationTokenHash      = tokenHash;
        EmailVerificationTokenExpiresAt = expiresAt;
    }

    public bool IsEmailVerificationTokenValid(string tokenHash)
    {
        if (EmailVerificationTokenHash is null || EmailVerificationTokenExpiresAt <= DateTimeOffset.UtcNow)
            return false;
        var a = System.Text.Encoding.UTF8.GetBytes(EmailVerificationTokenHash);
        var b = System.Text.Encoding.UTF8.GetBytes(tokenHash);
        return System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(a, b);
    }

    public void ConfirmEmail()
    {
        EmailConfirmed                  = true;
        EmailVerificationTokenHash      = null;
        EmailVerificationTokenExpiresAt = null;
    }

    /// <summary>Used for Google OAuth accounts — Google has already verified the address.</summary>
    public void ConfirmEmailViaOAuth() => EmailConfirmed = true;

    // ── Invitation ────────────────────────────────────────────────────────────

    public void SetInviteToken(string tokenHash, DateTimeOffset expiresAt)
    {
        if (string.IsNullOrWhiteSpace(tokenHash))
            throw new DomainException("INVITE_TOKEN_REQUIRED", "Invite token hash is required.");
        InviteTokenHash      = tokenHash;
        InviteTokenExpiresAt = expiresAt;
    }

    public bool IsInviteTokenValid(string tokenHash)
    {
        if (InviteTokenHash is null || InviteTokenExpiresAt <= DateTimeOffset.UtcNow)
            return false;
        var a = System.Text.Encoding.UTF8.GetBytes(InviteTokenHash);
        var b = System.Text.Encoding.UTF8.GetBytes(tokenHash);
        return System.Security.Cryptography.CryptographicOperations.FixedTimeEquals(a, b);
    }

    /// <summary>
    /// Activates the user after they accept the invitation and set a password.
    /// Clears the one-time invite token and marks email as confirmed (invite implies ownership).
    /// </summary>
    public void AcceptInvite()
    {
        IsActive             = true;
        EmailConfirmed       = true;
        InviteTokenHash      = null;
        InviteTokenExpiresAt = null;
    }

    // ── Role & state ──────────────────────────────────────────────────────────

    /// <summary>
    /// Changes the role of this user.
    /// The caller must verify that there will remain at least one active Owner in the tenant
    /// before demoting the last Owner.
    /// </summary>
    public void ChangeRole(TenantUserRole newRole) => Role = newRole;

    public void Deactivate() => IsActive = false;
    public void Activate()   => IsActive = true;

    // ── MFA ───────────────────────────────────────────────────────────────────

    public void SetMfaSecret(string base32Secret)
    {
        if (string.IsNullOrWhiteSpace(base32Secret))
            throw new DomainException("MFA_SECRET_REQUIRED", "MFA secret is required.");
        MfaTotpSecret = base32Secret;
        MfaEnabled    = false; // not yet confirmed
    }

    public void EnableMfa()
    {
        if (string.IsNullOrWhiteSpace(MfaTotpSecret))
            throw new DomainException("MFA_SECRET_NOT_SET", "MFA secret must be set before enabling MFA.");
        MfaEnabled = true;
    }

    public void DisableMfa()
    {
        MfaTotpSecret = null;
        MfaEnabled    = false;
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private static void ValidateIssuerId(Guid issuerId)
    {
        if (issuerId == Guid.Empty)
            throw new DomainException("TENANT_USER_ISSUERID_REQUIRED", "IssuerId is required.");
    }

    private static void ValidateEmail(string email)
    {
        if (string.IsNullOrWhiteSpace(email))
            throw new DomainException("TENANT_USER_EMAIL_REQUIRED", "Email is required.");
    }
}
