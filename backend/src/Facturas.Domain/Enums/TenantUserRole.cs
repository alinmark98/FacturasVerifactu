namespace Facturas.Domain.Enums;

/// <summary>
/// Defines the permissions level of a <see cref="Facturas.Domain.Entities.TenantUser"/>
/// within their company tenant.
///
/// Roles are additive: Owner has all Manager permissions, Manager has all Accountant permissions, etc.
/// </summary>
public enum TenantUserRole
{
    /// <summary>
    /// Full access. Can manage fiscal settings, certificates, invite/remove users, and
    /// change any user's role. There must always be at least one active Owner per tenant.
    /// </summary>
    Owner = 0,

    /// <summary>
    /// Operational access. Can create, issue, and cancel invoices and quotes.
    /// Cannot manage users or change company fiscal settings.
    /// </summary>
    Manager = 1,

    /// <summary>
    /// Read + export access. Can view all invoices, export Facturae XML, download PDFs,
    /// and use the GDPR data-portability export. Cannot create or modify invoices.
    /// </summary>
    Accountant = 2,

    /// <summary>
    /// Read-only access. Can view invoices, customers, and quotes.
    /// Cannot export, create, or modify any data.
    /// </summary>
    Viewer = 3,
}
