namespace Facturas.Application.Interfaces;

/// <summary>
/// Abstraction for transactional email delivery.
/// Implementations: SMTP (production), stub/log-only (testing).
/// </summary>
public interface IEmailService
{
    /// <summary>Sends a password-reset email containing a single-use link.</summary>
    Task SendPasswordResetEmailAsync(
        string toEmail,
        string resetLink,
        string appName,
        CancellationToken ct = default);

    /// <summary>Sends an email-verification link to a newly registered user.</summary>
    Task SendEmailVerificationAsync(
        string toEmail,
        string verificationLink,
        string appName,
        CancellationToken ct = default);

    /// <summary>
    /// Sends a team-invitation email to a new user.
    /// The invite link navigates to the frontend accept-invite page where the
    /// recipient sets their password and activates their account.
    /// </summary>
    Task SendUserInvitationAsync(
        string toEmail,
        string inviterName,
        string tenantName,
        string inviteLink,
        string appName,
        CancellationToken ct = default);
}
