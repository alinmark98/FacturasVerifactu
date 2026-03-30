using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/issuers")]
[Authorize]
[Produces("application/json")]
public sealed class IssuersController : ControllerBase
{
    private readonly IIssuerRepository      _issuers;
    private readonly ICertificateStore      _certificates;
    private readonly ICertificateProtector  _protector;
    private readonly IUnitOfWork            _uow;

    public IssuersController(
        IIssuerRepository     issuers,
        ICertificateStore     certificates,
        ICertificateProtector protector,
        IUnitOfWork           uow)
    {
        _issuers      = issuers;
        _certificates = certificates;
        _protector    = protector;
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

        var issuer = await _issuers.GetByIdAsync(id, ct);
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
        var issuer = await _issuers.GetByIdAsync(id, ct);
        if (issuer is null) return NotFound();

        // ETag + Cache-Control so browsers can cache and avoid re-downloading.
        // The ETag is a short hash of the base64 content — changes only on upload/delete.
        if (issuer.LogoBase64 is { Length: > 0 } logo)
        {
            var hash = Convert.ToHexString(
                SHA256.HashData(Encoding.UTF8.GetBytes(logo))[..8]);
            var etag = $"\"{hash}\"";

            Response.Headers.ETag         = etag;
            Response.Headers.CacheControl = "private, max-age=3600";

            if (Request.Headers.IfNoneMatch == etag)
                return StatusCode(StatusCodes.Status304NotModified);
        }

        return Ok(new LogoResponseDto(issuer.LogoBase64));
    }

    private static IssuerResponseDto MapToDto(Issuer i) => new(
        i.Id, i.TaxId, i.Name, i.TradeName,
        i.Address, i.PostalCode, i.City,
        i.ProvinceCode, i.CountryCode,
        i.Email, i.Phone, i.IsActive,
        !string.IsNullOrWhiteSpace(i.CertificateThumbprint),
        i.CreatedAt);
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
    string? Phone        = null);

public record IssuerResponseDto(
    Guid           Id,
    string         TaxId,
    string         Name,
    string?        TradeName,
    string         Address,
    string         PostalCode,
    string         City,
    string         ProvinceCode,
    string         CountryCode,
    string         Email,
    string?        Phone,
    bool           IsActive,
    bool           HasCertificate,
    DateTimeOffset CreatedAt);

public record ConfigureCertificateDto(
    /// <summary>Base64-encoded PFX/PKCS#12 bytes (recommended — stored encrypted in DB).</summary>
    string? PfxBase64   = null,
    /// <summary>Password for the PFX file. Optional if the PFX has no password.</summary>
    string? PfxPassword = null,
    /// <summary>SHA-1 thumbprint of a certificate already installed in the OS store (alternative to upload).</summary>
    string? Thumbprint  = null);

public record SetLogoDto(string? LogoBase64);
public record LogoResponseDto(string? LogoBase64);

public record CertificateStatusDto(
    bool            IsConfigured,
    string?         Thumbprint,
    string?         Subject,
    string?         Issuer,
    DateTime?       ValidFrom,
    DateTime?       ValidTo,
    bool            HasPrivateKey,
    bool            IsExpired);
