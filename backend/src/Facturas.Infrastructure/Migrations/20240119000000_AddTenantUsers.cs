using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

/// <summary>
/// Migration: introduces the multi-user architecture.
///
/// Architecture change:
///   Previously, authentication data (password, refresh token, etc.) lived directly on
///   the Issuer entity, enforcing a strict 1-to-1 mapping between "company" and "user account".
///
///   This migration separates those concerns:
///     - Issuer   = fiscal identity (NIF, razón social, address, VeriFactu cert …)
///     - TenantUser = individual person who authenticates (email, password, sessions, role …)
///
///   A single Issuer can now have multiple TenantUsers (Owner, Manager, Accountant, Viewer).
///
/// Data safety:
///   Step 1 creates tenant_users and migrates all auth data from issuers.
///   Step 2 migrates issuer_oauth_providers.issuer_id → tenant_user_id.
///   Step 3 drops the auth columns from issuers only after the data is safely moved.
///   No data is lost. The Down() migration reverses every step.
/// </summary>
[DbContext(typeof(FacturasDbContext))]
[Migration("20240119000000_AddTenantUsers")]
public partial class AddTenantUsers : Migration
{
    protected override void Up(MigrationBuilder m)
    {
        // ── Step 1: create tenant_users table ────────────────────────────────
        m.Sql("""
            CREATE TABLE tenant_users (
                id                                  uuid            NOT NULL,
                issuer_id                           uuid            NOT NULL,
                email                               varchar(320)    NOT NULL,
                password_hash                       varchar(200),
                refresh_token_hash                  varchar(64),
                refresh_token_expires_at            timestamptz,
                password_reset_token_hash           varchar(64),
                password_reset_token_expires_at     timestamptz,
                email_confirmed                     boolean         NOT NULL DEFAULT false,
                email_verification_token_hash       varchar(64),
                email_verification_token_expires_at timestamptz,
                invite_token_hash                   varchar(64),
                invite_token_expires_at             timestamptz,
                role                                integer         NOT NULL DEFAULT 0,
                is_platform_admin                   boolean         NOT NULL DEFAULT false,
                is_active                           boolean         NOT NULL DEFAULT true,
                created_at                          timestamptz     NOT NULL,
                CONSTRAINT pk_tenant_users PRIMARY KEY (id),
                CONSTRAINT fk_tenant_users_issuer
                    FOREIGN KEY (issuer_id) REFERENCES issuers(id) ON DELETE CASCADE
            );
            """);

        // ── Step 2: data migration — create one Owner TenantUser per Issuer ──
        // Copies all auth fields; is_platform_admin mirrors is_super_admin.
        m.Sql("""
            INSERT INTO tenant_users (
                id,
                issuer_id,
                email,
                password_hash,
                refresh_token_hash,
                refresh_token_expires_at,
                password_reset_token_hash,
                password_reset_token_expires_at,
                email_confirmed,
                email_verification_token_hash,
                email_verification_token_expires_at,
                role,
                is_platform_admin,
                is_active,
                created_at
            )
            SELECT
                gen_random_uuid()               AS id,
                id                              AS issuer_id,
                email,
                password_hash,
                refresh_token_hash,
                refresh_token_expires_at,
                password_reset_token_hash,
                password_reset_token_expires_at,
                email_confirmed,
                email_verification_token_hash,
                email_verification_token_expires_at,
                0                               AS role,           -- Owner
                is_super_admin                  AS is_platform_admin,
                is_active,
                created_at
            FROM issuers;
            """);

        // ── Step 3: indexes on tenant_users ───────────────────────────────────
        m.Sql("""
            CREATE UNIQUE INDEX ix_tenant_users_email
                ON tenant_users(email);

            CREATE INDEX ix_tenant_users_issuer_id
                ON tenant_users(issuer_id);

            CREATE INDEX ix_tenant_users_refresh_token_hash
                ON tenant_users(refresh_token_hash)
                WHERE refresh_token_hash IS NOT NULL;

            CREATE INDEX ix_tenant_users_password_reset_token_hash
                ON tenant_users(password_reset_token_hash)
                WHERE password_reset_token_hash IS NOT NULL;

            CREATE INDEX ix_tenant_users_email_verification_token_hash
                ON tenant_users(email_verification_token_hash)
                WHERE email_verification_token_hash IS NOT NULL;

            CREATE INDEX ix_tenant_users_invite_token_hash
                ON tenant_users(invite_token_hash)
                WHERE invite_token_hash IS NOT NULL;
            """);

        // ── Step 4: migrate issuer_oauth_providers.issuer_id → tenant_user_id ─
        m.Sql("""
            ALTER TABLE issuer_oauth_providers
                ADD COLUMN tenant_user_id uuid;

            UPDATE issuer_oauth_providers iop
            SET    tenant_user_id = tu.id
            FROM   tenant_users tu
            WHERE  tu.issuer_id = iop.issuer_id;

            ALTER TABLE issuer_oauth_providers
                ALTER COLUMN tenant_user_id SET NOT NULL;

            ALTER TABLE issuer_oauth_providers
                ADD CONSTRAINT fk_oauth_providers_tenant_user
                FOREIGN KEY (tenant_user_id) REFERENCES tenant_users(id) ON DELETE CASCADE;

            ALTER TABLE issuer_oauth_providers
                DROP CONSTRAINT fk_issuer_oauth_providers_issuers_issuer_id;

            ALTER TABLE issuer_oauth_providers
                DROP COLUMN issuer_id;
            """);

        // ── Step 5: drop auth columns from issuers ────────────────────────────
        // All data has been safely migrated to tenant_users.
        m.Sql("""
            DROP INDEX IF EXISTS public.ix_issuers_email_verification_token_hash;

            ALTER TABLE issuers
                DROP COLUMN IF EXISTS password_hash,
                DROP COLUMN IF EXISTS refresh_token_hash,
                DROP COLUMN IF EXISTS refresh_token_expires_at,
                DROP COLUMN IF EXISTS password_reset_token_hash,
                DROP COLUMN IF EXISTS password_reset_token_expires_at,
                DROP COLUMN IF EXISTS email_confirmed,
                DROP COLUMN IF EXISTS email_verification_token_hash,
                DROP COLUMN IF EXISTS email_verification_token_expires_at;
            """);

        // ── Step 6: add non-auth email index on issuers ───────────────────────
        m.Sql("""
            CREATE INDEX IF NOT EXISTS ix_issuers_email ON issuers(email);
            """);

        // ── Postgres comments ─────────────────────────────────────────────────
        m.Sql("""
            COMMENT ON TABLE tenant_users IS
                'Individual users who authenticate and operate within a tenant (Issuer). '
                'One Issuer can have many TenantUsers with different roles.';

            COMMENT ON COLUMN tenant_users.role IS
                '0=Owner, 1=Manager, 2=Accountant, 3=Viewer';

            COMMENT ON COLUMN tenant_users.is_platform_admin IS
                'True only for the seeded platform-level SuperAdmin user. '
                'Grants cross-tenant access. Never set via public API.';
            """);
    }

    protected override void Down(MigrationBuilder m)
    {
        // Restore auth columns to issuers (nullable for safety during reversal)
        m.Sql("""
            ALTER TABLE issuers
                ADD COLUMN IF NOT EXISTS password_hash                       varchar(200),
                ADD COLUMN IF NOT EXISTS refresh_token_hash                  varchar(64),
                ADD COLUMN IF NOT EXISTS refresh_token_expires_at            timestamptz,
                ADD COLUMN IF NOT EXISTS password_reset_token_hash           varchar(64),
                ADD COLUMN IF NOT EXISTS password_reset_token_expires_at     timestamptz,
                ADD COLUMN IF NOT EXISTS email_confirmed                     boolean NOT NULL DEFAULT false,
                ADD COLUMN IF NOT EXISTS email_verification_token_hash       varchar(64),
                ADD COLUMN IF NOT EXISTS email_verification_token_expires_at timestamptz;
            """);

        // Copy auth data back from Owner TenantUsers
        m.Sql("""
            UPDATE issuers i
            SET
                password_hash                       = tu.password_hash,
                refresh_token_hash                  = tu.refresh_token_hash,
                refresh_token_expires_at            = tu.refresh_token_expires_at,
                password_reset_token_hash           = tu.password_reset_token_hash,
                password_reset_token_expires_at     = tu.password_reset_token_expires_at,
                email_confirmed                     = tu.email_confirmed,
                email_verification_token_hash       = tu.email_verification_token_hash,
                email_verification_token_expires_at = tu.email_verification_token_expires_at
            FROM tenant_users tu
            WHERE tu.issuer_id = i.id
              AND tu.role = 0;  -- Owner
            """);

        // Restore indexes on issuers
        m.Sql("""
            CREATE INDEX IF NOT EXISTS ix_issuers_email_verification_token_hash
                ON issuers(email_verification_token_hash);
            """);

        // Restore issuer_oauth_providers.issuer_id
        m.Sql("""
            ALTER TABLE issuer_oauth_providers
                ADD COLUMN issuer_id uuid;

            UPDATE issuer_oauth_providers iop
            SET    issuer_id = tu.issuer_id
            FROM   tenant_users tu
            WHERE  tu.id = iop.tenant_user_id;

            ALTER TABLE issuer_oauth_providers
                ALTER COLUMN issuer_id SET NOT NULL;

            ALTER TABLE issuer_oauth_providers
                ADD CONSTRAINT fk_issuer_oauth_providers_issuers_issuer_id
                FOREIGN KEY (issuer_id) REFERENCES issuers(id) ON DELETE CASCADE;

            ALTER TABLE issuer_oauth_providers
                DROP CONSTRAINT fk_oauth_providers_tenant_user;

            ALTER TABLE issuer_oauth_providers
                DROP COLUMN tenant_user_id;
            """);

        // Remove non-auth email index added by Up
        m.Sql("DROP INDEX IF EXISTS public.ix_issuers_email;");

        // Drop tenant_users (indexes cascade automatically)
        m.Sql("DROP TABLE IF EXISTS tenant_users;");
    }
}
