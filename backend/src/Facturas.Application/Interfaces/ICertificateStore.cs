using System.Security.Cryptography.X509Certificates;

namespace Facturas.Application.Interfaces;

/// <summary>
/// Provides X.509 certificates for AEAT mutual TLS authentication and XML signing.
///
/// Two certificate sources are supported:
///   - OS certificate store (Windows/macOS/Linux) — by thumbprint, cached for process lifetime
///   - Encrypted database blob — decrypted on demand, EphemeralKeySet (never written to disk), NOT cached
///
/// The "encrypted blob" path is preferred for uploaded certificates because it keeps
/// everything self-contained in the database and does not require OS-level installation.
/// </summary>
public interface ICertificateStore
{
    /// <summary>
    /// Returns the certificate matching <paramref name="thumbprint"/> from the OS store, or
    /// <c>null</c> if not found. Result is cached for the process lifetime.
    /// </summary>
    X509Certificate2? GetByThumbprint(string thumbprint);

    /// <summary>
    /// Decrypts and loads a certificate from an AES-256-GCM encrypted PFX blob.
    /// Uses <see cref="X509KeyStorageFlags.EphemeralKeySet"/> — the private key is
    /// never written to disk. The result is NOT cached; a fresh decrypt occurs every call.
    /// </summary>
    X509Certificate2? GetFromEncryptedBlob(byte[] encryptedBlob, byte[] iv);

    /// <summary>
    /// Indicates whether a usable certificate is available for the given thumbprint (OS store).
    /// Does not throw; returns <c>false</c> if not found.
    /// </summary>
    bool HasCertificate(string thumbprint);
}
