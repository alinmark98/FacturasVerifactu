using System;
using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations
{
    /// <inheritdoc />
    [DbContext(typeof(FacturasDbContext))]
    [Migration("20240101000000_InitialCreate")]
    public partial class InitialCreate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // ── issuers ───────────────────────────────────────────────────────
            migrationBuilder.CreateTable(
                name: "issuers",
                schema: "public",
                columns: table => new
                {
                    id                     = table.Column<Guid>(type: "uuid", nullable: false),
                    tax_id                 = table.Column<string>(maxLength: 20, nullable: false),
                    name                   = table.Column<string>(maxLength: 250, nullable: false),
                    trade_name             = table.Column<string>(maxLength: 250, nullable: true),
                    address                = table.Column<string>(maxLength: 500, nullable: false),
                    postal_code            = table.Column<string>(maxLength: 10, nullable: false),
                    city                   = table.Column<string>(maxLength: 100, nullable: false),
                    province_code          = table.Column<string>(maxLength: 10, nullable: false),
                    country_code           = table.Column<string>(maxLength: 3, nullable: false, defaultValue: "ESP"),
                    email                  = table.Column<string>(maxLength: 320, nullable: false),
                    phone                  = table.Column<string>(maxLength: 30, nullable: true),
                    certificate_thumbprint = table.Column<string>(maxLength: 200, nullable: true),
                    is_active              = table.Column<bool>(nullable: false, defaultValue: true),
                    created_at             = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false)
                },
                constraints: table => table.PrimaryKey("pk_issuers", x => x.id));

            migrationBuilder.CreateIndex(
                name: "ix_issuers_tax_id",
                schema: "public",
                table: "issuers",
                column: "tax_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_issuers_is_active",
                schema: "public",
                table: "issuers",
                column: "is_active");

            // ── customers ─────────────────────────────────────────────────────
            migrationBuilder.CreateTable(
                name: "customers",
                schema: "public",
                columns: table => new
                {
                    id            = table.Column<Guid>(type: "uuid", nullable: false),
                    issuer_id     = table.Column<Guid>(type: "uuid", nullable: false),
                    tax_id        = table.Column<string>(maxLength: 30, nullable: false),
                    name          = table.Column<string>(maxLength: 250, nullable: false),
                    trade_name    = table.Column<string>(maxLength: 250, nullable: true),
                    address       = table.Column<string>(maxLength: 500, nullable: false),
                    postal_code   = table.Column<string>(maxLength: 10, nullable: false),
                    city          = table.Column<string>(maxLength: 100, nullable: false),
                    province_code = table.Column<string>(maxLength: 10, nullable: false),
                    country_code  = table.Column<string>(maxLength: 3, nullable: false, defaultValue: "ESP"),
                    email         = table.Column<string>(maxLength: 320, nullable: true),
                    phone         = table.Column<string>(maxLength: 30, nullable: true),
                    is_active     = table.Column<bool>(nullable: false, defaultValue: true),
                    created_at    = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_customers", x => x.id);
                    table.ForeignKey(
                        name: "fk_customers_issuers_issuer_id",
                        column: x => x.issuer_id,
                        principalSchema: "public",
                        principalTable: "issuers",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_customers_issuer_taxid",
                schema: "public",
                table: "customers",
                columns: new[] { "issuer_id", "tax_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_customers_issuer_id",
                schema: "public",
                table: "customers",
                column: "issuer_id");

            // ── invoices ──────────────────────────────────────────────────────
            migrationBuilder.CreateTable(
                name: "invoices",
                schema: "public",
                columns: table => new
                {
                    id                   = table.Column<Guid>(type: "uuid", nullable: false),
                    issuer_id            = table.Column<Guid>(type: "uuid", nullable: false),
                    customer_id          = table.Column<Guid>(type: "uuid", nullable: false),
                    series_code          = table.Column<string>(maxLength: 20, nullable: false),
                    invoice_number       = table.Column<string>(maxLength: 60, nullable: false),
                    invoice_type         = table.Column<string>(maxLength: 4, nullable: false),
                    status               = table.Column<string>(maxLength: 20, nullable: false),
                    issue_date           = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false),
                    operation_date       = table.Column<DateTimeOffset>(type: "timestamptz", nullable: true),
                    currency_code        = table.Column<string>(maxLength: 3, nullable: false, defaultValue: "EUR"),
                    exchange_rate        = table.Column<decimal>(type: "numeric(18,6)", nullable: false, defaultValue: 1m),
                    total_taxable_base   = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                    total_tax_amount     = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                    total_amount         = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                    notes                = table.Column<string>(maxLength: 1000, nullable: true),
                    rectified_invoice_id = table.Column<Guid>(type: "uuid", nullable: true),
                    rectification_reason = table.Column<string>(maxLength: 500, nullable: true),
                    created_at           = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_invoices", x => x.id);
                    table.ForeignKey(
                        name: "fk_invoices_issuers_issuer_id",
                        column: x => x.issuer_id,
                        principalSchema: "public",
                        principalTable: "issuers",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_invoices_customers_customer_id",
                        column: x => x.customer_id,
                        principalSchema: "public",
                        principalTable: "customers",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_invoices_invoices_rectified_invoice_id",
                        column: x => x.rectified_invoice_id,
                        principalSchema: "public",
                        principalTable: "invoices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_invoices_issuer_number",
                schema: "public",
                table: "invoices",
                columns: new[] { "issuer_id", "invoice_number" },
                unique: true);

            migrationBuilder.CreateIndex(name: "ix_invoices_issuer_id",   schema: "public", table: "invoices", column: "issuer_id");
            migrationBuilder.CreateIndex(name: "ix_invoices_issue_date",  schema: "public", table: "invoices", column: "issue_date");
            migrationBuilder.CreateIndex(name: "ix_invoices_status",      schema: "public", table: "invoices", column: "status");
            migrationBuilder.CreateIndex(name: "ix_invoices_created_at",  schema: "public", table: "invoices", column: "created_at");

            // ── invoice_lines ─────────────────────────────────────────────────
            migrationBuilder.CreateTable(
                name: "invoice_lines",
                schema: "public",
                columns: table => new
                {
                    id                     = table.Column<Guid>(type: "uuid", nullable: false),
                    invoice_id             = table.Column<Guid>(type: "uuid", nullable: false),
                    line_number            = table.Column<int>(nullable: false),
                    description            = table.Column<string>(maxLength: 500, nullable: false),
                    quantity               = table.Column<decimal>(type: "numeric(18,4)", nullable: false),
                    unit_price_without_tax = table.Column<decimal>(type: "numeric(18,4)", nullable: false),
                    discount_rate          = table.Column<decimal>(type: "numeric(7,4)", nullable: false, defaultValue: 0m),
                    discount_amount        = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                    gross_amount           = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                    taxable_base           = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                    tax_type               = table.Column<string>(maxLength: 10, nullable: false),
                    tax_rate               = table.Column<decimal>(type: "numeric(7,4)", nullable: false),
                    tax_amount             = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                    total_amount           = table.Column<decimal>(type: "numeric(18,2)", nullable: false),
                    created_at             = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_invoice_lines", x => x.id);
                    table.ForeignKey(
                        name: "fk_invoice_lines_invoices_invoice_id",
                        column: x => x.invoice_id,
                        principalSchema: "public",
                        principalTable: "invoices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(name: "ix_invoice_lines_invoice_id",           schema: "public", table: "invoice_lines", column: "invoice_id");
            migrationBuilder.CreateIndex(name: "ix_invoice_lines_invoice_line_number",  schema: "public", table: "invoice_lines", columns: new[] { "invoice_id", "line_number" }, unique: true);

            // ── invoice_records (immutable ledger) ────────────────────────────
            migrationBuilder.CreateTable(
                name: "invoice_records",
                schema: "public",
                columns: table => new
                {
                    id                  = table.Column<Guid>(type: "uuid", nullable: false),
                    invoice_id          = table.Column<Guid>(type: "uuid", nullable: false),
                    record_type         = table.Column<string>(maxLength: 20, nullable: false),
                    sequence_number     = table.Column<long>(nullable: false),
                    content_hash        = table.Column<string>(maxLength: 64, nullable: false),
                    previous_hash       = table.Column<string>(maxLength: 64, nullable: false),
                    content_json        = table.Column<string>(type: "jsonb", nullable: false),
                    submission_state    = table.Column<string>(maxLength: 30, nullable: false),
                    submitted_at        = table.Column<DateTimeOffset>(type: "timestamptz", nullable: true),
                    acknowledged_at     = table.Column<DateTimeOffset>(type: "timestamptz", nullable: true),
                    aeat_response_json  = table.Column<string>(type: "jsonb", nullable: true),
                    aeat_csv            = table.Column<string>(maxLength: 100, nullable: true),
                    created_by_user_id  = table.Column<string>(maxLength: 100, nullable: false),
                    created_at          = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_invoice_records", x => x.id);
                    table.ForeignKey(
                        name: "fk_invoice_records_invoices_invoice_id",
                        column: x => x.invoice_id,
                        principalSchema: "public",
                        principalTable: "invoices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(name: "ix_invoice_records_invoice_id",       schema: "public", table: "invoice_records", column: "invoice_id");
            migrationBuilder.CreateIndex(name: "ix_invoice_records_sequence_number",  schema: "public", table: "invoice_records", column: "sequence_number", unique: true);
            migrationBuilder.CreateIndex(name: "ix_invoice_records_content_hash",     schema: "public", table: "invoice_records", column: "content_hash", unique: true);
            migrationBuilder.CreateIndex(name: "ix_invoice_records_submission_state", schema: "public", table: "invoice_records", column: "submission_state");
            migrationBuilder.CreateIndex(name: "ix_invoice_records_created_at",       schema: "public", table: "invoice_records", column: "created_at");

            // ── audit_logs ────────────────────────────────────────────────────
            migrationBuilder.CreateTable(
                name: "audit_logs",
                schema: "public",
                columns: table => new
                {
                    id           = table.Column<Guid>(type: "uuid", nullable: false),
                    entity_type  = table.Column<string>(maxLength: 100, nullable: false),
                    entity_id    = table.Column<Guid>(type: "uuid", nullable: false),
                    action       = table.Column<string>(maxLength: 100, nullable: false),
                    user_id      = table.Column<string>(maxLength: 100, nullable: false),
                    user_email   = table.Column<string>(maxLength: 320, nullable: false),
                    ip_address   = table.Column<string>(maxLength: 45, nullable: true),
                    user_agent   = table.Column<string>(maxLength: 500, nullable: true),
                    changes_json = table.Column<string>(type: "jsonb", nullable: false, defaultValue: "{}"),
                    created_at   = table.Column<DateTimeOffset>(type: "timestamptz", nullable: false)
                },
                constraints: table => table.PrimaryKey("pk_audit_logs", x => x.id));

            migrationBuilder.CreateIndex(name: "ix_audit_logs_entity",     schema: "public", table: "audit_logs", columns: new[] { "entity_type", "entity_id" });
            migrationBuilder.CreateIndex(name: "ix_audit_logs_user_id",    schema: "public", table: "audit_logs", column: "user_id");
            migrationBuilder.CreateIndex(name: "ix_audit_logs_created_at", schema: "public", table: "audit_logs", column: "created_at");
            migrationBuilder.CreateIndex(name: "ix_audit_logs_action",     schema: "public", table: "audit_logs", column: "action");

            // ─────────────────────────────────────────────────────────────────
            // DATABASE-LEVEL IMMUTABILITY ENFORCEMENT (VeriFactu RD 1007/2023)
            //
            // This trigger is the FINAL guard. Even if application-level checks
            // are bypassed (direct DB access, ORM bug, future developer mistake),
            // the DB will refuse any UPDATE or DELETE on invoice_records.
            // ─────────────────────────────────────────────────────────────────
            migrationBuilder.Sql(@"
                CREATE OR REPLACE FUNCTION public.fn_prevent_invoice_record_modification()
                RETURNS TRIGGER
                LANGUAGE plpgsql
                SECURITY DEFINER
                AS $$
                BEGIN
                    -- Deletions are never allowed
                    IF TG_OP = 'DELETE' THEN
                        RAISE EXCEPTION
                            'VERIFACTU_IMMUTABILITY_VIOLATION: Invoice record (id=%) cannot be deleted '
                            'as required by Real Decreto 1007/2023 (VeriFactu).',
                            OLD.id;
                    END IF;

                    -- On UPDATE: only block changes to fiscal (immutable) columns.
                    -- AEAT tracking columns (submission_state, submitted_at, acknowledged_at,
                    -- aeat_csv, aeat_response_json) ARE allowed to be updated.
                    IF (OLD.content_hash        IS DISTINCT FROM NEW.content_hash        OR
                        OLD.previous_hash       IS DISTINCT FROM NEW.previous_hash       OR
                        OLD.content_json::text  IS DISTINCT FROM NEW.content_json::text  OR
                        OLD.sequence_number     IS DISTINCT FROM NEW.sequence_number     OR
                        OLD.invoice_id          IS DISTINCT FROM NEW.invoice_id          OR
                        OLD.record_type         IS DISTINCT FROM NEW.record_type         OR
                        OLD.created_by_user_id  IS DISTINCT FROM NEW.created_by_user_id  OR
                        OLD.created_at          IS DISTINCT FROM NEW.created_at) THEN
                        RAISE EXCEPTION
                            'VERIFACTU_IMMUTABILITY_VIOLATION: Fiscal fields of invoice record (id=%) '
                            'cannot be modified as required by Real Decreto 1007/2023 (VeriFactu). '
                            'To correct an invoice, issue a rectifying record (R1-R5).',
                            OLD.id;
                    END IF;

                    RETURN NEW;
                END;
                $$;
            ");

            migrationBuilder.Sql(@"
                CREATE TRIGGER tr_invoice_records_immutable
                BEFORE UPDATE OR DELETE ON public.invoice_records
                FOR EACH ROW
                EXECUTE FUNCTION public.fn_prevent_invoice_record_modification();
            ");

            // audit_logs immutability trigger (GDPR accountability)
            migrationBuilder.Sql(@"
                CREATE OR REPLACE FUNCTION public.fn_prevent_audit_log_modification()
                RETURNS TRIGGER
                LANGUAGE plpgsql
                SECURITY DEFINER
                AS $$
                BEGIN
                    RAISE EXCEPTION
                        'GDPR_AUDIT_IMMUTABILITY: Audit log entry (id=%) cannot be % '
                        'as required by GDPR Art. 5(2) accountability principle.',
                        OLD.id,
                        TG_OP;
                    RETURN NULL;
                END;
                $$;
            ");

            migrationBuilder.Sql(@"
                CREATE TRIGGER tr_audit_logs_immutable
                BEFORE UPDATE OR DELETE ON public.audit_logs
                FOR EACH ROW
                EXECUTE FUNCTION public.fn_prevent_audit_log_modification();
            ");

            // Partial index: only pending records (frequently queried)
            migrationBuilder.Sql(@"
                CREATE INDEX ix_invoice_records_pending
                ON public.invoice_records (created_at ASC)
                WHERE submission_state = 'Pending';
            ");

            // GIN index for jsonb content_json queries
            migrationBuilder.Sql(@"
                CREATE INDEX ix_invoice_records_content_gin
                ON public.invoice_records
                USING GIN (content_json);
            ");

            migrationBuilder.Sql(@"
                CREATE INDEX ix_audit_logs_changes_gin
                ON public.audit_logs
                USING GIN (changes_json);
            ");

            // Add comment documenting compliance
            migrationBuilder.Sql(@"
                COMMENT ON TABLE public.invoice_records IS
                    'Immutable VeriFactu ledger. Protected by trigger tr_invoice_records_immutable. '
                    'Governed by Real Decreto 1007/2023 (Ley Antifraude 11/2021).';
            ");

            migrationBuilder.Sql(@"
                COMMENT ON TABLE public.audit_logs IS
                    'GDPR-compliant immutable audit trail. '
                    'Protected by trigger tr_audit_logs_immutable. '
                    'Governed by RGPD Art. 5(2) accountability principle.';
            ");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Drop triggers before tables
            migrationBuilder.Sql("DROP TRIGGER IF EXISTS tr_invoice_records_immutable ON public.invoice_records;");
            migrationBuilder.Sql("DROP TRIGGER IF EXISTS tr_audit_logs_immutable ON public.audit_logs;");
            migrationBuilder.Sql("DROP FUNCTION IF EXISTS public.fn_prevent_invoice_record_modification();");
            migrationBuilder.Sql("DROP FUNCTION IF EXISTS public.fn_prevent_audit_log_modification();");

            migrationBuilder.DropTable(name: "audit_logs",     schema: "public");
            migrationBuilder.DropTable(name: "invoice_records", schema: "public");
            migrationBuilder.DropTable(name: "invoice_lines",  schema: "public");
            migrationBuilder.DropTable(name: "invoices",       schema: "public");
            migrationBuilder.DropTable(name: "customers",      schema: "public");
            migrationBuilder.DropTable(name: "issuers",        schema: "public");
        }
    }
}
