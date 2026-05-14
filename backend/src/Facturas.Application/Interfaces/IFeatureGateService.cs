using Facturas.Domain.Enums;

namespace Facturas.Application.Interfaces;

/// <summary>
/// Evaluates which features are available for a given issuer based on their
/// subscription plan and compliance mode.
///
/// DESIGN PRINCIPLES:
///   - Methods return booleans, not exceptions — callers decide how to handle denial.
///   - Each check is named after the feature, not the plan, to decouple UI from billing tiers.
///   - All checks are synchronous (plan is on the in-memory Issuer aggregate).
///
/// USAGE:
///   Inject into command handlers or controllers to gate operations before execution.
///   Never inject directly into domain entities — domain rules must remain billing-agnostic.
/// </summary>
public interface IFeatureGateService
{
    // ── Issuance & compliance ─────────────────────────────────────────────────

    /// <summary>
    /// True when the issuer can officially issue invoices (assign number, lock document).
    /// Available from Starter plan upwards.
    /// Free-tier users can only save drafts; issuance requires login + Starter+.
    /// </summary>
    bool CanIssueInvoices(SubscriptionPlan plan);

    /// <summary>
    /// True when the issuer should create an InvoiceRecord (local hash chain) at issuance.
    /// Requires ComplianceMode >= LocalChain.
    /// </summary>
    bool RequiresHashChain(ComplianceMode mode);

    /// <summary>
    /// True when the issuer must submit VeriFactu records to AEAT.
    /// Requires ComplianceMode == VeriFactu.
    /// </summary>
    bool RequiresAeatSubmission(ComplianceMode mode);

    // ── Workspace features ────────────────────────────────────────────────────

    /// <summary>True when the issuer can manage persistent customers and products.</summary>
    bool CanManageWorkspace(SubscriptionPlan plan);

    /// <summary>True when the issuer can add team members (multi-user workspace).</summary>
    bool CanManageTeam(SubscriptionPlan plan);

    // ── Analytics & reporting ─────────────────────────────────────────────────

    /// <summary>True when the issuer has access to the analytics dashboard.</summary>
    bool CanAccessAnalytics(SubscriptionPlan plan);

    // ── VeriFactu-specific ────────────────────────────────────────────────────

    /// <summary>True when the issuer can submit to AEAT and access the VeriFactu ledger.</summary>
    bool CanAccessVeriFactu(ComplianceMode mode);

    /// <summary>True when the issuer can generate the official VeriFactu QR code.</summary>
    bool CanGenerateQrCode(ComplianceMode mode);
}
