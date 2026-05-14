namespace Facturas.Domain.Entities;

/// <summary>
/// Holds the logo blob for an Issuer.
/// Mapped to the same <c>issuers</c> table via EF Core table-splitting so that
/// regular queries against <see cref="Issuer"/> never load the logo column (up to ~500 KB).
/// Only fetched when <c>Include(i => i.Logo)</c> is called explicitly.
/// </summary>
public sealed class IssuerLogo
{
    public Guid    IssuerId { get; internal set; }
    public string? Data     { get; private set; }

    internal IssuerLogo() { }

    internal void SetData(string? data) => Data = data;
}
