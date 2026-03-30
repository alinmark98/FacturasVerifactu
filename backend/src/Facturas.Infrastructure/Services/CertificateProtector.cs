using System.Security.Cryptography;
using Facturas.Application.Interfaces;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// AES-256-GCM implementation of <see cref="ICertificateProtector"/>.
///
/// GCM provides authenticated encryption: the 16-byte tag makes any
/// modification to the stored blob detectable at decrypt time.
///
/// Nonce: 12 bytes, randomly generated per encryption (never reused).
/// Tag:   16 bytes, appended to the end of the stored ciphertext blob.
///
/// Key source (in priority order):
///   1. CertificateProtection:MasterKey in configuration (base64, 32 bytes) — REQUIRED in production
///   2. Dev-only fallback derived from environment + app name (logs an error warning)
/// </summary>
public sealed class CertificateProtector : ICertificateProtector
{
    private const int NonceSize = 12; // 96-bit nonce — GCM recommendation
    private const int TagSize   = 16; // 128-bit authentication tag

    private readonly byte[]                       _masterKey;
    private readonly ILogger<CertificateProtector> _logger;

    public CertificateProtector(IConfiguration config, ILogger<CertificateProtector> logger)
    {
        _logger = logger;

        var base64Key = config["CertificateProtection:MasterKey"];

        if (!string.IsNullOrWhiteSpace(base64Key))
        {
            _masterKey = Convert.FromBase64String(base64Key);

            if (_masterKey.Length != 32)
                throw new InvalidOperationException(
                    "CertificateProtection:MasterKey must be exactly 32 bytes (256 bits) " +
                    $"after base64 decoding. Got {_masterKey.Length} bytes.");
        }
        else
        {
            // Dev fallback: deterministic but NOT cryptographically appropriate for production.
            // Derived from machine name so it survives restarts on the same machine.
            _logger.LogError(
                "CertificateProtection:MasterKey is not configured. " +
                "A deterministic dev key is being used — certificates stored with this key " +
                "CANNOT be recovered on a different machine. " +
                "Set CertificateProtection:MasterKey in your environment before storing real certificates.");

            var seed = $"facturas-dev:{Environment.MachineName}";
            _masterKey = HMACSHA256.HashData(
                "facturas-dev-key-derivation"u8.ToArray(),
                System.Text.Encoding.UTF8.GetBytes(seed));
        }
    }

    /// <inheritdoc/>
    public (byte[] CipherText, byte[] Iv) Encrypt(byte[] plainText)
    {
        var nonce      = RandomNumberGenerator.GetBytes(NonceSize);
        var cipherText = new byte[plainText.Length];
        var tag        = new byte[TagSize];

        using var aes = new AesGcm(_masterKey, TagSize);
        aes.Encrypt(nonce, plainText, cipherText, tag);

        // Append tag to ciphertext so the stored blob is self-contained
        var blob = new byte[cipherText.Length + TagSize];
        cipherText.CopyTo(blob, 0);
        tag.CopyTo(blob, cipherText.Length);

        return (blob, nonce);
    }

    /// <inheritdoc/>
    public byte[] Decrypt(byte[] cipherTextWithTag, byte[] iv)
    {
        if (cipherTextWithTag.Length < TagSize)
            throw new CryptographicException("Certificate blob is too short to contain an authentication tag.");

        var tagOffset  = cipherTextWithTag.Length - TagSize;
        var cipherText = cipherTextWithTag[..tagOffset];
        var tag        = cipherTextWithTag[tagOffset..];
        var plainText  = new byte[cipherText.Length];

        using var aes = new AesGcm(_masterKey, TagSize);
        aes.Decrypt(iv, cipherText, tag, plainText); // throws CryptographicException if tag fails

        return plainText;
    }
}
