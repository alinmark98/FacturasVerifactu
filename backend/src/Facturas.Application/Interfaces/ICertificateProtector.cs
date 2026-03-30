namespace Facturas.Application.Interfaces;

/// <summary>
/// Encrypts and decrypts certificate bytes for secure database storage.
///
/// Uses AES-256-GCM (authenticated encryption) so any tampering with the
/// stored blob is detected at decrypt time (authentication tag mismatch).
///
/// Master key must be configured in <c>CertificateProtection:MasterKey</c>
/// (base-64 encoded 32-byte value). Generate with:
///   [Convert]::ToBase64String((1..32 | % { Get-Random -Max 256 }))  (PowerShell)
///   openssl rand -base64 32                                           (Linux)
/// </summary>
public interface ICertificateProtector
{
    /// <summary>
    /// Encrypts <paramref name="plainText"/> with AES-256-GCM.
    /// Returns the ciphertext (with authentication tag appended) and the
    /// randomly generated nonce (IV). Both values must be stored together.
    /// </summary>
    (byte[] CipherText, byte[] Iv) Encrypt(byte[] plainText);

    /// <summary>
    /// Decrypts <paramref name="cipherTextWithTag"/> using the supplied nonce.
    /// Throws <see cref="System.Security.Cryptography.CryptographicException"/>
    /// if the tag does not match (data tampered or wrong key).
    /// </summary>
    byte[] Decrypt(byte[] cipherTextWithTag, byte[] iv);
}
