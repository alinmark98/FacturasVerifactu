using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240120000000_AddMfaToTenantUsers")]
public partial class AddMfaToTenantUsers : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        m.Sql("""
            ALTER TABLE tenant_users
                ADD COLUMN IF NOT EXISTS mfa_totp_secret varchar(64),
                ADD COLUMN IF NOT EXISTS mfa_enabled     boolean NOT NULL DEFAULT false;

            COMMENT ON COLUMN tenant_users.mfa_totp_secret IS
                'Base32-encoded TOTP secret (RFC 6238). NULL until MFA setup is initiated.';

            COMMENT ON COLUMN tenant_users.mfa_enabled IS
                'True once the user has verified a TOTP code and activated MFA.';
            """);
    }

    protected override void Down(MigrationBuilder m)
    {
        m.Sql("""
            ALTER TABLE tenant_users
                DROP COLUMN IF EXISTS mfa_totp_secret,
                DROP COLUMN IF EXISTS mfa_enabled;
            """);
    }
}
