namespace Facturas.Domain.Enums;

/// <summary>
/// Subscription tier of a tenant (Issuer).
/// Controls which features are accessible and which compliance obligations apply.
///
/// DESIGN NOTE:
///   Plans are additive — each tier includes everything from the tier below.
///   Compliance obligations (VeriFactu, hash chain) live in ComplianceMode,
///   decoupled from the billing plan so they can be set independently
///   (e.g., a user on Growth who is legally mandated for VeriFactu).
/// </summary>
public enum SubscriptionPlan
{
    /// <summary>
    /// No account required. Quick document creation, temporary drafts (expire after 7 days),
    /// simple PDF export. No fiscal issuance. Designed for top-of-funnel acquisition.
    /// </summary>
    Free = 0,

    /// <summary>
    /// Login required. Persistent workspace: customers, products, saved drafts,
    /// invoice series management. Simple issuance without AEAT submission.
    /// </summary>
    Starter = 1,

    /// <summary>
    /// All Starter features + analytics dashboard, team members, advanced reporting,
    /// local hash chain (no AEAT submission). Designed for growing businesses.
    /// </summary>
    Growth = 2,

    /// <summary>
    /// All Growth features + full VeriFactu compliance: AEAT submission, QR verification,
    /// certified hash chain, official fiscal records, rectificativas.
    /// Required for businesses subject to RD 1007/2023 (Orden HAC/1177/2024).
    /// </summary>
    Compliance = 3,
}
