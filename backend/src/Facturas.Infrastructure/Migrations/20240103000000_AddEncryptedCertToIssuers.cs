using Facturas.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Facturas.Infrastructure.Migrations;

[DbContext(typeof(FacturasDbContext))]
[Migration("20240103000000_AddEncryptedCertToIssuers")]
public partial class AddEncryptedCertToIssuers : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<byte[]>(
            name:      "encrypted_cert_blob",
            table:     "issuers",
            type:      "bytea",
            nullable:  true);

        migrationBuilder.AddColumn<byte[]>(
            name:      "cert_iv",
            table:     "issuers",
            type:      "bytea",
            nullable:  true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "encrypted_cert_blob", table: "issuers");
        migrationBuilder.DropColumn(name: "cert_iv",             table: "issuers");
    }
}
