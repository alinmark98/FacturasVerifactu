using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

/// <summary>
/// Migration: adds verifactu_mandatory column to issuers.
///
/// Context: Orden HAC/1177/2024 establishes a phased rollout of VeriFactu obligation.
/// This column allows configuring per issuer whether their records should be submitted
/// to AEAT automatically (mandatory) or only maintained locally (optional/not-yet-obligated).
///
/// Default: true — all existing issuers are assumed to be in mandatory mode.
/// Admin panel allows changing this per issuer.
/// </summary>
[DbContext(typeof(FacturasDbContext))]
[Migration("20240117000000_AddVeriFactuMandatoryToIssuers")]
public partial class AddVeriFactuMandatoryToIssuers : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name:         "verifactu_mandatory",
            table:        "issuers",
            type:         "boolean",
            nullable:     false,
            defaultValue: true);

        migrationBuilder.Sql("""
            COMMENT ON COLUMN issuers.verifactu_mandatory IS
                'Whether this issuer is subject to mandatory AEAT submission (Orden HAC/1177/2024). '
                'True = auto-submit records; false = maintain local chain only (VERI*FACTU=N).';
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "verifactu_mandatory", table: "issuers");
    }
}
