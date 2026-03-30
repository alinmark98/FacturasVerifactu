using System.Collections.Concurrent;
using System.Security.Cryptography.X509Certificates;
using Facturas.Application.Interfaces;
using Microsoft.Extensions.Logging;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// Thread-safe, singleton certificate store.
///
/// OS-store path  : certificates are loaded on first access and cached indefinitely.
/// Encrypted-blob path : certificates are decrypted fresh on every call (EphemeralKeySet —
///                       private key bytes stay in memory, never touch disk) and are NOT cached.
/// </summary>
public sealed class CertificateStore : ICertificateStore
{
    // Null sentinel: thumbprint was looked up and not found in OS store
    private readonly ConcurrentDictionary<string, X509Certificate2?> _cache
        = new(StringComparer.OrdinalIgnoreCase);

    private readonly ICertificateProtector         _protector;
    private readonly ILogger<CertificateStore>     _logger;

    public CertificateStore(ICertificateProtector protector, ILogger<CertificateStore> logger)
    {
        _protector = protector;
        _logger    = logger;
    }

    /// <inheritdoc/>
    public X509Certificate2? GetByThumbprint(string thumbprint)
    {
        if (string.IsNullOrWhiteSpace(thumbprint)) return null;
        return _cache.GetOrAdd(thumbprint, LoadFromStore);
    }

    /// <inheritdoc/>
    public X509Certificate2? GetFromEncryptedBlob(byte[] encryptedBlob, byte[] iv)
    {
        if (encryptedBlob is null || encryptedBlob.Length == 0) return null;
        if (iv is null || iv.Length == 0) return null;

        try
        {
            var pfxBytes = _protector.Decrypt(encryptedBlob, iv);

            // EphemeralKeySet: private key lives only in process memory — never written to disk.
            var cert = new X509Certificate2(
                pfxBytes,
                (string?)null,                          // password was stripped at upload time
                X509KeyStorageFlags.EphemeralKeySet);

            // Zero out the decrypted PFX bytes immediately after loading
            CryptographicOperations_Zero(pfxBytes);

            LogCertInfo(cert, "encrypted blob");
            return cert;
        }
        catch (System.Security.Cryptography.CryptographicException ex)
        {
            _logger.LogError(ex,
                "Failed to decrypt certificate blob — wrong key or tampered data");
            return null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error loading certificate from encrypted blob");
            return null;
        }
    }

    /// <inheritdoc/>
    public bool HasCertificate(string thumbprint)
        => GetByThumbprint(thumbprint) is not null;

    // ── Private helpers ────────────────────────────────────────────────────────

    private X509Certificate2? LoadFromStore(string thumbprint)
    {
        foreach (var location in new[] { StoreLocation.CurrentUser, StoreLocation.LocalMachine })
        {
            using var store = new X509Store(StoreName.My, location);
            try
            {
                store.Open(OpenFlags.ReadOnly | OpenFlags.OpenExistingOnly);
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Could not open certificate store {Location}", location);
                continue;
            }

            var matches = store.Certificates.Find(
                X509FindType.FindByThumbprint,
                thumbprint,
                validOnly: false);

            if (matches.Count > 0)
            {
                var cert = matches[0];
                LogCertInfo(cert, $"{location} store");
                return cert;
            }
        }

        _logger.LogWarning(
            "Certificate {Thumbprint}… not found in CurrentUser or LocalMachine stores",
            thumbprint[..Math.Min(8, thumbprint.Length)]);

        return null;
    }

    private void LogCertInfo(X509Certificate2 cert, string source)
    {
        _logger.LogInformation(
            "Certificate loaded from {Source}: Subject={Subject}, " +
            "Expires={Expiry:yyyy-MM-dd}, HasPrivateKey={HasKey}",
            source, cert.Subject, cert.NotAfter, cert.HasPrivateKey);

        if (!cert.HasPrivateKey)
            _logger.LogWarning(
                "Certificate from {Source} has no private key — signing and mTLS will fail", source);

        if (cert.NotAfter < DateTime.UtcNow)
            _logger.LogWarning(
                "Certificate from {Source} expired {Expiry:yyyy-MM-dd} — AEAT may reject it",
                source, cert.NotAfter);
    }

    // Explicit zeroing so the GC doesn't leave PFX bytes in memory longer than needed.
    // Not a security guarantee (GC can still have copies) but reduces the exposure window.
    private static void CryptographicOperations_Zero(byte[] bytes)
        => System.Security.Cryptography.CryptographicOperations.ZeroMemory(bytes);
}
