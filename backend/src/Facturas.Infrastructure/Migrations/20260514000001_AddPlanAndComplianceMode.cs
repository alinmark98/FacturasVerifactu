using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

/// <inheritdoc />
public partial class AddPlanAndComplianceMode : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // subscription_plan: 0=Free, 1=Starter, 2=Growth, 3=Compliance
        // Default 2 (Growth) preserves behaviour for all existing tenants.
        migrationBuilder.Sql(@"
            ALTER TABLE public.issuers
                ADD COLUMN IF NOT EXISTS subscription_plan integer NOT NULL DEFAULT 2;
        ");

        // compliance_mode: 0=None, 1=LocalChain, 2=VeriFactu
        // Default 2 (VeriFactu) mirrors the previous verifactu_mandatory=true default,
        // ensuring all existing issuers continue to submit to AEAT.
        migrationBuilder.Sql(@"
            ALTER TABLE public.issuers
                ADD COLUMN IF NOT EXISTS compliance_mode integer NOT NULL DEFAULT 2;
        ");

        // Back-fill compliance_mode from the legacy verifactu_mandatory flag so
        // issuers that had it explicitly set to false get ComplianceMode=None (0).
        // Issuers with verifactu_mandatory=true keep the default (2 = VeriFactu).
        migrationBuilder.Sql(@"
            UPDATE public.issuers
            SET compliance_mode = 0
            WHERE verifactu_mandatory = false;
        ");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
            ALTER TABLE public.issuers
                DROP COLUMN IF EXISTS compliance_mode,
                DROP COLUMN IF EXISTS subscription_plan;
        ");
    }
}
