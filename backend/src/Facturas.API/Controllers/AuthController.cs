using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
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

    private const string DemoTaxId    = "DEMO00001A";
    private const string DemoEmail    = "demo@empresa.es";
    private const string DemoPassword = "demo123";

    private readonly IConfiguration    _config;
    private readonly IIssuerRepository _issuers;
    private readonly IUnitOfWork       _uow;

    public AuthController(IConfiguration config, IIssuerRepository issuers, IUnitOfWork uow)
    {
        _config  = config;
        _issuers = issuers;
        _uow     = uow;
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

        // ── Demo shortcut ──────────────────────────────────────────────────
        if (string.Equals(email, DemoEmail, StringComparison.Ordinal) && req.Password == DemoPassword)
        {
            var demo = await _issuers.GetByTaxIdAsync(DemoTaxId, ct);
            if (demo is null)
            {
                demo = Issuer.Create(
                    taxId: DemoTaxId, name: "Empresa Demo S.L.",
                    address: "Calle Mayor, 1", postalCode: "28001",
                    city: "Madrid", provinceCode: "MA",
                    email: DemoEmail, tradeName: "Empresa Demo");
                await _issuers.AddAsync(demo, ct);
            }
            return Ok(await IssueTokensAsync(demo, ct));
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
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Register([FromBody] RegisterRequestDto req, CancellationToken ct)
    {
        var email = req.Email.Trim().ToLowerInvariant();
        var taxId = req.TaxId.Trim().ToUpperInvariant();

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
            Roles:      ["Admin"]));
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

        return new LoginResponseDto(
            AccessToken: accessToken,
            User: new UserDto(
                Id:         issuer.Id.ToString(),
                Email:      issuer.Email,
                TenantId:   issuer.Id.ToString(),
                TenantName: issuer.TradeName ?? issuer.Name,
                Roles:      ["Admin"]));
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
        var expiry = DateTimeOffset.UtcNow.AddMinutes(
            jwtSection.GetValue<int>("ExpiryMinutes", 15));

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, issuer.Id.ToString()),
            new Claim("sub",                     issuer.Id.ToString()),
            new Claim(ClaimTypes.Email,          issuer.Email),
            new Claim("email",                   issuer.Email),
            new Claim("tenantId",                issuer.Id.ToString()),
            new Claim("tenantName",              issuer.TradeName ?? issuer.Name),
            new Claim(ClaimTypes.Role,           "Admin"),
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
    string? ProvinceCode);
public record LoginResponseDto(string AccessToken, UserDto User);
public record RefreshResponseDto(string AccessToken, UserDto User);
public record UserDto(string Id, string Email, string TenantId, string TenantName, string[] Roles);
