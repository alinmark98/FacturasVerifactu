using Facturas.Application.Interfaces;
using Facturas.Domain.Enums;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// Stateless, synchronous feature gate implementation.
/// All decisions are derived from the plan/compliance enums — no DB calls needed.
///
/// PLAN MATRIX:
///   Feature                  Free   Starter   Growth   Compliance
///   ──────────────────────── ────── ───────── ──────── ──────────
///   Save drafts              ✓      ✓         ✓        ✓
///   Issue invoices (number)  ✗      ✓         ✓        ✓
///   Customers / Products     ✗      ✓         ✓        ✓
///   Team members             ✗      ✗         ✓        ✓
///   Analytics dashboard      ✗      ✗         ✓        ✓
///   Local hash chain         ✗      ✗         ✓*       ✓
///   VeriFactu + AEAT         ✗      ✗         ✗        ✓
///   QR code (VeriFactu)      ✗      ✗         ✗        ✓
///
///   * Growth can opt-in to LocalChain via ComplianceMode setting.
/// </summary>
public sealed class FeatureGateService : IFeatureGateService
{
    public bool CanIssueInvoices(SubscriptionPlan plan)
        => plan >= SubscriptionPlan.Starter;

    public bool RequiresHashChain(ComplianceMode mode)
        => mode >= ComplianceMode.LocalChain;

    public bool RequiresAeatSubmission(ComplianceMode mode)
        => mode == ComplianceMode.VeriFactu;

    public bool CanManageWorkspace(SubscriptionPlan plan)
        => plan >= SubscriptionPlan.Starter;

    public bool CanManageTeam(SubscriptionPlan plan)
        => plan >= SubscriptionPlan.Growth;

    public bool CanAccessAnalytics(SubscriptionPlan plan)
        => plan >= SubscriptionPlan.Growth;

    public bool CanAccessVeriFactu(ComplianceMode mode)
        => mode == ComplianceMode.VeriFactu;

    public bool CanGenerateQrCode(ComplianceMode mode)
        => mode == ComplianceMode.VeriFactu;
}
