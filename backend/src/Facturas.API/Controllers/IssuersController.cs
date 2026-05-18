using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Swashbuckle.AspNetCore.Annotations;
using System.Security.Claims;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/issuers")]
[Authorize]
[Produces("application/json")]
public sealed class IssuersController : ControllerBase
{
    private readonly IIssuerRepository      _issuers;
    private readonly IInvoiceRepository     _invoices;
    private readonly ICustomerRepository    _customers;
    private readonly ICertificateStore      _certificates;
    private readonly ICertificateProtector  _protector;
    private readonly IAuditLogRepository    _auditLogs;
    private readonly IUnitOfWork            _uow;

    public IssuersController(
        IIssuerRepository     issuers,
        IInvoiceRepository    invoices,
        ICustomerRepository   customers,
        ICertificateStore     certificates,
        ICertificateProtector protector,
        IAuditLogRepository   auditLogs,
        IUnitOfWork           uow)
    {
        _issuers      = issuers;
        _invoices     = invoices;
        _customers    = customers;
        _certificates = certificates;
        _protector    = protector;
        _auditLogs    = auditLogs;
        _uow          = uow;
    }

    [HttpPost]
    [SwaggerOperation(Summary = "Register a new issuer (empresa/autónomo)")]
    [ProducesResponseType(typeof(IssuerResponseDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create([FromBody] CreateIssuerDto dto, CancellationToken ct)
    {
        if (await _issuers.ExistsByTaxIdAsync(dto.TaxId, ct))
            throw new DomainException("ISSUER_DUPLICATE_TAXID",
                $"An issuer with TaxId '{dto.TaxId}' already exists.");

        var issuer = Issuer.Create(
            dto.TaxId, dto.Name, dto.Address, dto.PostalCode,
            dto.City, dto.ProvinceCode, dto.Email,
            dto.TradeName, dto.Phone);

        await _issuers.AddAsync(issuer, ct);
        await _uow.SaveChangesAsync(ct);

        return CreatedAtAction(nameof(GetById), new { id = issuer.Id }, MapToDto(issuer));
    }

    [HttpGet("{id:guid}")]
    [SwaggerOperation(Summary = "Get issuer by ID")]
    [ProducesResponseType(typeof(IssuerResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var issuer = await _issuers.GetByIdAsync(id, ct);
        return issuer is null ? NotFound() : Ok(MapToDto(issuer));
    }

    [HttpPut("{id:guid}")]
    [SwaggerOperation(Summary = "Update issuer details")]
    [ProducesResponseType(typeof(IssuerResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] UpdateIssuerDto dto,
        CancellationToken ct)
    {
        var issuer = await _issuers.GetByIdAsync(id, ct);
        if (issuer is null) return NotFound();

        issuer.Update(
            dto.Name,
            dto.Address      ?? issuer.Address,
            dto.PostalCode   ?? issuer.PostalCode,
            dto.City         ?? issuer.City,
            dto.ProvinceCode ?? issuer.ProvinceCode,
            dto.Email        ?? issuer.Email,
            dto.TradeName,
            dto.Phone);
        issuer.SetIban(dto.Iban);

        await _uow.SaveChangesAsync(ct);
        return Ok(MapToDto(issuer));
    }

    /// <summary>
    /// Configures the FNMT certificate for AEAT mutual TLS authentication and Facturae XML signing.
    ///
    /// Accepts either:
    ///   a) A base64-encoded PFX file + optional password (recommended — stored encrypted in DB).
    ///   b) A certificate thumbprint already installed in the OS certificate store (no upload).
    ///
    /// Validations performed before storing:
    ///   - Certificate can be parsed (correct password)
    ///   - Certificate has a private key (required for signing)
    ///   - Certificate subject contains the issuer's TaxId (NIF must match)
    ///
    /// The PFX bytes are immediately encrypted with AES-256-GCM before storage.
    /// The original bytes and password are never persisted in plain text.
    /// </summary>
    [HttpPut("{id:guid}/certificate")]
    [SwaggerOperation(Summary = "Configure FNMT certificate for AEAT mTLS")]
    [ProducesResponseType(typeof(CertificateStatusDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> ConfigureCertificate(
        Guid id,
        [FromBody] ConfigureCertificateDto dto,
        CancellationToken ct)
    {
        var issuer = await _issuers.GetByIdAsync(id, ct);
        if (issuer is null) return NotFound();

        X509Certificate2 cert;

        if (!string.IsNullOrWhiteSpace(dto.PfxBase64))
        {
            // ── Path A: PFX upload ────────────────────────────────────────────
            byte[] pfxBytes;
            try
            {
                pfxBytes = Convert.FromBase64String(dto.PfxBase64);
            }
            catch (FormatException)
            {
                throw new DomainException("CERT_INVALID_BASE64",
                    "PfxBase64 is not valid base-64.");
            }

            try
            {
                // EphemeralKeySet: private key never written to disk during validation
                cert = new X509Certificate2(
                    pfxBytes,
                    dto.PfxPassword ?? "",
                    X509KeyStorageFlags.EphemeralKeySet);
            }
            catch (Exception ex)
            {
                throw new DomainException("CERT_LOAD_FAILED",
                    $"Could not load the PFX certificate: {ex.Message} " +
                    "Check that the file is a valid PFX/PKCS#12 and the password is correct.");
            }
            finally
            {
                // Zero PFX bytes from memory as early as possible
                System.Security.Cryptography.CryptographicOperations.ZeroMemory(pfxBytes);
            }

            ValidateCertificate(cert, issuer.TaxId);

            // Re-export as PFX without password so we control the format stored in DB.
            // The password protection is replaced by AES-256-GCM encryption.
            var rawPfx = cert.Export(X509ContentType.Pkcs12);
            var (cipherText, iv) = _protector.Encrypt(rawPfx);
            System.Security.Cryptography.CryptographicOperations.ZeroMemory(rawPfx);

            issuer.UpdateCertificateFromUpload(cert.Thumbprint, cipherText, iv);
        }
        else if (!string.IsNullOrWhiteSpace(dto.Thumbprint))
        {
            // ── Path B: OS cert store (no upload) ────────────────────────────
            var storeCert = _certificates.GetByThumbprint(dto.Thumbprint);
            if (storeCert is null)
                throw new DomainException("CERT_NOT_FOUND",
                    $"No certificate with thumbprint '{dto.Thumbprint}' found in " +
                    "CurrentUser\\My or LocalMachine\\My. " +
                    "Install the certificate with its private key before registering it here.");

            ValidateCertificate(storeCert, issuer.TaxId);
            cert = storeCert;

            issuer.UpdateCertificateFromStore(dto.Thumbprint);
        }
        else
        {
            throw new DomainException("CERT_CONFIG_INVALID",
                "Provide either PfxBase64 (recommended) or a certificate Thumbprint from the OS store.");
        }

        // SEC: Certificate changes are high-impact fiscal security events — full audit trail required.
        var certAudit = AuditLog.Create(
            "Issuer", issuer.Id, "ISSUER_CERTIFICATE_UPDATED",
            GetUserId(), GetUserEmail(),
            JsonSerializer.Serialize(new
            {
                Thumbprint = cert.Thumbprint,
                Subject    = cert.Subject,
                ValidTo    = cert.NotAfter,
                Source     = dto.PfxBase64 is not null ? "PfxUpload" : "OsStore"
            }),
            GetIpAddress());
        await _auditLogs.AddAsync(certAudit, ct);

        await _uow.SaveChangesAsync(ct);

        return Ok(BuildCertStatusDto(cert));
    }

    private static void ValidateCertificate(X509Certificate2 cert, string issuerTaxId)
    {
        if (!cert.HasPrivateKey)
            throw new DomainException("CERT_NO_PRIVATE_KEY",
                "The certificate does not contain a private key. " +
                "AEAT mutual TLS and XML signing require the private key.");

        // Verify the certificate subject contains the issuer's NIF.
        // FNMT certificates for empresas embed the NIF in the Subject (CN or serialNumber field).
        var subject = cert.Subject;
        if (!subject.Contains(issuerTaxId, StringComparison.OrdinalIgnoreCase))
            throw new DomainException("CERT_NIF_MISMATCH",
                $"The certificate subject '{subject}' does not contain the issuer's TaxId '{issuerTaxId}'. " +
                "Upload the FNMT certificate issued to this specific company.");
    }

    // ── RGPD Art. 20 — Portabilidad de datos ─────────────────────────────────

    /// <summary>
    /// Exporta todos los datos personales del emisor en formato estructurado JSON.
    /// RGPD Art. 20 — Derecho a la portabilidad de los datos.
    /// Solo el propio emisor puede exportar sus datos (validación por claim JWT).
    /// </summary>
    [HttpGet("{id:guid}/export")]
    [SwaggerOperation(Summary = "Exportar todos los datos del emisor (RGPD Art. 20 — portabilidad)")]
    [Produces("application/json")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> ExportData(Guid id, CancellationToken ct)
    {
        // Solo el propio emisor puede exportar sus datos
        var requesterId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
                       ?? User.FindFirst("sub")?.Value;
        if (requesterId is null || !Guid.TryParse(requesterId, out var requesterGuid) || requesterGuid != id)
            return Forbid();

        var issuer = await _issuers.GetByIdAsync(id, ct);
        if (issuer is null) return NotFound();

        var (invoices, _) = await _invoices.GetByIssuerFilteredAsync(id, 1, int.MaxValue, ct: ct);
        var customers      = await _customers.GetByIssuerAsync(id, ct: ct);

        var export = new
        {
            ExportDate    = DateTimeOffset.UtcNow,
            RgpdArticle   = "RGPD Art. 20 — Derecho a la portabilidad de los datos",
            Issuer = new
            {
                issuer.Id,
                issuer.TaxId,
                issuer.Name,
                issuer.TradeName,
                issuer.Email,
                issuer.Phone,
                issuer.Address,
                issuer.PostalCode,
                issuer.City,
                issuer.ProvinceCode,
                issuer.CountryCode,
                issuer.CreatedAt
            },
            Customers = customers.Select(c => new
            {
                c.Id, c.TaxId, c.Name, c.TradeName,
                c.Email, c.Phone, c.Address, c.CreatedAt
            }),
            Invoices = invoices.Select(i => new
            {
                i.Id, i.InvoiceNumber, i.SeriesCode,
                i.InvoiceType, i.Status, i.IssueDate,
                i.TotalTaxableBase, i.TotalTaxAmount, i.TotalAmount,
                i.CurrencyCode, i.Notes, i.CreatedAt
            })
        };

        var json = JsonSerializer.Serialize(export, new JsonSerializerOptions
        {
            WriteIndented = true,
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        });

        return File(
            System.Text.Encoding.UTF8.GetBytes(json),
            "application/json",
            $"datos-personales-{issuer.TaxId}-{DateTimeOffset.UtcNow:yyyyMMdd}.json");
    }

    /// <summary>Returns the certificate status for an issuer without exposing sensitive data.</summary>
    [HttpGet("{id:guid}/certificate")]
    [SwaggerOperation(Summary = "Get FNMT certificate status for an issuer")]
    [ProducesResponseType(typeof(CertificateStatusDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetCertificateStatus(Guid id, CancellationToken ct)
    {
        var issuer = await _issuers.GetByIdAsync(id, ct);
        if (issuer is null) return NotFound();

        if (string.IsNullOrWhiteSpace(issuer.CertificateThumbprint))
            return Ok(new CertificateStatusDto(false, null, null, null, null, null, false, false));

        // Load the cert to read its metadata — prefer DB blob over OS store
        X509Certificate2? cert = null;
        if (issuer.EncryptedCertBlob is not null && issuer.CertIv is not null)
            cert = _certificates.GetFromEncryptedBlob(issuer.EncryptedCertBlob, issuer.CertIv);
        else
            cert = _certificates.GetByThumbprint(issuer.CertificateThumbprint);

        if (cert is null)
            return Ok(new CertificateStatusDto(
                IsConfigured:  true,
                Thumbprint:    issuer.CertificateThumbprint,
                Subject:       null,
                Issuer:        null,
                ValidFrom:     null,
                ValidTo:       null,
                HasPrivateKey: false,
                IsExpired:     false));

        return Ok(BuildCertStatusDto(cert));
    }

    private static CertificateStatusDto BuildCertStatusDto(X509Certificate2 cert) => new(
        IsConfigured:  true,
        Thumbprint:    cert.Thumbprint,
        Subject:       cert.Subject,
        Issuer:        cert.Issuer,
        ValidFrom:     cert.NotBefore,
        ValidTo:       cert.NotAfter,
        HasPrivateKey: cert.HasPrivateKey,
        IsExpired:     cert.NotAfter < DateTime.UtcNow);

    // 700 000 chars ≈ 500 KB decoded (base64 overhead ~33 %).
    // After frontend compression a logo is typically 30–60 KB, so this is very generous.
    private const int LogoBase64MaxLength = 700_000;

    /// <summary>Uploads or updates the company logo (base64-encoded data URL).</summary>
    [HttpPut("{id:guid}/logo")]
    [SwaggerOperation(Summary = "Upload or update company logo (base64)")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> SetLogo(
        Guid id,
        [FromBody] SetLogoDto dto,
        CancellationToken ct)
    {
        if (dto.LogoBase64 is { Length: > 0 } logo && logo.Length > LogoBase64MaxLength)
            return BadRequest(new ProblemDetails
            {
                Title  = "Logo demasiado grande",
                Detail = "El logo supera el límite de 500 KB. Usa la compresión del cliente o reduce la resolución.",
                Status = StatusCodes.Status400BadRequest,
            });

        var issuer = await _issuers.GetByIdWithLogoAsync(id, ct);
        if (issuer is null) return NotFound();

        issuer.SetLogo(dto.LogoBase64);
        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Returns the company logo as base64 data URL.</summary>
    [HttpGet("{id:guid}/logo")]
    [SwaggerOperation(Summary = "Get company logo (base64)")]
    [ProducesResponseType(typeof(LogoResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status304NotModified)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetLogo(Guid id, CancellationToken ct)
    {
        var issuer = await _issuers.GetByIdWithLogoAsync(id, ct);
        if (issuer is null) return NotFound();

        // ETag + Cache-Control so browsers can cache and avoid re-downloading.
        // The ETag is a short hash of the base64 content — changes only on upload/delete.
        if (issuer.Logo?.Data is { Length: > 0 } logo)
        {
            var hash = Convert.ToHexString(
                SHA256.HashData(Encoding.UTF8.GetBytes(logo))[..8]);
            var etag = $"\"{hash}\"";

            Response.Headers.ETag         = etag;
            Response.Headers.CacheControl = "private, max-age=3600";

            if (Request.Headers.IfNoneMatch == etag)
                return StatusCode(StatusCodes.Status304NotModified);
        }

        return Ok(new LogoResponseDto(issuer.Logo?.Data));
    }

    /// <summary>
    /// Configures whether this issuer is subject to mandatory VeriFactu AEAT submission.
    /// Orden HAC/1177/2024 defines a phased rollout — issuers below the threshold
    /// may set this to false to maintain a local hash chain without AEAT submission.
    ///
    /// Only SuperAdmins can change this setting.
    /// </summary>
    [HttpPut("{id:guid}/verifactu-mode")]
    [Authorize(Roles = "SuperAdmin")]
    [SwaggerOperation(Summary = "Configure VeriFactu mandatory mode per issuer (SuperAdmin only)")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> SetVeriFactuMode(
        Guid id,
        [FromBody] SetVeriFactuModeDto dto,
        CancellationToken ct)
    {
        var issuer = await _issuers.GetByIdAsync(id, ct);
        if (issuer is null) return NotFound();

        var previousMode = issuer.ComplianceMode;
        issuer.SetVeriFactuMode(dto.Mandatory);

        var audit = AuditLog.Create(
            "Issuer", issuer.Id, "ISSUER_VERIFACTU_MODE_CHANGED",
            GetUserId(), GetUserEmail(),
            JsonSerializer.Serialize(new { Before = previousMode, After = issuer.ComplianceMode }),
            GetIpAddress());
        await _auditLogs.AddAsync(audit, ct);

        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// Updates the subscription plan for an issuer.
    /// SuperAdmin-only — plan changes are made by the platform, not self-served.
    /// </summary>
    [HttpPut("{id:guid}/plan")]
    [Authorize(Roles = "SuperAdmin")]
    [SwaggerOperation(Summary = "Set subscription plan for an issuer (SuperAdmin only)")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> SetPlan(
        Guid id,
        [FromBody] SetPlanDto dto,
        CancellationToken ct)
    {
        var issuer = await _issuers.GetByIdAsync(id, ct);
        if (issuer is null) return NotFound();

        var previousPlan = issuer.Plan;
        issuer.SetPlan(dto.Plan);

        var audit = AuditLog.Create(
            "Issuer", issuer.Id, "ISSUER_PLAN_CHANGED",
            GetUserId(), GetUserEmail(),
            JsonSerializer.Serialize(new { Before = previousPlan, After = dto.Plan }),
            GetIpAddress());
        await _auditLogs.AddAsync(audit, ct);

        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Updates the compliance mode for an issuer.</summary>
    [HttpPut("{id:guid}/compliance-mode")]
    [Authorize(Roles = "SuperAdmin")]
    [SwaggerOperation(Summary = "Set compliance mode for an issuer (SuperAdmin only)")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> SetComplianceMode(
        Guid id,
        [FromBody] SetComplianceModeDto dto,
        CancellationToken ct)
    {
        var issuer = await _issuers.GetByIdAsync(id, ct);
        if (issuer is null) return NotFound();

        var previousMode = issuer.ComplianceMode;
        issuer.SetComplianceMode(dto.Mode);

        var audit = AuditLog.Create(
            "Issuer", issuer.Id, "ISSUER_COMPLIANCE_MODE_CHANGED",
            GetUserId(), GetUserEmail(),
            JsonSerializer.Serialize(new { Before = previousMode, After = dto.Mode }),
            GetIpAddress());
        await _auditLogs.AddAsync(audit, ct);

        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    // ── Identity helpers (mirrored from InvoicesController for audit logging) ──

    private string GetUserId()
        => User.FindFirst(ClaimTypes.NameIdentifier)?.Value
        ?? User.FindFirst("sub")?.Value
        ?? "anonymous";

    private string GetUserEmail()
        => User.FindFirst(ClaimTypes.Email)?.Value
        ?? User.FindFirst("email")?.Value
        ?? "unknown@unknown.com";

    private string? GetIpAddress()
    {
        var forwarded = HttpContext.Request.Headers["X-Forwarded-For"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(forwarded))
            return forwarded.Split(',')[0].Trim();
        return HttpContext.Connection.RemoteIpAddress?.ToString();
    }

    private static IssuerResponseDto MapToDto(Issuer i) => new(
        i.Id, i.TaxId, i.Name, i.TradeName,
        i.Address, i.PostalCode, i.City,
        i.ProvinceCode, i.CountryCode,
        i.Email, i.Phone, i.Iban, i.IsActive,
        !string.IsNullOrWhiteSpace(i.CertificateThumbprint),
        i.CreatedAt,
        i.Plan,
        i.ComplianceMode,
        i.PlanChangedAt);
}

// ── DTOs ─────────────────────────────────────────────────────────────────────

public record CreateIssuerDto(
    string  TaxId,
    string  Name,
    string  Address,
    string  PostalCode,
    string  City,
    string  ProvinceCode,
    string  Email,
    string? TradeName   = null,
    string? Phone       = null,
    string  CountryCode = "ESP");

public record UpdateIssuerDto(
    string  Name,
    string? TradeName    = null,
    string? Address      = null,
    string? PostalCode   = null,
    string? City         = null,
    string? ProvinceCode = null,
    string? Email        = null,
    string? Phone        = null,
    string? Iban         = null);

public record IssuerResponseDto(
    Guid                                   Id,
    string                                 TaxId,
    string                                 Name,
    string?                                TradeName,
    string                                 Address,
    string                                 PostalCode,
    string                                 City,
    string                                 ProvinceCode,
    string                                 CountryCode,
    string                                 Email,
    string?                                Phone,
    string?                                Iban,
    bool                                   IsActive,
    bool                                   HasCertificate,
    DateTimeOffset                         CreatedAt,
    Facturas.Domain.Enums.SubscriptionPlan Plan,
    Facturas.Domain.Enums.ComplianceMode   ComplianceMode,
    DateTimeOffset?                        PlanChangedAt);

public record ConfigureCertificateDto(
    /// <summary>Base64-encoded PFX/PKCS#12 bytes (recommended — stored encrypted in DB).</summary>
    string? PfxBase64   = null,
    /// <summary>Password for the PFX file. Optional if the PFX has no password.</summary>
    string? PfxPassword = null,
    /// <summary>SHA-1 thumbprint of a certificate already installed in the OS store (alternative to upload).</summary>
    string? Thumbprint  = null);

public record SetLogoDto(string? LogoBase64);
public record LogoResponseDto(string? LogoBase64);

/// <summary>Body for PUT /issuers/{id}/verifactu-mode</summary>
public record SetVeriFactuModeDto(
    /// <summary>
    /// true  = auto-submit to AEAT (VERI*FACTU=S) — default.
    /// false = maintain local hash chain only (VERI*FACTU=N).
    /// </summary>
    bool Mandatory);

public record CertificateStatusDto(
    bool            IsConfigured,
    string?         Thumbprint,
    string?         Subject,
    string?         Issuer,
    DateTime?       ValidFrom,
    DateTime?       ValidTo,
    bool            HasPrivateKey,
    bool            IsExpired);

public record SetPlanDto(Facturas.Domain.Enums.SubscriptionPlan Plan);

public record SetComplianceModeDto(Facturas.Domain.Enums.ComplianceMode Mode);
