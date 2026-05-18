using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

/// <summary>
/// Adds plan_changed_at to issuers for billing history tracking.
///
/// BACKGROUND:
///   Subscription plan changes were audited via AuditLog (ISSUER_PLAN_CHANGED) but the
///   Issuer aggregate itself had no record of when the current plan was last set.
///   This column enables: time-on-plan queries, churn analysis, trial-period enforcement,
///   and future billing cycle alignment without requiring AuditLog table scans.
///
///   Nullable: existing tenants pre-date plan tracking, so NULL means "before tracking began".
///   New plan changes via SetPlan() populate this field automatically.
/// </summary>
public partial class AddPlanChangedAt : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
            ALTER TABLE public.issuers
                ADD COLUMN IF NOT EXISTS plan_changed_at timestamp with time zone NULL;
        ");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
            ALTER TABLE public.issuers
                DROP COLUMN IF EXISTS plan_changed_at;
        ");
    }
}
