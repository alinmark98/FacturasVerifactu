namespace Facturas.Application.Interfaces;

/// <summary>
/// Abstraction for transactional email delivery.
/// Implementations: SMTP (production), stub/log-only (testing).
/// </summary>
public interface IEmailService
{
    /// <summary>
    /// Sends a password-reset email containing a single-use link.
    /// The caller is responsible for generating and hashing the token;
    /// this method only formats and delivers the message.
    /// </summary>
    Task SendPasswordResetEmailAsync(
        string toEmail,
        string resetLink,
        string appName,
        CancellationToken ct = default);
}
