using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Infrastructure.Services;
using FluentAssertions;
using Xunit;

namespace Facturas.Tests.Domain;

/// <summary>
/// Tests unitarios para HashService — cumplimiento RD 1007/2023 Anexo I.
/// Estos tests son CRÍTICOS: un hash incorrecto invalida toda la cadena VeriFactu.
/// </summary>
public sealed class HashServiceTests
{
    private readonly HashService _sut = new();

    [Fact]
    public void ComputeInvoiceHash_DevuelveHexMayusculas64Chars()
    {
        var hash = _sut.ComputeInvoiceHash(
            issuerTaxId:         "B12345678",
            invoiceNumber:       "A-2024-001",
            issueDate:           new DateTimeOffset(2024, 1, 1, 0, 0, 0, TimeSpan.Zero),
            invoiceType:         "F1",
            totalTaxAmount:      210.00m,
            totalAmount:         1210.00m,
            previousHash:        "",
            generationTimestamp: new DateTimeOffset(2024, 1, 1, 10, 30, 0, TimeSpan.FromHours(1)));

        hash.Should().HaveLength(64);
        hash.Should().MatchRegex("^[0-9A-F]{64}$", "SHA-256 debe ser hex en mayúsculas");
    }

    [Fact]
    public void ComputeInvoiceHash_MismaEntrada_ProduceMismoHash()
    {
        // La función debe ser determinista
        var ts = new DateTimeOffset(2024, 3, 15, 14, 0, 0, TimeSpan.FromHours(1));

        var hash1 = _sut.ComputeInvoiceHash("A12345678", "F-001", ts, "F1", 42m, 242m, "", ts);
        var hash2 = _sut.ComputeInvoiceHash("A12345678", "F-001", ts, "F1", 42m, 242m, "", ts);

        hash1.Should().Be(hash2, "hashes idénticos para la misma entrada");
    }

    [Fact]
    public void ComputeInvoiceHash_DiferenteNIF_ProduceHashDistinto()
    {
        var ts = new DateTimeOffset(2024, 1, 1, 12, 0, 0, TimeSpan.FromHours(1));

        var h1 = _sut.ComputeInvoiceHash("B12345678", "F-001", ts, "F1", 21m, 121m, "", ts);
        var h2 = _sut.ComputeInvoiceHash("B87654321", "F-001", ts, "F1", 21m, 121m, "", ts);

        h1.Should().NotBe(h2);
    }

    [Fact]
    public void ComputeInvoiceHash_EncadenamientoCorrecto_PrimerRegistro()
    {
        // Primer registro: PreviousHash = "" (cadena vacía, NO null)
        var hash = _sut.ComputeInvoiceHash(
            issuerTaxId:         "B12345678",
            invoiceNumber:       "A-001",
            issueDate:           new DateTimeOffset(2024, 1, 1, 0, 0, 0, TimeSpan.Zero),
            invoiceType:         "F1",
            totalTaxAmount:      21m,
            totalAmount:         121m,
            previousHash:        "",   // ← primer registro
            generationTimestamp: new DateTimeOffset(2024, 1, 1, 9, 0, 0, TimeSpan.FromHours(1)));

        hash.Should().NotBeNullOrEmpty();
        hash.Should().HaveLength(64);
    }

    [Fact]
    public void ComputeInvoiceHash_DecimalesDosDecimales_CompatibleConSpec()
    {
        // RD 1007/2023 Anexo I §2.2: decimales con 2 decimales y punto como separador
        // Verificar que 210 y 210.00 producen el mismo hash
        var ts = new DateTimeOffset(2024, 6, 1, 10, 0, 0, TimeSpan.FromHours(2));

        var h1 = _sut.ComputeInvoiceHash("B12345678", "F-001", ts, "F1", 210m,    1210m,    "", ts);
        var h2 = _sut.ComputeInvoiceHash("B12345678", "F-001", ts, "F1", 210.00m, 1210.00m, "", ts);

        h1.Should().Be(h2, "210 y 210.00 deben producir el mismo hash (F2 format)");
    }

    [Fact]
    public void VerifyChain_CadenaIntegra_RetornaVerdadero()
    {
        var ts = DateTimeOffset.UtcNow;

        // Crear cadena de 3 registros manualmente para verificar
        var h1 = _sut.ComputeInvoiceHash("B12345678", "F-001", ts, "F1", 21m, 121m, "", ts);
        var h2 = _sut.ComputeInvoiceHash("B12345678", "F-002", ts, "F1", 42m, 242m, h1, ts);
        var h3 = _sut.ComputeInvoiceHash("B12345678", "F-003", ts, "F1", 63m, 363m, h2, ts);

        var records = new List<InvoiceRecord>
        {
            CreateRecord(1, h1, ""),
            CreateRecord(2, h2, h1),
            CreateRecord(3, h3, h2),
        };

        _sut.VerifyChain(records).Should().BeTrue("la cadena está íntegra");
    }

    [Fact]
    public void VerifyChain_HashManipulado_RetornaFalso()
    {
        var ts = DateTimeOffset.UtcNow;
        var h1 = _sut.ComputeInvoiceHash("B12345678", "F-001", ts, "F1", 21m, 121m, "", ts);
        var h2 = _sut.ComputeInvoiceHash("B12345678", "F-002", ts, "F1", 42m, 242m, h1, ts);

        // Manipular el hash del primer registro
        var records = new List<InvoiceRecord>
        {
            CreateRecord(1, "HASH_MANIPULADO_12345678901234567890123456789012345678901234567890AB", ""),
            CreateRecord(2, h2, h1),
        };

        _sut.VerifyChain(records).Should().BeFalse("hash manipulado debe detectarse");
    }

    [Fact]
    public void VerifyChain_CadenaVacia_RetornaVerdadero()
    {
        _sut.VerifyChain([]).Should().BeTrue("cadena vacía es válida");
    }

    [Fact]
    public void ComputeSha256_EntradaConocida_ProduceHashCorrecto()
    {
        // Valor conocido para verificar la implementación SHA-256
        // echo -n "test" | sha256sum = 9f86d081...
        var hash = _sut.ComputeSha256("test");
        hash.Should().Be("9F86D081884C7D659A2FEAA0C55AD015A3BF4F1B2B0B822CD15D6C15B0F00A08");
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static InvoiceRecord CreateRecord(long seq, string hash, string prevHash)
    {
        return InvoiceRecord.Create(
            issuerId:         Guid.NewGuid(),
            invoiceId:        Guid.NewGuid(),
            recordType:       RecordType.Alta,
            sequenceNumber:   seq,
            contentHash:      hash,
            previousHash:     prevHash,
            contentJson:      "{}",
            createdByUserId:  "test-user");
    }
}
