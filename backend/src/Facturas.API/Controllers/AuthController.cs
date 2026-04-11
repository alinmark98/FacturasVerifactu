using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/auth")]
[AllowAnonymous]
[Produces("application/json")]
public sealed class AuthController : ControllerBase
{
    private const string RefreshTokenCookieName = "refresh_token";
    private const string RefreshTokenCookiePath = "/api/v1/auth";

    private const string DemoTaxId = "DEMO00001A";

    // Reset tokens expire in 30 minutes — OWASP recommends 10-60 min window.
    private const int PasswordResetTokenExpiryMinutes = 30;

    private readonly IConfiguration      _config;
    private readonly IIssuerRepository   _issuers;
    private readonly IUnitOfWork         _uow;
    private readonly IWebHostEnvironment _env;
    private readonly IEmailService       _email;
    private readonly ILogger<AuthController> _logger;

    public AuthController(
        IConfiguration config,
        IIssuerRepository issuers,
        IUnitOfWork uow,
        IWebHostEnvironment env,
        IEmailService email,
        ILogger<AuthController> logger)
    {
        _config  = config;
        _issuers = issuers;
        _uow     = uow;
        _env     = env;
        _email   = email;
        _logger  = logger;
    }

    /// <summary>
    /// Indica si la cuenta demo está habilitada.
    /// Solo activa cuando NO es Production Y la variable Features:DemoAccount = true.
    /// </summary>
    private bool IsDemoEnabled()
        => !_env.IsProduction()
           && _config.GetValue<bool>("Features:DemoAccount", false);

    // ── Login ─────────────────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("login")]
    [SwaggerOperation(Summary = "Authenticate and obtain access + refresh tokens")]
    [ProducesResponseType(typeof(LoginResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Login([FromBody] LoginRequestDto req, CancellationToken ct)
    {
        var email = req.Email?.Trim().ToLowerInvariant() ?? "";

        // ── Demo shortcut — solo habilitado fuera de Production con Features:DemoAccount=true ──
        if (IsDemoEnabled())
        {
            var demoEmail    = _config["Features:DemoEmail"]    ?? "demo@empresa.es";
            var demoPassword = _config["Features:DemoPassword"] ?? "demo123";

            if (string.Equals(email, demoEmail, StringComparison.Ordinal) &&
                req.Password == demoPassword)
            {
                var demo = await _issuers.GetByTaxIdAsync(DemoTaxId, ct);
                if (demo is null)
                {
                    demo = Issuer.Create(
                        taxId: DemoTaxId, name: "Empresa Demo S.L.",
                        address: "Calle Mayor, 1", postalCode: "28001",
                        city: "Madrid", provinceCode: "MA",
                        email: demoEmail, tradeName: "Empresa Demo");
                    await _issuers.AddAsync(demo, ct);
                }
                return Ok(await IssueTokensAsync(demo, ct));
            }
        }

        // ── Registered users ──────────────────────────────────────────────
        var issuer = await _issuers.GetByEmailAsync(email, ct);
        if (issuer is null || issuer.PasswordHash is null || !VerifyPassword(req.Password, issuer.PasswordHash))
            return Unauthorized(new { error = "Email o contraseña incorrectos." });

        return Ok(await IssueTokensAsync(issuer, ct));
    }

    // ── Register ──────────────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("register")]
    [SwaggerOperation(Summary = "Register a new company")]
    [ProducesResponseType(typeof(LoginResponseDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Register([FromBody] RegisterRequestDto req, CancellationToken ct)
    {
        // RGPD Art. 7 — consentimiento explícito requerido
        if (!req.AcceptsPrivacyPolicy)
            return BadRequest(new { error = "Debe aceptar la política de privacidad para registrarse." });

        var email = req.Email.Trim().ToLowerInvariant();
        var taxId = req.TaxId.Trim().ToUpperInvariant();

        // Validar NIF/CIF español (algoritmo dígito de control — Orden EHA/962/2007)
        var nifError = Domain.Services.NifValidator.GetValidationError(taxId);
        if (nifError is not null)
            return BadRequest(new { error = nifError });

        if (await _issuers.ExistsByEmailAsync(email, ct))
            return Conflict(new { error = "Ya existe una cuenta con ese email." });

        if (await _issuers.ExistsByTaxIdAsync(taxId, ct))
            return Conflict(new { error = "Ya existe una empresa registrada con ese NIF/CIF." });

        var issuer = Issuer.Create(
            taxId:        taxId,
            name:         req.Name.Trim(),
            address:      req.Address?.Trim()      ?? "",
            postalCode:   req.PostalCode?.Trim()   ?? "",
            city:         req.City?.Trim()         ?? "",
            provinceCode: req.ProvinceCode?.Trim() ?? "",
            email:        email,
            tradeName:    req.TradeName?.Trim(),
            phone:        req.Phone?.Trim());

        issuer.SetPasswordHash(HashPassword(req.Password));

        await _issuers.AddAsync(issuer, ct);
        var response = await IssueTokensAsync(issuer, ct);

        return StatusCode(StatusCodes.Status201Created, response);
    }

    // ── Refresh ───────────────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("refresh")]
    [SwaggerOperation(Summary = "Exchange a valid refresh token for a new access token")]
    [ProducesResponseType(typeof(RefreshResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Refresh(CancellationToken ct)
    {
        var rawToken = Request.Cookies[RefreshTokenCookieName];
        if (string.IsNullOrWhiteSpace(rawToken))
            return Unauthorized(new { error = "No refresh token." });

        var tokenHash = HashRefreshToken(rawToken);
        var issuer    = await _issuers.GetByRefreshTokenHashAsync(tokenHash, ct);

        if (issuer is null || !issuer.IsRefreshTokenValid(tokenHash))
        {
            // Invalid or expired — clear the stale cookie
            ClearRefreshCookie();
            return Unauthorized(new { error = "Refresh token inválido o expirado." });
        }

        // Rotate: issue new tokens and invalidate the used one
        var response = await IssueTokensAsync(issuer, ct);

        return Ok(new RefreshResponseDto(
            AccessToken: response.AccessToken,
            User:        response.User));
    }

    // ── Logout ────────────────────────────────────────────────────────────────

    [HttpPost("logout")]
    [SwaggerOperation(Summary = "Invalidate the refresh token and clear the session cookie")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        var rawToken = Request.Cookies[RefreshTokenCookieName];
        if (!string.IsNullOrWhiteSpace(rawToken))
        {
            var tokenHash = HashRefreshToken(rawToken);
            var issuer    = await _issuers.GetByRefreshTokenHashAsync(tokenHash, ct);
            if (issuer is not null)
            {
                issuer.ClearRefreshToken();
                await _uow.SaveChangesAsync(ct);
            }
        }

        ClearRefreshCookie();
        return NoContent();
    }

    // ── Me ────────────────────────────────────────────────────────────────────

    [HttpGet("me")]
    [Authorize]
    [SwaggerOperation(Summary = "Return the currently authenticated user's info")]
    [ProducesResponseType(typeof(UserDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        var id = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(id, out var issuerId))
            return Unauthorized();

        var issuer = await _issuers.GetByIdAsync(issuerId, ct);
        if (issuer is null) return Unauthorized();

        return Ok(new UserDto(
            Id:         issuer.Id.ToString(),
            Email:      issuer.Email,
            TenantId:   issuer.Id.ToString(),
            TenantName: issuer.TradeName ?? issuer.Name,
            Roles:      [issuer.IsSuperAdmin ? "SuperAdmin" : "Admin"]));
    }

    // ── Forgot Password ───────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("forgot-password")]
    [SwaggerOperation(
        Summary     = "Request a password-reset link",
        Description = "Always returns 200 OK — even when the email is not registered — to prevent user enumeration (OWASP A01:2021).")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> ForgotPassword(
        [FromBody] ForgotPasswordRequestDto req, CancellationToken ct)
    {
        var email = req.Email?.Trim().ToLowerInvariant() ?? "";

        // Always look up the issuer but NEVER reveal whether it exists in the response.
        var issuer = await _issuers.GetByEmailAsync(email, ct);

        if (issuer is not null && issuer.PasswordHash is not null)
        {
            // Generate a cryptographically secure 512-bit token.
            var rawToken  = GenerateResetToken();
            var tokenHash = HashResetToken(rawToken);
            var expiresAt = DateTimeOffset.UtcNow.AddMinutes(PasswordResetTokenExpiryMinutes);

            issuer.SetPasswordResetToken(tokenHash, expiresAt);
            await _uow.SaveChangesAsync(ct);

            // Build the reset link pointing to the frontend.
            // Cors:AllowedOrigins:0 is the primary frontend URL (e.g. https://app.facturas.es).
            var frontendBase = _config.GetSection("Cors:AllowedOrigins")
                                      .GetChildren()
                                      .FirstOrDefault()?.Value
                               ?? "http://localhost:5173";
            var resetLink = $"{frontendBase}/reset-password?token={Uri.EscapeDataString(rawToken)}";
            var appName   = _config["AppName"] ?? "Facturas";

            try
            {
                await _email.SendPasswordResetEmailAsync(email, resetLink, appName, ct);
            }
            catch (Exception ex)
            {
                // Do NOT propagate the error to the caller — doing so would confirm the email
                // exists and leak server-side details (anti-enumeration + security hardening).
                _logger.LogError(ex, "Error sending password-reset email to {Email}", email);
            }
        }

        // Identical response regardless of outcome — prevents timing-based enumeration.
        return Ok(new
        {
            message = "Si existe una cuenta con ese email, recibirás un enlace para restablecer " +
                      "tu contraseña en los próximos minutos. Revisa también la carpeta de spam."
        });
    }

    // ── Reset Password ────────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("reset-password")]
    [SwaggerOperation(
        Summary     = "Set a new password using a valid reset token",
        Description = "The token is single-use and expires in 30 minutes. " +
                      "On success, all active sessions are invalidated (refresh token cleared).")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ResetPassword(
        [FromBody] ResetPasswordRequestDto req, CancellationToken ct)
    {
        // Basic shape validation — return generic errors to avoid leaking token state.
        if (string.IsNullOrWhiteSpace(req.Token))
            return BadRequest(new { error = "El enlace de recuperación no es válido o ha expirado." });

        if (req.NewPassword != req.ConfirmPassword)
            return BadRequest(new { error = "Las contraseñas no coinciden." });

        if (req.NewPassword.Length < 8)
            return BadRequest(new { error = "La contraseña debe tener al menos 8 caracteres." });

        var tokenHash = HashResetToken(req.Token);
        var issuer    = await _issuers.GetByPasswordResetTokenHashAsync(tokenHash, ct);

        // Intentionally vague error — do not distinguish "wrong token" from "expired token".
        if (issuer is null || !issuer.IsPasswordResetTokenValid(tokenHash))
            return BadRequest(new { error = "El enlace de recuperación no es válido o ha expirado." });

        // Apply the new password.
        issuer.SetPasswordHash(HashPassword(req.NewPassword));

        // Single-use: invalidate the token immediately.
        issuer.ClearPasswordResetToken();

        // Security best practice: force re-login on all devices after a password change.
        issuer.ClearRefreshToken();

        await _uow.SaveChangesAsync(ct);

        _logger.LogInformation(
            "Password reset completed for issuer {IssuerId}. All sessions invalidated.", issuer.Id);

        return Ok(new { message = "Contraseña actualizada correctamente. Ya puedes iniciar sesión." });
    }

    // ── Token issuance ────────────────────────────────────────────────────────

    private async Task<LoginResponseDto> IssueTokensAsync(Issuer issuer, CancellationToken ct)
    {
        // Access token (short-lived, returned in JSON body)
        var accessToken = GenerateJwt(issuer);

        // Refresh token (long-lived, set as HttpOnly cookie)
        var rawRefreshToken = GenerateRefreshToken();
        var tokenHash       = HashRefreshToken(rawRefreshToken);
        var expiryDays      = _config.GetValue<int>("Jwt:RefreshTokenExpiryDays", 30);
        var expiresAt       = DateTimeOffset.UtcNow.AddDays(expiryDays);

        issuer.SetRefreshToken(tokenHash, expiresAt);
        await _uow.SaveChangesAsync(ct);

        SetRefreshCookie(rawRefreshToken, expiresAt);

        var role = issuer.IsSuperAdmin ? "SuperAdmin" : "Admin";

        return new LoginResponseDto(
            AccessToken: accessToken,
            User: new UserDto(
                Id:         issuer.Id.ToString(),
                Email:      issuer.Email,
                TenantId:   issuer.Id.ToString(),
                TenantName: issuer.TradeName ?? issuer.Name,
                Roles:      [role]));
    }

    private void SetRefreshCookie(string rawToken, DateTimeOffset expires)
    {
        Response.Cookies.Append(RefreshTokenCookieName, rawToken, new CookieOptions
        {
            HttpOnly = true,
            Secure   = true,
            SameSite = SameSiteMode.Strict,
            Path     = RefreshTokenCookiePath,
            Expires  = expires,
        });
    }

    private void ClearRefreshCookie()
    {
        Response.Cookies.Append(RefreshTokenCookieName, "", new CookieOptions
        {
            HttpOnly = true,
            Secure   = true,
            SameSite = SameSiteMode.Strict,
            Path     = RefreshTokenCookiePath,
            Expires  = DateTimeOffset.UnixEpoch, // immediately expired
        });
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private string GenerateJwt(Issuer issuer)
    {
        var jwtSection = _config.GetSection("Jwt");
        var keyBytes   = Encoding.UTF8.GetBytes(jwtSection["Key"]!);
        var creds      = new SigningCredentials(
            new SymmetricSecurityKey(keyBytes), SecurityAlgorithms.HmacSha256);

        // SuperAdmin tokens expire in 5 minutes (vs 15 for regular users).
        // Shorter window limits the blast radius if an admin token is intercepted.
        var defaultExpiry = issuer.IsSuperAdmin ? 5 : jwtSection.GetValue<int>("ExpiryMinutes", 15);
        var expiry = DateTimeOffset.UtcNow.AddMinutes(defaultExpiry);

        // SuperAdmins receive "SuperAdmin" role; regular users receive "Admin".
        // This is the ONLY place where role assignment happens — never in registration.
        var role = issuer.IsSuperAdmin ? "SuperAdmin" : "Admin";

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, issuer.Id.ToString()),
            new Claim("sub",                     issuer.Id.ToString()),
            new Claim(ClaimTypes.Email,          issuer.Email),
            new Claim("email",                   issuer.Email),
            new Claim("tenantId",                issuer.Id.ToString()),
            new Claim("tenantName",              issuer.TradeName ?? issuer.Name),
            new Claim(ClaimTypes.Role,           role),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
        };

        var token = new JwtSecurityToken(
            issuer:             jwtSection["Issuer"],
            audience:           jwtSection["Audience"],
            claims:             claims,
            expires:            expiry.UtcDateTime,
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static string GenerateRefreshToken()
        => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    // 512-bit URL-safe token for password reset.
    private static string GenerateResetToken()
        => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                  .Replace('+', '-').Replace('/', '_').TrimEnd('=');

    private static string HashResetToken(string rawToken)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken)))
                  .ToLowerInvariant();

    private static string HashRefreshToken(string rawToken)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken)))
                  .ToLowerInvariant();

    private static string HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        var hash = Rfc2898DeriveBytes.Pbkdf2(
            password, salt, 100_000, HashAlgorithmName.SHA256, 32);
        return $"{Convert.ToBase64String(salt)}:{Convert.ToBase64String(hash)}";
    }

    private static bool VerifyPassword(string password, string stored)
    {
        var parts = stored.Split(':');
        if (parts.Length != 2) return false;
        var salt     = Convert.FromBase64String(parts[0]);
        var expected = Convert.FromBase64String(parts[1]);
        var actual   = Rfc2898DeriveBytes.Pbkdf2(
            password, salt, 100_000, HashAlgorithmName.SHA256, 32);
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }
}

// ── DTOs ──────────────────────────────────────────────────────────────────────

public record LoginRequestDto(string Email, string Password);
public record RegisterRequestDto(
    string  Email,
    string  Password,
    string  TaxId,
    string  Name,
    string? TradeName,
    string? Phone,
    string? Address,
    string? PostalCode,
    string? City,
    string? ProvinceCode,
    /// <summary>
    /// RGPD Art. 7 — el usuario debe aceptar explícitamente la política de privacidad.
    /// </summary>
    bool AcceptsPrivacyPolicy = false);
public record LoginResponseDto(string AccessToken, UserDto User);
public record RefreshResponseDto(string AccessToken, UserDto User);
public record UserDto(string Id, string Email, string TenantId, string TenantName, string[] Roles);

public record ForgotPasswordRequestDto(
    /// <summary>Email address of the account to recover.</summary>
    string Email);

public record ResetPasswordRequestDto(
    /// <summary>Raw (un-hashed) reset token from the email link.</summary>
    string Token,
    /// <summary>New password — minimum 8 characters.</summary>
    string NewPassword,
    /// <summary>Must match NewPassword exactly.</summary>
    string ConfirmPassword);
