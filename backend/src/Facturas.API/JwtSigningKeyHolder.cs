using Microsoft.IdentityModel.Tokens;

namespace Facturas.API;

/// <summary>
/// Holds the JWT signing and validation keys so that AuthController can generate
/// tokens with the correct algorithm (RS256 in production, HS256 in dev).
///
/// Registered as singleton in Program.cs after the key material is loaded from config.
/// Injected into AuthController via constructor injection.
/// </summary>
public sealed class JwtSigningKeyHolder
{
    /// <summary>Key used to SIGN new tokens (private key for RS256, shared key for HS256).</summary>
    public SecurityKey SigningKey { get; }

    /// <summary>Key used to VALIDATE tokens (public key for RS256, shared key for HS256).</summary>
    public SecurityKey ValidationKey { get; }

    /// <summary>
    /// Algorithm identifier used in the JWT header.
    /// "RS256" when asymmetric RSA keys are configured; "HS256" for dev/fallback.
    /// </summary>
    public string Algorithm { get; }

    public JwtSigningKeyHolder(SecurityKey signingKey, SecurityKey validationKey)
    {
        SigningKey     = signingKey;
        ValidationKey  = validationKey;
        Algorithm      = signingKey is RsaSecurityKey
            ? SecurityAlgorithms.RsaSha256
            : SecurityAlgorithms.HmacSha256;
    }
}
