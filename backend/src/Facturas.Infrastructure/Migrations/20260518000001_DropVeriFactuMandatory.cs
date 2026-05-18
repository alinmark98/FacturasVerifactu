using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

/// <summary>
/// CL-002 FIX: Removes the orphaned verifactu_mandatory column from issuers.
///
/// BACKGROUND:
///   verifactu_mandatory was the original flag controlling whether an issuer submitted
///   records to the AEAT. It was superseded by the compliance_mode enum column added in
///   migration 20260514000001_AddPlanAndComplianceMode, which was back-filled from it.
///
///   However, the column was never dropped, and EF Core stopped mapping it (VeriFactuMandatory
///   became a computed C# property). This meant SetComplianceMode() updated compliance_mode
///   but left verifactu_mandatory stale — causing the worker's SQL JOIN filter to use
///   incorrect data over time.
///
///   This migration:
///     1. Drops the stale column.
///     2. No data loss: compliance_mode carries all information.
///     3. The worker SQL was updated in the same PR to filter on compliance_mode = 2.
/// </summary>
public partial class DropVeriFactuMandatory : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(@"
            ALTER TABLE public.issuers
                DROP COLUMN IF EXISTS verifactu_mandatory;
        ");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Restore the column and back-fill from compliance_mode for rollback safety.
        migrationBuilder.Sql(@"
            ALTER TABLE public.issuers
                ADD COLUMN IF NOT EXISTS verifactu_mandatory boolean NOT NULL DEFAULT true;

            UPDATE public.issuers
            SET verifactu_mandatory = (compliance_mode = 2);
        ");
    }
}
