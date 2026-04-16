using Facturas.Domain.Services;
using FluentAssertions;
using Xunit;

namespace Facturas.Tests.Domain;

/// <summary>
/// Tests para NifValidator — algoritmo oficial de dígito de control AEAT.
/// Crítico: un NIF inválido en una factura causa su rechazo por la AEAT.
/// </summary>
public sealed class NifValidatorTests
{
    // ── NIFs válidos (personas físicas) ───────────────────────────────────────

    [Theory]
    [InlineData("12345678Z")]  // 12345678 mod 23 = 25 → 'Z'
    [InlineData("00000000T")]  // 0 mod 23 = 0 → 'T'
    [InlineData("99999999R")]  // clásico de prueba
    public void IsValidNif_NifValido_RetornaVerdadero(string nif)
    {
        NifValidator.IsValidNif(nif).Should().BeTrue($"{nif} es un NIF válido");
        NifValidator.IsValid(nif).Should().BeTrue();
    }

    [Theory]
    [InlineData("12345678A")]  // letra incorrecta
    [InlineData("1234567Z")]   // 7 dígitos (falta 1)
    [InlineData("123456789")]  // 9 dígitos sin letra
    [InlineData("ABCDEFGHZ")]  // letras en lugar de dígitos
    public void IsValidNif_NifInvalido_RetornaFalso(string nif)
    {
        NifValidator.IsValidNif(nif).Should().BeFalse($"{nif} NO es un NIF válido");
    }

    // ── NIEs válidos (extranjeros) ────────────────────────────────────────────

    [Theory]
    [InlineData("X1234567L")]
    [InlineData("Y0000000T")]
    [InlineData("Z3456789C")]
    public void IsValidNie_NieValido_RetornaVerdadero(string nie)
    {
        NifValidator.IsValidNie(nie).Should().BeTrue($"{nie} es un NIE válido");
        NifValidator.IsValid(nie).Should().BeTrue();
    }

    [Theory]
    [InlineData("X1234567A")]  // letra incorrecta
    [InlineData("A1234567L")]  // primera letra inválida para NIE
    public void IsValidNie_NieInvalido_RetornaFalso(string nie)
    {
        NifValidator.IsValidNie(nie).Should().BeFalse();
    }

    // ── CIFs válidos (personas jurídicas) ────────────────────────────────────

    [Theory]
    [InlineData("B12345674")]  // SA/SL — dígito control numérico
    [InlineData("A58818501")]  // Tipo A
    [InlineData("P2814000B")]  // Tipo P (administraciones) — control letra
    public void IsValidCif_CifValido_RetornaVerdadero(string cif)
    {
        NifValidator.IsValidCif(cif).Should().BeTrue($"{cif} es un CIF válido");
        NifValidator.IsValid(cif).Should().BeTrue();
    }

    [Theory]
    [InlineData("B12345670")]  // dígito de control incorrecto
    [InlineData("Z12345674")]  // primera letra inválida para CIF
    [InlineData("B1234567")]   // 8 chars en lugar de 9
    public void IsValidCif_CifInvalido_RetornaFalso(string cif)
    {
        NifValidator.IsValidCif(cif).Should().BeFalse($"{cif} NO es un CIF válido");
    }

    // ── Método genérico IsValid ───────────────────────────────────────────────

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void IsValid_EntradaVaciaONula_RetornaFalso(string? input)
    {
        NifValidator.IsValid(input).Should().BeFalse();
    }

    [Theory]
    [InlineData("DEMO00001A")]  // NIF demo que usaba el sistema
    [InlineData("00000000A")]   // NIF inválido clásico
    public void IsValid_NifPlaceholder_RetornaFalso(string id)
    {
        NifValidator.IsValid(id).Should().BeFalse($"{id} es un placeholder inválido");
    }

    [Fact]
    public void GetValidationError_NifValido_RetornaNull()
    {
        NifValidator.GetValidationError("12345678Z").Should().BeNull();
    }

    [Fact]
    public void GetValidationError_NifInvalido_RetornaMensaje()
    {
        var error = NifValidator.GetValidationError("12345678A");
        error.Should().NotBeNullOrEmpty();
        error.Should().Contain("válido");
    }
}
