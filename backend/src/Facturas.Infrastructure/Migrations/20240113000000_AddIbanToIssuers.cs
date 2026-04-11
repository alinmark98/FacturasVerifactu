using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddIbanToIssuers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "iban",
                schema: "public",
                table: "issuers",
                type: "character varying(34)",
                maxLength: 34,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "iban",
                schema: "public",
                table: "issuers");
        }
    }
}
