using Facturas.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Facturas.Infrastructure.Persistence.Configurations;

public sealed class IssuerLogoConfiguration : IEntityTypeConfiguration<IssuerLogo>
{
    public void Configure(EntityTypeBuilder<IssuerLogo> builder)
    {
        // Table splitting: shares the issuers table with Issuer.
        // EF Core only loads this entity when explicitly included.
        builder.ToTable("issuers");

        builder.HasKey(x => x.IssuerId);
        builder.Property(x => x.IssuerId)
            .HasColumnType("uuid")
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.Data)
            .HasColumnName("logo_base64")
            .HasColumnType("text");
    }
}
