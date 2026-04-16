using Facturas.Application.Interfaces;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using MimeKit;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// Sends transactional emails via SMTP using MailKit.
/// Configure the "Smtp" section in appsettings.json (or environment variables).
///
/// RGPD / CAN-SPAM compliance notes embedded in the email templates:
///   - Clear sender identification.
///   - Purpose of the message stated explicitly.
///   - No marketing content.
///   - Privacy-policy link included.
///   - "If you didn't request this" disclaimer present.
/// </summary>
public sealed class SmtpEmailService : IEmailService
{
    private readonly IConfiguration          _config;
    private readonly ILogger<SmtpEmailService> _logger;

    public SmtpEmailService(IConfiguration config, ILogger<SmtpEmailService> logger)
    {
        _config = config;
        _logger = logger;
    }

    public async Task SendPasswordResetEmailAsync(
        string toEmail,
        string resetLink,
        string appName,
        CancellationToken ct = default)
    {
        var smtp     = _config.GetSection("Smtp");
        var from     = smtp["From"]     ?? $"noreply@facturas.app";
        var host     = smtp["Host"]     ?? "localhost";
        var port     = smtp.GetValue<int>("Port", 587);
        var username = smtp["Username"] ?? "";
        var password = smtp["Password"] ?? "";
        var useSsl   = smtp.GetValue<bool>("UseSsl", true);

        var message = new MimeMessage();
        message.From.Add(MailboxAddress.Parse(from));
        message.To.Add(MailboxAddress.Parse(toEmail));
        message.Subject = $"Recuperar acceso a {appName}";

        // Add List-Unsubscribe header (RFC 2369) — best practice even for transactional mail
        message.Headers.Add("List-Unsubscribe", $"<mailto:{from}?subject=unsubscribe>");
        message.Headers.Add("X-Mailer", $"{appName}-Mailer/1.0");

        message.Body = new BodyBuilder
        {
            HtmlBody = BuildHtmlBody(toEmail, resetLink, appName),
            TextBody = BuildTextBody(toEmail, resetLink, appName),
        }.ToMessageBody();

        try
        {
            using var client = new SmtpClient();

            // In dev (UseSsl=false) we accept all certs so localhost mailhogs work.
            if (!useSsl)
                client.ServerCertificateValidationCallback = (_, _, _, _) => true;

            var socketOpts = useSsl
                ? SecureSocketOptions.StartTls
                : SecureSocketOptions.None;

            await client.ConnectAsync(host, port, socketOpts, ct);

            if (!string.IsNullOrWhiteSpace(username))
                await client.AuthenticateAsync(username, password, ct);

            await client.SendAsync(message, ct);
            await client.DisconnectAsync(quit: true, ct);

            _logger.LogInformation(
                "Password-reset email dispatched to {Email} via {Host}:{Port}", toEmail, host, port);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex,
                "Failed to send password-reset email to {Email} via {Host}:{Port}", toEmail, host, port);
            throw;
        }
    }

    public async Task SendEmailVerificationAsync(
        string toEmail,
        string verificationLink,
        string appName,
        CancellationToken ct = default)
    {
        var smtp     = _config.GetSection("Smtp");
        var from     = smtp["From"]     ?? "noreply@facturas.app";
        var host     = smtp["Host"]     ?? "localhost";
        var port     = smtp.GetValue<int>("Port", 587);
        var username = smtp["Username"] ?? "";
        var password = smtp["Password"] ?? "";
        var useSsl   = smtp.GetValue<bool>("UseSsl", true);

        var message = new MimeMessage();
        message.From.Add(MailboxAddress.Parse(from));
        message.To.Add(MailboxAddress.Parse(toEmail));
        message.Subject = $"Confirma tu email en {appName}";

        message.Headers.Add("List-Unsubscribe", $"<mailto:{from}?subject=unsubscribe>");
        message.Headers.Add("X-Mailer", $"{appName}-Mailer/1.0");

        message.Body = new BodyBuilder
        {
            HtmlBody = BuildVerificationHtmlBody(toEmail, verificationLink, appName),
            TextBody = BuildVerificationTextBody(toEmail, verificationLink, appName),
        }.ToMessageBody();

        try
        {
            using var client = new SmtpClient();
            if (!useSsl)
                client.ServerCertificateValidationCallback = (_, _, _, _) => true;
            var socketOpts = useSsl ? SecureSocketOptions.StartTls : SecureSocketOptions.None;
            await client.ConnectAsync(host, port, socketOpts, ct);
            if (!string.IsNullOrWhiteSpace(username))
                await client.AuthenticateAsync(username, password, ct);
            await client.SendAsync(message, ct);
            await client.DisconnectAsync(quit: true, ct);
            _logger.LogInformation(
                "Email-verification email dispatched to {Email} via {Host}:{Port}", toEmail, host, port);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex,
                "Failed to send email-verification email to {Email} via {Host}:{Port}", toEmail, host, port);
            throw;
        }
    }

    public async Task SendUserInvitationAsync(
        string toEmail,
        string inviterName,
        string tenantName,
        string inviteLink,
        string appName,
        CancellationToken ct = default)
    {
        var smtp     = _config.GetSection("Smtp");
        var from     = smtp["From"]     ?? "noreply@facturas.app";
        var host     = smtp["Host"]     ?? "localhost";
        var port     = smtp.GetValue<int>("Port", 587);
        var username = smtp["Username"] ?? "";
        var password = smtp["Password"] ?? "";
        var useSsl   = smtp.GetValue<bool>("UseSsl", true);

        var message = new MimeMessage();
        message.From.Add(MailboxAddress.Parse(from));
        message.To.Add(MailboxAddress.Parse(toEmail));
        message.Subject = $"{inviterName} te ha invitado a {appName}";

        message.Headers.Add("List-Unsubscribe", $"<mailto:{from}?subject=unsubscribe>");
        message.Headers.Add("X-Mailer", $"{appName}-Mailer/1.0");

        message.Body = new BodyBuilder
        {
            HtmlBody = BuildInviteHtmlBody(toEmail, inviterName, tenantName, inviteLink, appName),
            TextBody = BuildInviteTextBody(toEmail, inviterName, tenantName, inviteLink, appName),
        }.ToMessageBody();

        try
        {
            using var client = new SmtpClient();
            if (!useSsl)
                client.ServerCertificateValidationCallback = (_, _, _, _) => true;
            var socketOpts = useSsl ? SecureSocketOptions.StartTls : SecureSocketOptions.None;
            await client.ConnectAsync(host, port, socketOpts, ct);
            if (!string.IsNullOrWhiteSpace(username))
                await client.AuthenticateAsync(username, password, ct);
            await client.SendAsync(message, ct);
            await client.DisconnectAsync(quit: true, ct);
            _logger.LogInformation(
                "Invitation email dispatched to {Email} via {Host}:{Port}", toEmail, host, port);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex,
                "Failed to send invitation email to {Email} via {Host}:{Port}", toEmail, host, port);
            throw;
        }
    }

    // ── Email templates ───────────────────────────────────────────────────────

    private static string BuildHtmlBody(string toEmail, string resetLink, string appName) => $"""
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width,initial-scale=1.0" />
          <title>Recuperar acceso · {appName}</title>
        </head>
        <body style="margin:0;padding:0;background:#F5F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F5F7;padding:40px 16px;">
            <tr><td align="center">
              <table role="presentation" width="520" cellpadding="0" cellspacing="0"
                     style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.07);">

                <!-- Header -->
                <tr>
                  <td align="center" style="background:#004ac6;padding:32px 40px;">
                    <span style="font-size:20px;font-weight:700;color:#fff;letter-spacing:-0.4px;">{appName}</span>
                  </td>
                </tr>

                <!-- Body -->
                <tr>
                  <td style="padding:40px 40px 32px;">
                    <h1 style="margin:0 0 8px;font-size:20px;font-weight:700;color:#111827;">Restablece tu contraseña</h1>
                    <p style="margin:0 0 20px;font-size:14px;color:#6b7280;line-height:1.65;">
                      Hemos recibido una solicitud de recuperación para la cuenta vinculada a
                      <strong style="color:#374151;">{toEmail}</strong>.
                    </p>
                    <p style="margin:0 0 28px;font-size:14px;color:#374151;line-height:1.65;">
                      Haz clic en el botón para elegir una nueva contraseña. El enlace
                      es válido durante <strong>30&nbsp;minutos</strong> y únicamente puede utilizarse
                      <strong>una vez</strong>.
                    </p>

                    <!-- CTA -->
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="background:#004ac6;border-radius:100px;">
                          <a href="{resetLink}" target="_blank" rel="noopener noreferrer"
                             style="display:inline-block;padding:14px 36px;font-size:14px;font-weight:600;color:#fff;text-decoration:none;">
                            Restablecer contraseña
                          </a>
                        </td>
                      </tr>
                    </table>

                    <!-- URL fallback -->
                    <p style="margin:28px 0 0;font-size:12px;color:#9ca3af;line-height:1.6;">
                      Si el botón no funciona, copia este enlace en tu navegador:<br />
                      <a href="{resetLink}" style="color:#004ac6;word-break:break-all;">{resetLink}</a>
                    </p>
                  </td>
                </tr>

                <!-- Security notice -->
                <tr>
                  <td style="padding:0 40px 28px;">
                    <div style="background:#FFF8E7;border-left:3px solid #F59E0B;border-radius:8px;padding:14px 16px;">
                      <p style="margin:0;font-size:12px;color:#92400E;line-height:1.65;">
                        <strong>Aviso de seguridad:</strong> Si no solicitaste este cambio, ignora este correo — tu
                        contraseña no se modificará. {appName} <u>nunca</u> te pedirá tu contraseña por email.
                        Si sospechas de un acceso no autorizado, contacta con soporte de inmediato.
                      </p>
                    </div>
                  </td>
                </tr>

                <!-- Footer -->
                <tr>
                  <td style="background:#F9FAFB;padding:20px 40px;border-top:1px solid #F3F4F6;">
                    <p style="margin:0;font-size:11px;color:#9ca3af;text-align:center;line-height:1.7;">
                      Este mensaje fue generado automáticamente. Por favor, no respondas a este correo.<br />
                      {appName} · Facturación electrónica conforme al RD&nbsp;1007/2023 (VeriFactu) ·
                      <a href="/privacy" style="color:#9ca3af;text-decoration:underline;">Política de privacidad</a>
                    </p>
                  </td>
                </tr>

              </table>
            </td></tr>
          </table>
        </body>
        </html>
        """;

    private static string BuildTextBody(string toEmail, string resetLink, string appName) => $"""
        {appName} — Restablecer contraseña
        ====================================

        Hemos recibido una solicitud de recuperación para la cuenta: {toEmail}

        Para establecer una nueva contraseña, visita el siguiente enlace:
        {resetLink}

        El enlace es válido durante 30 minutos y solo puede usarse una vez.

        ⚠ AVISO DE SEGURIDAD
        Si no solicitaste este cambio, ignora este correo. Tu contraseña no se ha modificado.
        {appName} nunca te pedirá tu contraseña por correo electrónico.
        Si sospechas de un acceso no autorizado, contacta con soporte de inmediato.

        ---
        {appName} · Facturación electrónica conforme al RD 1007/2023 (VeriFactu)
        Política de privacidad: /privacy
        Este mensaje fue generado automáticamente. No respondas a este correo.
        """;

    // ── Email verification templates ──────────────────────────────────────────

    private static string BuildVerificationHtmlBody(string toEmail, string verificationLink, string appName) => $"""
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width,initial-scale=1.0" />
          <title>Confirma tu email · {appName}</title>
        </head>
        <body style="margin:0;padding:0;background:#F5F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F5F7;padding:40px 16px;">
            <tr><td align="center">
              <table role="presentation" width="520" cellpadding="0" cellspacing="0"
                     style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.07);">
                <tr>
                  <td align="center" style="background:#004ac6;padding:32px 40px;">
                    <span style="font-size:20px;font-weight:700;color:#fff;letter-spacing:-0.4px;">{appName}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:40px 40px 32px;">
                    <h1 style="margin:0 0 8px;font-size:20px;font-weight:700;color:#111827;">Confirma tu dirección de email</h1>
                    <p style="margin:0 0 20px;font-size:14px;color:#6b7280;line-height:1.65;">
                      Gracias por registrarte en {appName}. Para activar tu cuenta y poder emitir
                      facturas, confirma que eres el propietario de
                      <strong style="color:#374151;">{toEmail}</strong>.
                    </p>
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="background:#004ac6;border-radius:100px;">
                          <a href="{verificationLink}" target="_blank" rel="noopener noreferrer"
                             style="display:inline-block;padding:14px 36px;font-size:14px;font-weight:600;color:#fff;text-decoration:none;">
                            Confirmar email
                          </a>
                        </td>
                      </tr>
                    </table>
                    <p style="margin:28px 0 0;font-size:12px;color:#9ca3af;line-height:1.6;">
                      Si el botón no funciona, copia este enlace en tu navegador:<br />
                      <a href="{verificationLink}" style="color:#004ac6;word-break:break-all;">{verificationLink}</a>
                    </p>
                    <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;">El enlace caduca en 24 horas.</p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 40px 28px;">
                    <div style="background:#FFF8E7;border-left:3px solid #F59E0B;border-radius:8px;padding:14px 16px;">
                      <p style="margin:0;font-size:12px;color:#92400E;line-height:1.65;">
                        Si no te has registrado en {appName}, ignora este correo. No es necesaria ninguna acción.
                      </p>
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="background:#F9FAFB;padding:20px 40px;border-top:1px solid #F3F4F6;">
                    <p style="margin:0;font-size:11px;color:#9ca3af;text-align:center;line-height:1.7;">
                      Este mensaje fue generado automáticamente. Por favor, no respondas a este correo.<br />
                      {appName} · Facturación electrónica conforme al RD&nbsp;1007/2023 (VeriFactu) ·
                      <a href="/privacy" style="color:#9ca3af;text-decoration:underline;">Política de privacidad</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td></tr>
          </table>
        </body>
        </html>
        """;

    private static string BuildVerificationTextBody(string toEmail, string verificationLink, string appName) => $"""
        {appName} — Confirma tu email
        ================================

        Gracias por registrarte en {appName}.
        Para activar tu cuenta confirma tu dirección de email: {toEmail}

        Haz clic en el siguiente enlace (caduca en 24 horas):
        {verificationLink}

        Si no te has registrado en {appName}, ignora este correo.

        ---
        {appName} · Facturación electrónica conforme al RD 1007/2023 (VeriFactu)
        Este mensaje fue generado automáticamente. No respondas a este correo.
        """;

    // ── Invitation templates ──────────────────────────────────────────────────

    private static string BuildInviteHtmlBody(
        string toEmail, string inviterName, string tenantName,
        string inviteLink, string appName) => $"""
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width,initial-scale=1.0" />
          <title>Invitación a {appName}</title>
        </head>
        <body style="margin:0;padding:0;background:#F5F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F5F7;padding:40px 16px;">
            <tr><td align="center">
              <table role="presentation" width="520" cellpadding="0" cellspacing="0"
                     style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.07);">
                <tr>
                  <td align="center" style="background:#004ac6;padding:32px 40px;">
                    <span style="font-size:20px;font-weight:700;color:#fff;letter-spacing:-0.4px;">{appName}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding:40px 40px 32px;">
                    <h1 style="margin:0 0 8px;font-size:20px;font-weight:700;color:#111827;">Te han invitado a {tenantName}</h1>
                    <p style="margin:0 0 20px;font-size:14px;color:#6b7280;line-height:1.65;">
                      <strong style="color:#374151;">{inviterName}</strong> te ha invitado a unirte a
                      <strong style="color:#374151;">{tenantName}</strong> en {appName}.
                      Acepta la invitación para acceder a la plataforma de facturación.
                    </p>
                    <p style="margin:0 0 28px;font-size:14px;color:#374151;line-height:1.65;">
                      La invitación está vinculada a <strong>{toEmail}</strong> y caduca en
                      <strong>48&nbsp;horas</strong>.
                    </p>
                    <table role="presentation" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="background:#004ac6;border-radius:100px;">
                          <a href="{inviteLink}" target="_blank" rel="noopener noreferrer"
                             style="display:inline-block;padding:14px 36px;font-size:14px;font-weight:600;color:#fff;text-decoration:none;">
                            Aceptar invitación
                          </a>
                        </td>
                      </tr>
                    </table>
                    <p style="margin:28px 0 0;font-size:12px;color:#9ca3af;line-height:1.6;">
                      Si el botón no funciona, copia este enlace en tu navegador:<br />
                      <a href="{inviteLink}" style="color:#004ac6;word-break:break-all;">{inviteLink}</a>
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 40px 28px;">
                    <div style="background:#FFF8E7;border-left:3px solid #F59E0B;border-radius:8px;padding:14px 16px;">
                      <p style="margin:0;font-size:12px;color:#92400E;line-height:1.65;">
                        Si no conoces a {inviterName} o no esperabas esta invitación, ignora este correo.
                        No es necesaria ninguna acción.
                      </p>
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="background:#F9FAFB;padding:20px 40px;border-top:1px solid #F3F4F6;">
                    <p style="margin:0;font-size:11px;color:#9ca3af;text-align:center;line-height:1.7;">
                      Este mensaje fue generado automáticamente. Por favor, no respondas a este correo.<br />
                      {appName} · Facturación electrónica conforme al RD&nbsp;1007/2023 (VeriFactu) ·
                      <a href="/privacy" style="color:#9ca3af;text-decoration:underline;">Política de privacidad</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td></tr>
          </table>
        </body>
        </html>
        """;

    private static string BuildInviteTextBody(
        string toEmail, string inviterName, string tenantName,
        string inviteLink, string appName) => $"""
        {appName} — Invitación a {tenantName}
        ==========================================

        {inviterName} te ha invitado a unirte a {tenantName} en {appName}.

        Para aceptar la invitación y crear tu contraseña visita:
        {inviteLink}

        La invitación está vinculada a {toEmail} y caduca en 48 horas.

        Si no conoces a {inviterName} o no esperabas esta invitación, ignora este correo.

        ---
        {appName} · Facturación electrónica conforme al RD 1007/2023 (VeriFactu)
        Este mensaje fue generado automáticamente. No respondas a este correo.
        """;
}
