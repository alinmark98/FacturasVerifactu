using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using FluentAssertions;
using Xunit;

namespace Facturas.Tests.Domain;

/// <summary>
/// Tests unitarios para InvoiceLine — cálculos de IVA per RD 1619/2012 y LIVA.
/// Críticos: errores de redondeo en IVA pueden causar sanciones de la AEAT.
/// </summary>
public sealed class InvoiceLineTests
{
    [Theory]
    [InlineData(1,    1000.0, 21.0, 0.0,  1000.0,  210.0,   1210.0)]
    [InlineData(1,    1000.0, 10.0, 0.0,  1000.0,  100.0,   1100.0)]
    [InlineData(1,    1000.0,  4.0, 0.0,  1000.0,   40.0,   1040.0)]
    [InlineData(2,     500.0, 21.0, 0.0,  1000.0,  210.0,   1210.0)]
    [InlineData(1,     100.0, 21.0, 10.0,   90.0,  18.9,    108.9)]   // con descuento 10%
    [InlineData(3,    33.33,  21.0,  0.0,  99.99,  21.0,    120.99)]  // redondeo AwayFromZero
    public void Create_CalculaImportesCorrectamente(
        double qty, double price, double taxRate, double discountRate,
        double expectedBase, double expectedTax, double expectedTotal)
    {
        var line = InvoiceLine.Create(
            Guid.NewGuid(), 1, "Test", (decimal)qty, (decimal)price,
            TaxType.IVA, (decimal)taxRate, (decimal)discountRate);

        line.TaxableBase.Should().Be((decimal)expectedBase,  $"base imponible con qty={qty}, price={price}");
        line.TaxAmount.Should().Be((decimal)expectedTax,     $"cuota IVA al {taxRate}%");
        line.TotalAmount.Should().Be((decimal)expectedTotal, $"total con IVA");
    }

    [Fact]
    public void Create_Descuento100Porciento_BaseImponibleCero()
    {
        var line = InvoiceLine.Create(Guid.NewGuid(), 1, "Gratuito", 1, 100m, TaxType.IVA, 21m, 100m);

        line.TaxableBase.Should().Be(0m);
        line.TaxAmount.Should().Be(0m);
        line.TotalAmount.Should().Be(0m);
    }

    [Fact]
    public void Create_CantidadCero_LanzaExcepcion()
    {
        var act = () => InvoiceLine.Create(Guid.NewGuid(), 1, "Test", 0, 100m, TaxType.IVA, 21m);
        act.Should().Throw<DomainException>()
            .Which.Code.Should().Be("LINE_QUANTITY_INVALID");
    }

    [Fact]
    public void Create_PrecioNegativo_LanzaExcepcion()
    {
        var act = () => InvoiceLine.Create(Guid.NewGuid(), 1, "Test", 1, -1m, TaxType.IVA, 21m);
        act.Should().Throw<DomainException>()
            .Which.Code.Should().Be("LINE_UNIT_PRICE_INVALID");
    }

    [Fact]
    public void Create_TasaIvaFueraDeRango_LanzaExcepcion()
    {
        var act = () => InvoiceLine.Create(Guid.NewGuid(), 1, "Test", 1, 100m, TaxType.IVA, 101m);
        act.Should().Throw<DomainException>()
            .Which.Code.Should().Be("LINE_TAX_RATE_INVALID");
    }

    [Fact]
    public void Create_DescuentoFueraDeRango_LanzaExcepcion()
    {
        var act = () => InvoiceLine.Create(Guid.NewGuid(), 1, "Test", 1, 100m, TaxType.IVA, 21m, 101m);
        act.Should().Throw<DomainException>()
            .Which.Code.Should().Be("LINE_DISCOUNT_RATE_INVALID");
    }

    [Fact]
    public void Create_IgicTipo7_CalculaCorrectamente()
    {
        var line = InvoiceLine.Create(Guid.NewGuid(), 1, "Canarias", 1, 1000m, TaxType.IGIC, 7m);

        line.TaxType.Should().Be(TaxType.IGIC);
        line.TaxRate.Should().Be(7m);
        line.TaxAmount.Should().Be(70m);
        line.TotalAmount.Should().Be(1070m);
    }

    [Fact]
    public void Create_TipoExento_BaseImponibleIgualTotal()
    {
        // Operación exenta: tipo 0%
        var line = InvoiceLine.Create(Guid.NewGuid(), 1, "Exento", 1, 1000m, TaxType.IVA, 0m);

        line.TaxAmount.Should().Be(0m);
        line.TaxableBase.Should().Be(1000m);
        line.TotalAmount.Should().Be(1000m);
    }
}
