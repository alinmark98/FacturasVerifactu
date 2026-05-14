using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class LogoTableSplitting : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // ── Drop old lowercase FKs (IF EXISTS to be safe) ─────────────────
            migrationBuilder.Sql("ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS fk_customers_issuers_issuer_id;");
            migrationBuilder.Sql("ALTER TABLE public.invoice_lines DROP CONSTRAINT IF EXISTS fk_invoice_lines_invoices_invoice_id;");
            migrationBuilder.Sql("ALTER TABLE public.invoice_records DROP CONSTRAINT IF EXISTS fk_invoice_records_invoices_invoice_id;");
            migrationBuilder.Sql("ALTER TABLE public.invoice_records DROP CONSTRAINT IF EXISTS fk_invoice_records_issuers_issuer_id;");
            migrationBuilder.Sql("ALTER TABLE public.invoice_series DROP CONSTRAINT IF EXISTS fk_invoice_series_issuers_issuer_id;");
            migrationBuilder.Sql("ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS fk_invoices_customers_customer_id;");
            migrationBuilder.Sql("ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS fk_invoices_invoices_rectified_invoice_id;");
            migrationBuilder.Sql("ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS fk_invoices_issuers_issuer_id;");

            // ── Rename PKs from snake_case to PascalCase (conditional) ────────
            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_tenant_users' AND conrelid = 'public.tenant_users'::regclass) THEN
    ALTER TABLE public.issuer_oauth_providers DROP CONSTRAINT IF EXISTS fk_oauth_providers_tenant_user;
    ALTER TABLE public.tenant_users RENAME CONSTRAINT pk_tenant_users TO ""PK_tenant_users"";
    ALTER TABLE public.issuer_oauth_providers ADD CONSTRAINT fk_oauth_providers_tenant_user
      FOREIGN KEY (tenant_user_id) REFERENCES public.tenant_users(id) ON DELETE CASCADE;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_quotes' AND conrelid = 'public.quotes'::regclass) THEN
    ALTER TABLE public.quotes RENAME CONSTRAINT pk_quotes TO ""PK_quotes"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_quote_lines' AND conrelid = 'public.quote_lines'::regclass) THEN
    ALTER TABLE public.quote_lines RENAME CONSTRAINT pk_quote_lines TO ""PK_quote_lines"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_products' AND conrelid = 'public.products'::regclass) THEN
    ALTER TABLE public.products RENAME CONSTRAINT pk_products TO ""PK_products"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_issuers' AND conrelid = 'public.issuers'::regclass) THEN
    ALTER TABLE public.issuers RENAME CONSTRAINT pk_issuers TO ""PK_issuers"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_issuer_oauth_providers' AND conrelid = 'public.issuer_oauth_providers'::regclass) THEN
    ALTER TABLE public.issuer_oauth_providers RENAME CONSTRAINT pk_issuer_oauth_providers TO ""PK_issuer_oauth_providers"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_invoices' AND conrelid = 'public.invoices'::regclass) THEN
    ALTER TABLE public.invoices RENAME CONSTRAINT pk_invoices TO ""PK_invoices"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_invoice_series' AND conrelid = 'public.invoice_series'::regclass) THEN
    ALTER TABLE public.invoice_series RENAME CONSTRAINT pk_invoice_series TO ""PK_invoice_series"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_invoice_records' AND conrelid = 'public.invoice_records'::regclass) THEN
    ALTER TABLE public.invoice_records RENAME CONSTRAINT pk_invoice_records TO ""PK_invoice_records"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_invoice_lines' AND conrelid = 'public.invoice_lines'::regclass) THEN
    ALTER TABLE public.invoice_lines RENAME CONSTRAINT pk_invoice_lines TO ""PK_invoice_lines"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_customers' AND conrelid = 'public.customers'::regclass) THEN
    ALTER TABLE public.customers RENAME CONSTRAINT pk_customers TO ""PK_customers"";
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pk_audit_logs' AND conrelid = 'public.audit_logs'::regclass) THEN
    ALTER TABLE public.audit_logs RENAME CONSTRAINT pk_audit_logs TO ""PK_audit_logs"";
  END IF;
END $$;");

            // ── Add MFA columns to tenant_users ───────────────────────────────
            migrationBuilder.Sql(@"
ALTER TABLE public.tenant_users ADD COLUMN IF NOT EXISTS mfa_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.tenant_users ADD COLUMN IF NOT EXISTS mfa_totp_secret character varying(64);");

            // ── Remove default from quotes.status ─────────────────────────────
            migrationBuilder.Sql("ALTER TABLE public.quotes ALTER COLUMN status DROP DEFAULT;");

            // ── Drop old snake_case index on invoice_records ──────────────────
            migrationBuilder.Sql("DROP INDEX IF EXISTS public.ix_invoice_records_issuer_id;");

            // ── Create new PascalCase indexes (IF NOT EXISTS) ─────────────────
            migrationBuilder.Sql(@"CREATE INDEX IF NOT EXISTS ""IX_quotes_customer_id"" ON public.quotes(customer_id);");
            migrationBuilder.Sql(@"CREATE INDEX IF NOT EXISTS ""IX_issuer_oauth_providers_tenant_user_id"" ON public.issuer_oauth_providers(tenant_user_id);");
            migrationBuilder.Sql(@"CREATE INDEX IF NOT EXISTS ""IX_invoices_customer_id"" ON public.invoices(customer_id);");
            migrationBuilder.Sql(@"CREATE INDEX IF NOT EXISTS ""IX_invoices_rectified_invoice_id"" ON public.invoices(rectified_invoice_id);");

            // ── Add new PascalCase FKs (IF NOT EXISTS) ────────────────────────
            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_customers_issuers_issuer_id') THEN
    ALTER TABLE public.customers ADD CONSTRAINT ""FK_customers_issuers_issuer_id""
      FOREIGN KEY (issuer_id) REFERENCES public.issuers(id) ON DELETE RESTRICT;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_invoice_lines_invoices_invoice_id') THEN
    ALTER TABLE public.invoice_lines ADD CONSTRAINT ""FK_invoice_lines_invoices_invoice_id""
      FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_invoice_records_invoices_invoice_id') THEN
    ALTER TABLE public.invoice_records ADD CONSTRAINT ""FK_invoice_records_invoices_invoice_id""
      FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE RESTRICT;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_invoices_customers_customer_id') THEN
    ALTER TABLE public.invoices ADD CONSTRAINT ""FK_invoices_customers_customer_id""
      FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE RESTRICT;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_invoices_invoices_rectified_invoice_id') THEN
    ALTER TABLE public.invoices ADD CONSTRAINT ""FK_invoices_invoices_rectified_invoice_id""
      FOREIGN KEY (rectified_invoice_id) REFERENCES public.invoices(id) ON DELETE RESTRICT;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_invoices_issuers_issuer_id') THEN
    ALTER TABLE public.invoices ADD CONSTRAINT ""FK_invoices_issuers_issuer_id""
      FOREIGN KEY (issuer_id) REFERENCES public.issuers(id) ON DELETE RESTRICT;
  END IF;
END $$;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // ── Drop PascalCase FKs ───────────────────────────────────────────
            migrationBuilder.Sql(@"ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS ""FK_customers_issuers_issuer_id"";");
            migrationBuilder.Sql(@"ALTER TABLE public.invoice_lines DROP CONSTRAINT IF EXISTS ""FK_invoice_lines_invoices_invoice_id"";");
            migrationBuilder.Sql(@"ALTER TABLE public.invoice_records DROP CONSTRAINT IF EXISTS ""FK_invoice_records_invoices_invoice_id"";");
            migrationBuilder.Sql(@"ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS ""FK_invoices_customers_customer_id"";");
            migrationBuilder.Sql(@"ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS ""FK_invoices_invoices_rectified_invoice_id"";");
            migrationBuilder.Sql(@"ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS ""FK_invoices_issuers_issuer_id"";");

            // ── Drop PascalCase indexes ───────────────────────────────────────
            migrationBuilder.Sql(@"DROP INDEX IF EXISTS public.""IX_quotes_customer_id"";");
            migrationBuilder.Sql(@"DROP INDEX IF EXISTS public.""IX_issuer_oauth_providers_tenant_user_id"";");
            migrationBuilder.Sql(@"DROP INDEX IF EXISTS public.""IX_invoices_customer_id"";");
            migrationBuilder.Sql(@"DROP INDEX IF EXISTS public.""IX_invoices_rectified_invoice_id"";");

            // ── Rename PKs back to snake_case (conditional) ───────────────────
            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_tenant_users' AND conrelid = 'public.tenant_users'::regclass) THEN
    ALTER TABLE public.issuer_oauth_providers DROP CONSTRAINT IF EXISTS fk_oauth_providers_tenant_user;
    ALTER TABLE public.tenant_users RENAME CONSTRAINT ""PK_tenant_users"" TO pk_tenant_users;
    ALTER TABLE public.issuer_oauth_providers ADD CONSTRAINT fk_oauth_providers_tenant_user
      FOREIGN KEY (tenant_user_id) REFERENCES public.tenant_users(id) ON DELETE CASCADE;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_quotes' AND conrelid = 'public.quotes'::regclass) THEN
    ALTER TABLE public.quotes RENAME CONSTRAINT ""PK_quotes"" TO pk_quotes;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_quote_lines' AND conrelid = 'public.quote_lines'::regclass) THEN
    ALTER TABLE public.quote_lines RENAME CONSTRAINT ""PK_quote_lines"" TO pk_quote_lines;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_products' AND conrelid = 'public.products'::regclass) THEN
    ALTER TABLE public.products RENAME CONSTRAINT ""PK_products"" TO pk_products;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_issuers' AND conrelid = 'public.issuers'::regclass) THEN
    ALTER TABLE public.issuers RENAME CONSTRAINT ""PK_issuers"" TO pk_issuers;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_issuer_oauth_providers' AND conrelid = 'public.issuer_oauth_providers'::regclass) THEN
    ALTER TABLE public.issuer_oauth_providers RENAME CONSTRAINT ""PK_issuer_oauth_providers"" TO pk_issuer_oauth_providers;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_invoices' AND conrelid = 'public.invoices'::regclass) THEN
    ALTER TABLE public.invoices RENAME CONSTRAINT ""PK_invoices"" TO pk_invoices;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_invoice_series' AND conrelid = 'public.invoice_series'::regclass) THEN
    ALTER TABLE public.invoice_series RENAME CONSTRAINT ""PK_invoice_series"" TO pk_invoice_series;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_invoice_records' AND conrelid = 'public.invoice_records'::regclass) THEN
    ALTER TABLE public.invoice_records RENAME CONSTRAINT ""PK_invoice_records"" TO pk_invoice_records;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_invoice_lines' AND conrelid = 'public.invoice_lines'::regclass) THEN
    ALTER TABLE public.invoice_lines RENAME CONSTRAINT ""PK_invoice_lines"" TO pk_invoice_lines;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_customers' AND conrelid = 'public.customers'::regclass) THEN
    ALTER TABLE public.customers RENAME CONSTRAINT ""PK_customers"" TO pk_customers;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PK_audit_logs' AND conrelid = 'public.audit_logs'::regclass) THEN
    ALTER TABLE public.audit_logs RENAME CONSTRAINT ""PK_audit_logs"" TO pk_audit_logs;
  END IF;
END $$;");

            // ── Drop MFA columns ──────────────────────────────────────────────
            migrationBuilder.Sql("ALTER TABLE public.tenant_users DROP COLUMN IF EXISTS mfa_enabled;");
            migrationBuilder.Sql("ALTER TABLE public.tenant_users DROP COLUMN IF EXISTS mfa_totp_secret;");

            // ── Restore default on quotes.status ──────────────────────────────
            migrationBuilder.Sql("ALTER TABLE public.quotes ALTER COLUMN status SET DEFAULT 'Draft';");

            // ── Restore snake_case index on invoice_records ───────────────────
            migrationBuilder.Sql("CREATE INDEX IF NOT EXISTS ix_invoice_records_issuer_id ON public.invoice_records(issuer_id);");

            // ── Restore old lowercase FKs ─────────────────────────────────────
            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_customers_issuers_issuer_id') THEN
    ALTER TABLE public.customers ADD CONSTRAINT fk_customers_issuers_issuer_id
      FOREIGN KEY (issuer_id) REFERENCES public.issuers(id) ON DELETE RESTRICT;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_invoice_lines_invoices_invoice_id') THEN
    ALTER TABLE public.invoice_lines ADD CONSTRAINT fk_invoice_lines_invoices_invoice_id
      FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE CASCADE;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_invoice_records_invoices_invoice_id') THEN
    ALTER TABLE public.invoice_records ADD CONSTRAINT fk_invoice_records_invoices_invoice_id
      FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE RESTRICT;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_invoice_records_issuers_issuer_id') THEN
    ALTER TABLE public.invoice_records ADD CONSTRAINT fk_invoice_records_issuers_issuer_id
      FOREIGN KEY (issuer_id) REFERENCES public.issuers(id) ON DELETE RESTRICT;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_invoice_series_issuers_issuer_id') THEN
    ALTER TABLE public.invoice_series ADD CONSTRAINT fk_invoice_series_issuers_issuer_id
      FOREIGN KEY (issuer_id) REFERENCES public.issuers(id) ON DELETE CASCADE;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_invoices_customers_customer_id') THEN
    ALTER TABLE public.invoices ADD CONSTRAINT fk_invoices_customers_customer_id
      FOREIGN KEY (customer_id) REFERENCES public.customers(id) ON DELETE RESTRICT;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_invoices_invoices_rectified_invoice_id') THEN
    ALTER TABLE public.invoices ADD CONSTRAINT fk_invoices_invoices_rectified_invoice_id
      FOREIGN KEY (rectified_invoice_id) REFERENCES public.invoices(id) ON DELETE RESTRICT;
  END IF;
END $$;");

            migrationBuilder.Sql(@"
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_invoices_issuers_issuer_id') THEN
    ALTER TABLE public.invoices ADD CONSTRAINT fk_invoices_issuers_issuer_id
      FOREIGN KEY (issuer_id) REFERENCES public.issuers(id) ON DELETE RESTRICT;
  END IF;
END $$;");
        }
    }
}
