using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Konscious.Security.Cryptography;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Google.Apis.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;
using OtpNet;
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

    private const int PasswordResetTokenExpiryMinutes  = 30;
    private const int MinPasswordLength                 = 12;
    private const int EmailVerificationExpiryHours      = 24;

    private const string PendingMfaIssuer        = "facturas-pending-mfa";
    private const int    PendingMfaExpiryMinutes = 5;   // short window: TOTP code expires in 30 s anyway

    private readonly IConfiguration           _config;
    private readonly IIssuerRepository        _issuers;
    private readonly ITenantUserRepository    _tenantUsers;
    private readonly IOAuthProviderRepository _oauthProviders;
    private readonly IUnitOfWork             _uow;
    private readonly IWebHostEnvironment     _env;
    private readonly IEmailService           _email;
    private readonly JwtSigningKeyHolder     _jwtKeys;
    private readonly ILogger<AuthController> _logger;

    public AuthController(
        IConfiguration config,
        IIssuerRepository issuers,
        ITenantUserRepository tenantUsers,
        IOAuthProviderRepository oauthProviders,
        IUnitOfWork uow,
        IWebHostEnvironment env,
        IEmailService email,
        JwtSigningKeyHolder jwtKeys,
        ILogger<AuthController> logger)
    {
        _config         = config;
        _issuers        = issuers;
        _tenantUsers    = tenantUsers;
        _oauthProviders = oauthProviders;
        _uow            = uow;
        _env            = env;
        _email          = email;
        _jwtKeys        = jwtKeys;
        _logger         = logger;
    }

    // ── Login ─────────────────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("login")]
    [SwaggerOperation(Summary = "Authenticate and obtain access + refresh tokens")]
    [ProducesResponseType(typeof(LoginResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Login([FromBody] LoginRequestDto req, CancellationToken ct)
    {
        var email = req.Email?.Trim().ToLowerInvariant() ?? "";

        var user = await _tenantUsers.GetByEmailAsync(email, ct);
        if (user is null || user.PasswordHash is null || !VerifyPassword(req.Password, user.PasswordHash))
            return Unauthorized(new { error = "Email o contraseña incorrectos." });

        if (!user.IsActive)
            return Unauthorized(new { error = "Esta cuenta está desactivada. Contacta con el administrador." });

        // SEC-001: Transparent Argon2id upgrade — if the stored hash uses the legacy PBKDF2
        // format (no prefix), re-hash with Argon2id on successful login.
        // The user experiences no change; the stronger hash is stored silently.
        if (PasswordNeedsUpgrade(user.PasswordHash))
        {
            user.SetPasswordHash(HashPassword(req.Password));
            await _uow.SaveChangesAsync(ct);
            _logger.LogInformation(
                "Password hash upgraded from PBKDF2 to Argon2id for TenantUser {UserId}", user.Id);
        }

        // If MFA is enabled, issue a short-lived pending token instead of full tokens.
        // The client must submit a valid TOTP code to POST /auth/mfa/verify to get full tokens.
        if (user.MfaEnabled)
        {
            var mfaToken = IssuePendingMfaToken(user.Id);
            return Ok(new LoginMfaRequiredDto("MFA_REQUIRED", mfaToken));
        }

        return Ok(await IssueTokensAsync(user, ct));
    }

    // ── Register ──────────────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("register")]
    [SwaggerOperation(Summary = "Register a new company and its Owner account")]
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

        // NIF/CIF validation (Orden EHA/962/2007)
        var nifError = Domain.Services.NifValidator.GetValidationError(taxId);
        if (nifError is not null)
            return BadRequest(new { error = nifError });

        if (req.Password.Length < MinPasswordLength)
            return BadRequest(new { error = $"La contraseña debe tener al menos {MinPasswordLength} caracteres." });

        // Check uniqueness: login email (on TenantUser) and fiscal NIF (on Issuer)
        if (await _tenantUsers.ExistsByEmailAsync(email, ct))
            return Conflict(new { error = "Ya existe una cuenta con ese email." });

        if (await _issuers.ExistsByTaxIdAsync(taxId, ct))
            return Conflict(new { error = "Ya existe una empresa registrada con ese NIF/CIF." });

        // ── Create fiscal entity (tenant) ─────────────────────────────────────
        var issuer = Issuer.Create(
            taxId:        taxId,
            name:         req.Name.Trim(),
            address:      req.Address?.Trim()      ?? "",
            postalCode:   req.PostalCode?.Trim()   ?? "",
            city:         req.City?.Trim()         ?? "",
            provinceCode: req.ProvinceCode?.Trim() ?? "",
            email:        email,  // company contact email = owner login email at creation time
            tradeName:    req.TradeName?.Trim(),
            phone:        req.Phone?.Trim());

        await _issuers.AddAsync(issuer, ct);

        // ── Create Owner TenantUser ────────────────────────────────────────────
        var owner = TenantUser.CreateOwner(issuer.Id, email);
        owner.SetPasswordHash(HashPassword(req.Password));

        // Generate email verification token (single-use, 24 h)
        var rawVerifyToken  = GenerateResetToken();
        var verifyTokenHash = HashToken(rawVerifyToken);
        owner.SetEmailVerificationToken(
            verifyTokenHash,
            DateTimeOffset.UtcNow.AddHours(EmailVerificationExpiryHours));

        await _tenantUsers.AddAsync(owner, ct);
        var response = await IssueTokensAsync(owner, ct);

        // Send verification email (non-blocking — failure is logged but not surfaced)
        var frontendBase = FrontendBase();
        var verifyLink   = $"{frontendBase}/verify-email?token={Uri.EscapeDataString(rawVerifyToken)}";
        var appName      = _config["AppName"] ?? "Facturas";
        try
        {
            await _email.SendEmailVerificationAsync(email, verifyLink, appName, ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error sending verification email to {Email}", email);
        }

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
        var user      = await _tenantUsers.GetByRefreshTokenHashAsync(tokenHash, ct);

        if (user is null || !user.IsRefreshTokenValid(tokenHash))
        {
            ClearRefreshCookie();
            return Unauthorized(new { error = "Refresh token inválido o expirado." });
        }

        var response = await IssueTokensAsync(user, ct);
        return Ok(new RefreshResponseDto(response.AccessToken, response.User));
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
            var user      = await _tenantUsers.GetByRefreshTokenHashAsync(tokenHash, ct);
            if (user is not null)
            {
                user.ClearRefreshToken();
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
        // sub = TenantUser.Id (since the multi-user refactor)
        var id = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(id, out var userId)) return Unauthorized();

        var user = await _tenantUsers.GetByIdAsync(userId, ct);
        if (user is null || !user.IsActive) return Unauthorized();

        return Ok(BuildUserDto(user));
    }

    // ── Forgot Password ───────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("forgot-password")]
    [SwaggerOperation(
        Summary     = "Request a password-reset link",
        Description = "Always returns 200 OK — even when the email is not registered — to prevent user enumeration.")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> ForgotPassword(
        [FromBody] ForgotPasswordRequestDto req, CancellationToken ct)
    {
        var email = req.Email?.Trim().ToLowerInvariant() ?? "";
        var user  = await _tenantUsers.GetByEmailAsync(email, ct);

        if (user is not null && user.PasswordHash is not null)
        {
            var rawToken  = GenerateResetToken();
            var tokenHash = HashToken(rawToken);
            var expiresAt = DateTimeOffset.UtcNow.AddMinutes(PasswordResetTokenExpiryMinutes);

            user.SetPasswordResetToken(tokenHash, expiresAt);
            await _uow.SaveChangesAsync(ct);

            var appName   = _config["AppName"] ?? "Facturas";
            var resetLink = $"{FrontendBase()}/reset-password?token={Uri.EscapeDataString(rawToken)}";
            try
            {
                await _email.SendPasswordResetEmailAsync(email, resetLink, appName, ct);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error sending password-reset email to {Email}", email);
            }
        }

        return Ok(new
        {
            message = "Si existe una cuenta con ese email, recibirás un enlace para restablecer " +
                      "tu contraseña en los próximos minutos. Revisa también la carpeta de spam."
        });
    }

    // ── Reset Password ────────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("reset-password")]
    [SwaggerOperation(Summary = "Set a new password using a valid reset token")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> ResetPassword(
        [FromBody] ResetPasswordRequestDto req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Token))
            return BadRequest(new { error = "El enlace de recuperación no es válido o ha expirado." });

        if (req.NewPassword != req.ConfirmPassword)
            return BadRequest(new { error = "Las contraseñas no coinciden." });

        if (req.NewPassword.Length < MinPasswordLength)
            return BadRequest(new { error = $"La contraseña debe tener al menos {MinPasswordLength} caracteres." });

        var tokenHash = HashToken(req.Token);
        var user      = await _tenantUsers.GetByPasswordResetTokenHashAsync(tokenHash, ct);

        if (user is null || !user.IsPasswordResetTokenValid(tokenHash))
            return BadRequest(new { error = "El enlace de recuperación no es válido o ha expirado." });

        user.SetPasswordHash(HashPassword(req.NewPassword));
        user.ClearPasswordResetToken();
        user.ClearRefreshToken(); // force re-login on all devices after password change

        await _uow.SaveChangesAsync(ct);

        _logger.LogInformation(
            "Password reset completed for TenantUser {UserId}. Session invalidated.", user.Id);

        return Ok(new { message = "Contraseña actualizada correctamente. Ya puedes iniciar sesión." });
    }

    // ── Email verification ────────────────────────────────────────────────────

    [EnableRateLimiting("auth")]
    [HttpPost("verify-email")]
    [SwaggerOperation(Summary = "Confirm email address with verification token")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> VerifyEmail(
        [FromBody] VerifyEmailRequestDto req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Token))
            return BadRequest(new { error = "El enlace de verificación no es válido o ha expirado." });

        var tokenHash = HashToken(req.Token);
        var user      = await _tenantUsers.GetByEmailVerificationTokenHashAsync(tokenHash, ct);

        if (user is null || !user.IsEmailVerificationTokenValid(tokenHash))
            return BadRequest(new { error = "El enlace de verificación no es válido o ha expirado." });

        user.ConfirmEmail();
        await _uow.SaveChangesAsync(ct);

        _logger.LogInformation("Email confirmed for TenantUser {UserId}", user.Id);

        return Ok(new { message = "Email verificado correctamente. Ya puedes usar todas las funciones de tu cuenta." });
    }

    [EnableRateLimiting("auth")]
    [HttpPost("resend-verification")]
    [SwaggerOperation(Summary = "Resend email verification link")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<IActionResult> ResendVerification(
        [FromBody] ResendVerificationRequestDto req, CancellationToken ct)
    {
        var email = req.Email?.Trim().ToLowerInvariant() ?? "";
        var user  = await _tenantUsers.GetByEmailAsync(email, ct);

        if (user is not null && !user.EmailConfirmed)
        {
            var rawToken  = GenerateResetToken();
            var tokenHash = HashToken(rawToken);
            user.SetEmailVerificationToken(
                tokenHash,
                DateTimeOffset.UtcNow.AddHours(EmailVerificationExpiryHours));
            await _uow.SaveChangesAsync(ct);

            var appName    = _config["AppName"] ?? "Facturas";
            var verifyLink = $"{FrontendBase()}/verify-email?token={Uri.EscapeDataString(rawToken)}";
            try
            {
                await _email.SendEmailVerificationAsync(email, verifyLink, appName, ct);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error resending verification email to {Email}", email);
            }
        }

        return Ok(new { message = "Si tu cuenta existe y aún no está verificada, recibirás un nuevo enlace en los próximos minutos." });
    }

    /// <summary>
    /// Accepts a team invitation, sets the user's password, and returns full auth tokens.
    /// The token comes from the invite link sent by TeamController/Invite.
    /// </summary>
    [HttpPost("accept-invite")]
    [EnableRateLimiting("auth")]
    [SwaggerOperation(Summary = "Accept a team invitation and activate account")]
    [ProducesResponseType(typeof(LoginResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> AcceptInvite(
        [FromBody] AcceptInviteDto req,
        CancellationToken ct)
    {
        if (req.Password != req.ConfirmPassword)
            return BadRequest(new ProblemDetails
            {
                Title  = "PASSWORD_MISMATCH",
                Detail = "Las contraseñas no coinciden."
            });

        if (req.Password.Length < MinPasswordLength)
            return BadRequest(new ProblemDetails
            {
                Title  = "PASSWORD_TOO_SHORT",
                Detail = $"La contraseña debe tener al menos {MinPasswordLength} caracteres."
            });

        var tokenHash = HashToken(req.Token);
        var user      = await _tenantUsers.GetByInviteTokenHashAsync(tokenHash, ct);

        if (user is null || !user.IsInviteTokenValid(tokenHash))
            return BadRequest(new ProblemDetails
            {
                Title  = "INVITE_INVALID",
                Detail = "El enlace de invitación es inválido o ha caducado. Pide al Owner que te envíe una nueva invitación."
            });

        user.SetPasswordHash(HashPassword(req.Password));
        user.AcceptInvite();   // activates user + clears invite token + marks email confirmed
        await _uow.SaveChangesAsync(ct);

        _logger.LogInformation(
            "Invite accepted: TenantUser {UserId} ({Email}) joined tenant {TenantId}",
            user.Id, user.Email, user.IssuerId);

        return Ok(await IssueTokensAsync(user, ct));
    }

    // ── Google OAuth ──────────────────────────────────────────────────────────

    private const string PendingGoogleIssuer        = "facturas-pending-google";
    private const int    PendingGoogleExpiryMinutes = 15;

    [EnableRateLimiting("auth")]
    [HttpPost("google")]
    [SwaggerOperation(
        Summary     = "Sign in or link account via Google ID token",
        Description = "Returns status='OK' on success or status='REGISTRATION_REQUIRED' for new users.")]
    [ProducesResponseType(typeof(GoogleSignInResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> GoogleSignIn(
        [FromBody] GoogleSignInRequestDto req,
        CancellationToken ct)
    {
        // ── Verify Google ID token ─────────────────────────────────────────────
        GoogleJsonWebSignature.Payload payload;
        try
        {
            var clientId = _config["Google:ClientId"]
                ?? throw new InvalidOperationException("Google:ClientId is not configured.");

            payload = await GoogleJsonWebSignature.ValidateAsync(
                req.IdToken,
                new GoogleJsonWebSignature.ValidationSettings { Audience = [clientId] });
        }
        catch (InvalidJwtException ex)
        {
            _logger.LogWarning("Google ID token validation failed: {Error}", ex.Message);
            return Unauthorized(new { error = "El token de Google no es válido o ha expirado." });
        }

        var googleSub   = payload.Subject;
        var googleEmail = payload.Email.Trim().ToLowerInvariant();
        var googleName  = payload.Name ?? googleEmail;

        // ── Fast path: known Google account (provider link already exists) ─────
        var existingLink = await _oauthProviders.GetByProviderAsync("Google", googleSub, ct);
        if (existingLink is not null)
        {
            _logger.LogInformation(
                "Google sign-in: existing linked TenantUser {UserId}", existingLink.TenantUserId);

            var tokenResponse = await IssueTokensAsync(existingLink.TenantUser, ct);
            return Ok(new GoogleSignInResponseDto("OK", tokenResponse.AccessToken, tokenResponse.User,
                Linked: false, PendingToken: null, Email: null, Name: null));
        }

        // ── Auto-link: email already registered as a TenantUser login ─────────
        var existingUser = await _tenantUsers.GetByEmailAsync(googleEmail, ct);
        if (existingUser is not null)
        {
            existingUser.ConfirmEmailViaOAuth();
            var link = IssuerOAuthProvider.Create(existingUser.Id, "Google", googleSub, googleEmail);
            await _oauthProviders.AddAsync(link, ct);
            await _uow.SaveChangesAsync(ct);

            _logger.LogInformation(
                "Google sign-in: auto-linked Google to TenantUser {UserId} (email match)",
                existingUser.Id);

            var tokenResponse = await IssueTokensAsync(existingUser, ct);
            return Ok(new GoogleSignInResponseDto("OK", tokenResponse.AccessToken, tokenResponse.User,
                Linked: true, PendingToken: null, Email: null, Name: null));
        }

        // ── New user — issue short-lived pending token ─────────────────────────
        var pendingToken = IssuePendingGoogleToken(googleSub, googleEmail, googleName);

        return Ok(new GoogleSignInResponseDto(
            Status: "REGISTRATION_REQUIRED",
            AccessToken: null, User: null, Linked: false,
            PendingToken: pendingToken,
            Email: googleEmail,
            Name: googleName));
    }

    [EnableRateLimiting("auth")]
    [HttpPost("google/complete")]
    [SwaggerOperation(Summary = "Complete Google registration (new users only)")]
    [ProducesResponseType(typeof(LoginResponseDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CompleteGoogleRegistration(
        [FromBody] CompleteGoogleRegistrationDto req,
        CancellationToken ct)
    {
        if (!req.AcceptsPrivacyPolicy)
            return BadRequest(new { error = "Debe aceptar la política de privacidad para registrarse." });

        // ── Verify pending token ───────────────────────────────────────────────
        ClaimsPrincipal pendingClaims;
        try
        {
            pendingClaims = new JwtSecurityTokenHandler().ValidateToken(
                req.PendingToken,
                new TokenValidationParameters
                {
                    ValidateIssuer           = true,
                    ValidIssuer              = PendingGoogleIssuer,
                    ValidateAudience         = false,
                    ValidateLifetime         = true,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey         = _jwtKeys.ValidationKey,
                    ClockSkew                = TimeSpan.Zero,
                },
                out _);
        }
        catch (Exception ex)
        {
            _logger.LogWarning("Pending Google token validation failed: {Error}", ex.Message);
            return BadRequest(new
            {
                error = "El enlace de registro ha expirado o no es válido. " +
                        "Por favor, vuelve a iniciar sesión con Google."
            });
        }

        var googleSub   = pendingClaims.FindFirstValue("google_sub")  ?? "";
        var googleEmail = pendingClaims.FindFirstValue("google_email") ?? "";

        if (string.IsNullOrWhiteSpace(googleSub) || string.IsNullOrWhiteSpace(googleEmail))
            return BadRequest(new { error = "Token de registro inválido." });

        // ── Race-condition guard ───────────────────────────────────────────────
        var existingLink = await _oauthProviders.GetByProviderAsync("Google", googleSub, ct);
        if (existingLink is not null)
        {
            _logger.LogInformation(
                "CompleteGoogleRegistration: race condition guard, TenantUser {Id} already linked",
                existingLink.TenantUserId);
            return Ok(await IssueTokensAsync(existingLink.TenantUser, ct));
        }

        // ── Validate fiscal data ───────────────────────────────────────────────
        var taxId    = req.TaxId.Trim().ToUpperInvariant();
        var nifError = Domain.Services.NifValidator.GetValidationError(taxId);
        if (nifError is not null)
            return BadRequest(new { error = nifError });

        if (await _tenantUsers.ExistsByEmailAsync(googleEmail, ct))
            return Conflict(new { error = "Ya existe una cuenta con ese email." });

        if (await _issuers.ExistsByTaxIdAsync(taxId, ct))
            return Conflict(new { error = "Ya existe una empresa registrada con ese NIF/CIF." });

        // ── Create Issuer (fiscal entity) ─────────────────────────────────────
        var issuer = Issuer.Create(
            taxId:        taxId,
            name:         req.Name.Trim(),
            address:      req.Address?.Trim()      ?? "",
            postalCode:   req.PostalCode?.Trim()   ?? "",
            city:         req.City?.Trim()         ?? "",
            provinceCode: req.ProvinceCode?.Trim() ?? "",
            email:        googleEmail,
            tradeName:    req.TradeName?.Trim(),
            phone:        req.Phone?.Trim());

        await _issuers.AddAsync(issuer, ct);

        // ── Create Owner TenantUser ────────────────────────────────────────────
        // Google-only account (no PasswordHash set). If the user wants a password
        // later they can use the "forgot password" → "set password" flow.
        var owner = TenantUser.CreateOwner(issuer.Id, googleEmail);
        owner.ConfirmEmailViaOAuth(); // Google already verified the email

        await _tenantUsers.AddAsync(owner, ct);

        // ── Create OAuth link ─────────────────────────────────────────────────
        var oauthLink = IssuerOAuthProvider.Create(owner.Id, "Google", googleSub, googleEmail);
        await _oauthProviders.AddAsync(oauthLink, ct);

        var response = await IssueTokensAsync(owner, ct);

        _logger.LogInformation(
            "New account created via Google OAuth — email: {Email}, issuerId: {IssuerId}, tenantUserId: {UserId}",
            googleEmail, issuer.Id, owner.Id);

        return StatusCode(StatusCodes.Status201Created, response);
    }

    // ── MFA / TOTP ────────────────────────────────────────────────────────────

    /// <summary>
    /// Initiates TOTP MFA setup. Returns a base32 secret and an otpauth:// URI
    /// suitable for rendering as a QR code in any authenticator app (Google Authenticator,
    /// Authy, etc.). MFA is NOT active until the user calls verify-setup with a valid code.
    /// </summary>
    [HttpPost("mfa/setup")]
    [Authorize]
    [SwaggerOperation(
        Summary     = "Initiate MFA setup — generate TOTP secret",
        Description = "Returns a base32 secret and otpauth URI. MFA is inactive until verify-setup confirms the first code.")]
    [ProducesResponseType(typeof(MfaSetupDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> MfaSetup(CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (userId == Guid.Empty) return Unauthorized();

        var user = await _tenantUsers.GetByIdAsync(userId, ct);
        if (user is null || !user.IsActive) return Unauthorized();

        if (user.MfaEnabled)
            return BadRequest(new { error = "MFA ya está activado. Desactívalo primero." });

        // Generate 20-byte (160-bit) TOTP secret — RFC 6238 / RFC 4226 minimum is 128 bits
        var secretBytes = RandomNumberGenerator.GetBytes(20);
        var base32Secret = Base32Encoding.ToString(secretBytes);

        user.SetMfaSecret(base32Secret);
        await _uow.SaveChangesAsync(ct);

        var appName    = _config["AppName"] ?? "Facturas";
        var otpauthUri = $"otpauth://totp/{Uri.EscapeDataString(appName)}:{Uri.EscapeDataString(user.Email)}" +
                         $"?secret={base32Secret}&issuer={Uri.EscapeDataString(appName)}&algorithm=SHA1&digits=6&period=30";

        return Ok(new MfaSetupDto(base32Secret, otpauthUri));
    }

    /// <summary>
    /// Verifies the first TOTP code after setup and activates MFA.
    /// The user must scan the QR from /mfa/setup first.
    /// </summary>
    [HttpPost("mfa/verify-setup")]
    [Authorize]
    [EnableRateLimiting("auth")]
    [SwaggerOperation(Summary = "Verify first TOTP code and activate MFA")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> MfaVerifySetup(
        [FromBody] MfaCodeDto req, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (userId == Guid.Empty) return Unauthorized();

        var user = await _tenantUsers.GetByIdAsync(userId, ct);
        if (user is null || !user.IsActive) return Unauthorized();

        if (user.MfaTotpSecret is null)
            return BadRequest(new { error = "MFA setup no iniciado. Llama a /auth/mfa/setup primero." });

        if (user.MfaEnabled)
            return BadRequest(new { error = "MFA ya está activado." });

        if (!VerifyTotpCode(user.MfaTotpSecret, req.Code))
            return BadRequest(new { error = "Código TOTP incorrecto. Verifica que la hora de tu dispositivo sea correcta." });

        user.EnableMfa();
        await _uow.SaveChangesAsync(ct);

        _logger.LogInformation("MFA activated for TenantUser {UserId}", userId);
        return Ok(new { message = "Autenticación de dos factores activada correctamente." });
    }

    /// <summary>
    /// Verifies a TOTP code during login when MFA is required.
    /// Accepts the mfaToken from the MFA_REQUIRED login response.
    /// Returns full access + refresh tokens on success.
    /// </summary>
    [HttpPost("mfa/verify")]
    [EnableRateLimiting("auth")]
    [SwaggerOperation(Summary = "Complete MFA login — submit TOTP code")]
    [ProducesResponseType(typeof(LoginResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> MfaVerify(
        [FromBody] MfaVerifyDto req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.MfaToken))
            return Unauthorized(new { error = "Token MFA inválido." });

        // Validate the short-lived pending MFA token
        ClaimsPrincipal pendingClaims;
        try
        {
            pendingClaims = new JwtSecurityTokenHandler().ValidateToken(
                req.MfaToken,
                new TokenValidationParameters
                {
                    ValidateIssuer           = true,
                    ValidIssuer              = PendingMfaIssuer,
                    ValidateAudience         = false,
                    ValidateLifetime         = true,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey         = _jwtKeys.ValidationKey,
                    ClockSkew                = TimeSpan.Zero,
                },
                out _);
        }
        catch
        {
            return Unauthorized(new { error = "El token MFA ha expirado. Vuelve a iniciar sesión." });
        }

        var userIdStr = pendingClaims.FindFirstValue("mfa_user_id");
        if (!Guid.TryParse(userIdStr, out var userId))
            return Unauthorized(new { error = "Token MFA inválido." });

        var user = await _tenantUsers.GetByIdAsync(userId, ct);
        if (user is null || !user.IsActive || !user.MfaEnabled || user.MfaTotpSecret is null)
            return Unauthorized(new { error = "Token MFA inválido." });

        if (!VerifyTotpCode(user.MfaTotpSecret, req.Code))
            return Unauthorized(new { error = "Código TOTP incorrecto." });

        _logger.LogInformation("MFA login completed for TenantUser {UserId}", userId);
        return Ok(await IssueTokensAsync(user, ct));
    }

    /// <summary>Disables MFA for the authenticated user. Requires a valid TOTP code.</summary>
    [HttpPost("mfa/disable")]
    [Authorize]
    [EnableRateLimiting("auth")]
    [SwaggerOperation(Summary = "Disable MFA (requires valid TOTP code)")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> MfaDisable(
        [FromBody] MfaCodeDto req, CancellationToken ct)
    {
        var userId = GetCurrentUserId();
        if (userId == Guid.Empty) return Unauthorized();

        var user = await _tenantUsers.GetByIdAsync(userId, ct);
        if (user is null || !user.IsActive) return Unauthorized();

        if (!user.MfaEnabled || user.MfaTotpSecret is null)
            return BadRequest(new { error = "MFA no está activado." });

        if (!VerifyTotpCode(user.MfaTotpSecret, req.Code))
            return BadRequest(new { error = "Código TOTP incorrecto." });

        user.DisableMfa();
        await _uow.SaveChangesAsync(ct);

        _logger.LogInformation("MFA disabled for TenantUser {UserId}", userId);
        return Ok(new { message = "Autenticación de dos factores desactivada." });
    }

    private Guid GetCurrentUserId()
    {
        var v = User.FindFirstValue(ClaimTypes.NameIdentifier)
             ?? User.FindFirstValue("sub");
        return Guid.TryParse(v, out var g) ? g : Guid.Empty;
    }

    private string IssuePendingMfaToken(Guid userId)
    {
        var creds  = new SigningCredentials(_jwtKeys.SigningKey, _jwtKeys.Algorithm);
        var expiry = DateTimeOffset.UtcNow.AddMinutes(PendingMfaExpiryMinutes);
        var claims = new[]
        {
            new Claim("mfa_user_id", userId.ToString()),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
        };
        var token = new JwtSecurityToken(
            issuer:             PendingMfaIssuer,
            audience:           null,
            claims:             claims,
            expires:            expiry.UtcDateTime,
            signingCredentials: creds);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static bool VerifyTotpCode(string base32Secret, string? code)
    {
        if (string.IsNullOrWhiteSpace(code) || code.Length != 6) return false;
        try
        {
            var secretBytes = Base32Encoding.ToBytes(base32Secret);
            var totp        = new Totp(secretBytes);
            // VerificationWindow of 1 allows 1 step (30 s) tolerance for clock skew
            return totp.VerifyTotp(code.Trim(), out _, new VerificationWindow(previous: 1, future: 1));
        }
        catch
        {
            return false;
        }
    }

    // ── Pending Google token ──────────────────────────────────────────────────

    private string IssuePendingGoogleToken(string googleSub, string googleEmail, string googleName)
    {
        var creds  = new SigningCredentials(_jwtKeys.SigningKey, _jwtKeys.Algorithm);
        var expiry = DateTimeOffset.UtcNow.AddMinutes(PendingGoogleExpiryMinutes);

        var claims = new[]
        {
            new Claim("google_sub",   googleSub),
            new Claim("google_email", googleEmail),
            new Claim("google_name",  googleName),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
        };

        var token = new JwtSecurityToken(
            issuer:             PendingGoogleIssuer,
            audience:           null,
            claims:             claims,
            expires:            expiry.UtcDateTime,
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    // ── Token issuance ────────────────────────────────────────────────────────

    private async Task<LoginResponseDto> IssueTokensAsync(TenantUser user, CancellationToken ct)
    {
        // Load Issuer if not already eager-loaded (e.g. from CreateOwner path where Issuer was
        // just inserted and the navigation is not yet hydrated)
        var issuer = user.Issuer ?? await _issuers.GetByIdAsync(user.IssuerId, ct)
            ?? throw new InvalidOperationException(
                $"Issuer {user.IssuerId} not found for TenantUser {user.Id}.");

        var accessToken     = GenerateJwt(user, issuer);
        var rawRefreshToken = GenerateRefreshToken();
        var tokenHash       = HashRefreshToken(rawRefreshToken);
        var expiryDays      = _config.GetValue<int>("Jwt:RefreshTokenExpiryDays", 30);
        var expiresAt       = DateTimeOffset.UtcNow.AddDays(expiryDays);

        user.SetRefreshToken(tokenHash, expiresAt);
        await _uow.SaveChangesAsync(ct);

        SetRefreshCookie(rawRefreshToken, expiresAt);

        return new LoginResponseDto(
            AccessToken: accessToken,
            User:        BuildUserDto(user, issuer));
    }

    // ── JWT generation ────────────────────────────────────────────────────────

    private string GenerateJwt(TenantUser user, Issuer issuer)
    {
        var jwtSection = _config.GetSection("Jwt");
        var creds      = new SigningCredentials(_jwtKeys.SigningKey, _jwtKeys.Algorithm);

        // SuperAdmin (platform-wide) has a shorter-lived token to reduce blast radius
        var defaultExpiry = user.IsPlatformAdmin ? 5 : jwtSection.GetValue<int>("ExpiryMinutes", 15);
        var expiry        = DateTimeOffset.UtcNow.AddMinutes(defaultExpiry);

        // Role mapping:
        //   IsPlatformAdmin → "SuperAdmin"  (cross-tenant access)
        //   Owner           → "Owner"
        //   Manager         → "Manager"
        //   Accountant      → "Accountant"
        //   Viewer          → "Viewer"
        var role = user.IsPlatformAdmin ? "SuperAdmin" : user.Role.ToString();

        var claims = new[]
        {
            // sub / NameIdentifier = TenantUser.Id  (NOT Issuer.Id — changed from pre-refactor)
            new Claim(ClaimTypes.NameIdentifier,    user.Id.ToString()),
            new Claim("sub",                        user.Id.ToString()),
            // userId = TenantUser.Id  (explicit, for clients that want to distinguish sub types)
            new Claim("userId",                     user.Id.ToString()),
            new Claim(ClaimTypes.Email,             user.Email),
            new Claim("email",                      user.Email),
            // tenantId = Issuer.Id — UNCHANGED; all existing controller IDOR guards use this
            new Claim("tenantId",                   issuer.Id.ToString()),
            new Claim("tenantName",                 issuer.TradeName ?? issuer.Name),
            new Claim(ClaimTypes.Role,              role),
            new Claim(JwtRegisteredClaimNames.Jti,  Guid.NewGuid().ToString()),
        };

        var token = new JwtSecurityToken(
            issuer:             jwtSection["Issuer"],
            audience:           jwtSection["Audience"],
            claims:             claims,
            expires:            expiry.UtcDateTime,
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    // ── Cookie helpers ────────────────────────────────────────────────────────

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
            Expires  = DateTimeOffset.UnixEpoch,
        });
    }

    // ── DTO helpers ───────────────────────────────────────────────────────────

    private static UserDto BuildUserDto(TenantUser user, Issuer? issuer = null)
    {
        issuer ??= user.Issuer;
        var role = user.IsPlatformAdmin ? "SuperAdmin" : user.Role.ToString();
        return new UserDto(
            Id:             user.Id.ToString(),
            Email:          user.Email,
            TenantId:       user.IssuerId.ToString(),
            TenantName:     issuer?.TradeName ?? issuer?.Name ?? "",
            Roles:          [role],
            EmailConfirmed: user.EmailConfirmed,
            MfaEnabled:     user.MfaEnabled);
    }

    // ── Cryptographic helpers ─────────────────────────────────────────────────

    private static string GenerateRefreshToken()
        => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    private static string GenerateResetToken()
        => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))
                  .Replace('+', '-').Replace('/', '_').TrimEnd('=');

    // Unified token hash (SHA-256 hex) — used for reset, verify-email, and invite tokens
    private static string HashToken(string rawToken)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken)))
                  .ToLowerInvariant();

    private static string HashRefreshToken(string rawToken)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken)))
                  .ToLowerInvariant();

    // ── Password hashing — SEC-001 ────────────────────────────────────────────
    //
    // Format:
    //   Argon2id (new):  "argon2id:{base64salt}:{base64hash}"
    //   PBKDF2   (legacy): "{base64salt}:{base64hash}"   (no prefix, exactly 1 colon)
    //
    // Argon2id parameters (OWASP 2023):
    //   Memory = 64 MB, Iterations = 3, Parallelism = 1, Output = 32 bytes
    //   Upgrade path: PBKDF2 hashes are transparently re-hashed on successful login.

    private const string Argon2idPrefix   = "argon2id:";
    private const int    Argon2Memory     = 65_536; // 64 MB in kibibytes
    private const int    Argon2Iterations = 3;
    private const int    Argon2Threads    = 1;
    private const int    Argon2HashLength = 32;

    private static string HashPassword(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(16);
        using var argon2 = new Argon2id(Encoding.UTF8.GetBytes(password))
        {
            Salt              = salt,
            MemorySize        = Argon2Memory,
            Iterations        = Argon2Iterations,
            DegreeOfParallelism = Argon2Threads
        };
        var hash = argon2.GetBytes(Argon2HashLength);
        return $"{Argon2idPrefix}{Convert.ToBase64String(salt)}:{Convert.ToBase64String(hash)}";
    }

    private static bool VerifyPassword(string password, string stored)
    {
        if (stored.StartsWith(Argon2idPrefix, StringComparison.Ordinal))
        {
            // Argon2id path
            var remainder = stored[Argon2idPrefix.Length..];
            var parts = remainder.Split(':');
            if (parts.Length != 2) return false;

            byte[] salt, expected;
            try
            {
                salt     = Convert.FromBase64String(parts[0]);
                expected = Convert.FromBase64String(parts[1]);
            }
            catch { return false; }

            using var argon2 = new Argon2id(Encoding.UTF8.GetBytes(password))
            {
                Salt              = salt,
                MemorySize        = Argon2Memory,
                Iterations        = Argon2Iterations,
                DegreeOfParallelism = Argon2Threads
            };
            var actual = argon2.GetBytes(Argon2HashLength);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
        else
        {
            // Legacy PBKDF2-SHA256 path (no prefix)
            var parts = stored.Split(':');
            if (parts.Length != 2) return false;

            byte[] salt, expected;
            try
            {
                salt     = Convert.FromBase64String(parts[0]);
                expected = Convert.FromBase64String(parts[1]);
            }
            catch { return false; }

            var actual = Rfc2898DeriveBytes.Pbkdf2(
                password, salt, 100_000, HashAlgorithmName.SHA256, 32);
            return CryptographicOperations.FixedTimeEquals(actual, expected);
        }
    }

    // Returns true if the stored hash uses the legacy PBKDF2 format (no Argon2id prefix).
    private static bool PasswordNeedsUpgrade(string stored)
        => !stored.StartsWith(Argon2idPrefix, StringComparison.Ordinal);

    private string FrontendBase()
        => _config.GetSection("Cors:AllowedOrigins")
                  .GetChildren()
                  .FirstOrDefault()?.Value
           ?? "http://localhost:5173";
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
    /// <summary>RGPD Art. 7 — must be true.</summary>
    bool AcceptsPrivacyPolicy = false);

public record LoginResponseDto(string AccessToken, UserDto User);
public record RefreshResponseDto(string AccessToken, UserDto User);

/// <summary>
/// Authenticated user info returned in login/refresh/me responses.
/// Id = TenantUser.Id, TenantId = Issuer.Id (both are UUIDs but different entities).
/// </summary>
public record UserDto(
    string   Id,
    string   Email,
    string   TenantId,
    string   TenantName,
    string[] Roles,
    bool     EmailConfirmed = false,
    bool     MfaEnabled     = false);

public record ForgotPasswordRequestDto(string Email);

public record ResetPasswordRequestDto(
    string Token,
    string NewPassword,
    string ConfirmPassword);

public record GoogleSignInRequestDto(string IdToken);

public record GoogleSignInResponseDto(
    string   Status,
    string?  AccessToken,
    UserDto? User,
    bool     Linked,
    string?  PendingToken,
    string?  Email,
    string?  Name);

public record VerifyEmailRequestDto(string Token);
public record ResendVerificationRequestDto(string Email);

public record CompleteGoogleRegistrationDto(
    string  PendingToken,
    string  TaxId,
    string  Name,
    string? TradeName,
    string? Phone,
    string? Address,
    string? PostalCode,
    string? City,
    string? ProvinceCode,
    bool    AcceptsPrivacyPolicy = false);

public record AcceptInviteDto(string Token, string Password, string ConfirmPassword);
public record LoginMfaRequiredDto(string Status, string MfaToken);
public record MfaSetupDto(string Secret, string OtpauthUri);
public record MfaCodeDto(string Code);
public record MfaVerifyDto(string MfaToken, string Code);
