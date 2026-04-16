using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using FluentAssertions;
using Xunit;

namespace Facturas.Tests.Domain;

/// <summary>
/// Tests para InvoiceRecord — máquina de estados inmutable VeriFactu.
/// RD 1007/2023 Arts. 8-12: los registros fiscales son inmutables.
/// </summary>
public sealed class InvoiceRecordTests
{
    [Fact]
    public void Create_DatosValidos_CreaRegistroCorrecto()
    {
        var issuerId    = Guid.NewGuid();
        var invoiceId   = Guid.NewGuid();
        var hash        = new string('A', 64);
        var prevHash    = "";

        var record = InvoiceRecord.Create(
            issuerId, invoiceId, RecordType.Alta, 1, hash, prevHash, "{}", "user-1");

        record.IssuerId.Should().Be(issuerId);
        record.InvoiceId.Should().Be(invoiceId);
        record.RecordType.Should().Be(RecordType.Alta);
        record.SequenceNumber.Should().Be(1);
        record.ContentHash.Should().Be(hash);
        record.PreviousHash.Should().Be(prevHash);
        record.SubmissionState.Should().Be(SubmissionState.Pending);
        record.RetainUntil.Should().BeAfter(DateTimeOffset.UtcNow.AddYears(5));
    }

    [Fact]
    public void Create_RetainUntilEs6AnosDesdeHoy()
    {
        var record = CreateRecord();

        // 6 años per LSC Art. 30 + margen de 1 día
        record.RetainUntil.Should().BeCloseTo(
            DateTimeOffset.UtcNow.AddYears(6),
            TimeSpan.FromDays(1));
    }

    [Fact]
    public void Create_SecuenciaCero_LanzaExcepcion()
    {
        var act = () => InvoiceRecord.Create(
            Guid.NewGuid(), Guid.NewGuid(), RecordType.Alta,
            0, new string('A', 64), "", "{}", "user");

        act.Should().Throw<DomainException>()
            .Which.Code.Should().Be("RECORD_SEQUENCE_INVALID");
    }

    [Fact]
    public void Create_PreviousHashNull_LanzaExcepcion()
    {
        var act = () => InvoiceRecord.Create(
            Guid.NewGuid(), Guid.NewGuid(), RecordType.Alta,
            1, new string('A', 64), null!, "{}", "user");

        act.Should().Throw<DomainException>()
            .Which.Code.Should().Be("RECORD_PREV_HASH_REQUIRED");
    }

    [Fact]
    public void MaquinaEstados_FlujoCompleto_Pending_Submitted_Accepted()
    {
        var record = CreateRecord();
        var ts     = DateTimeOffset.UtcNow;

        record.SubmissionState.Should().Be(SubmissionState.Pending);

        record.MarkSubmitted(ts);
        record.SubmissionState.Should().Be(SubmissionState.Submitted);
        record.SubmittedAt.Should().Be(ts);

        record.MarkAccepted("CSV-001", "{}", ts.AddSeconds(5));
        record.SubmissionState.Should().Be(SubmissionState.Accepted);
        record.AEATCsv.Should().Be("CSV-001");
    }

    [Fact]
    public void MaquinaEstados_FlujoCompleto_Pending_Submitted_Rejected()
    {
        var record = CreateRecord();
        var ts     = DateTimeOffset.UtcNow;

        record.MarkSubmitted(ts);
        record.MarkRejected("{\"error\":\"1105\"}", ts.AddSeconds(5));

        record.SubmissionState.Should().Be(SubmissionState.Rejected);
    }

    [Fact]
    public void MarkSubmitted_DesdeNoEstadoPending_LanzaExcepcion()
    {
        var record = CreateRecord();
        var ts     = DateTimeOffset.UtcNow;

        record.MarkSubmitted(ts);

        // Segundo intento desde Submitted — debe fallar
        var act = () => record.MarkSubmitted(ts);
        act.Should().Throw<DomainException>()
            .Which.Code.Should().Be("RECORD_INVALID_STATE");
    }

    [Fact]
    public void MarkError_DesdeEstadoPending_Permitido()
    {
        var record = CreateRecord();

        var act = () => record.MarkError("{\"Error\":\"timeout\"}");
        act.Should().NotThrow("Error desde Pending está permitido");
        record.SubmissionState.Should().Be(SubmissionState.Error);
    }

    [Fact]
    public void MarkError_DesdeEstadoAccepted_LanzaExcepcion()
    {
        var record = CreateRecord();
        var ts     = DateTimeOffset.UtcNow;

        record.MarkSubmitted(ts);
        record.MarkAccepted("CSV-001", "{}", ts);

        // No permitir sobrescribir un estado Accepted con Error
        var act = () => record.MarkError("{\"Error\":\"bug\"}");
        act.Should().Throw<DomainException>()
            .Which.Code.Should().Be("RECORD_INVALID_STATE",
                "no se puede marcar Error sobre un registro ya Aceptado");
    }

    [Fact]
    public void MarkAccepted_DesdeEstadoNoSubmitted_LanzaExcepcion()
    {
        var record = CreateRecord(); // Pending

        var act = () => record.MarkAccepted("CSV", "{}", DateTimeOffset.UtcNow);
        act.Should().Throw<DomainException>()
            .Which.Code.Should().Be("RECORD_INVALID_STATE");
    }

    // ── Helper ───────────────────────────────────────────────────────────────

    private static InvoiceRecord CreateRecord() =>
        InvoiceRecord.Create(
            Guid.NewGuid(), Guid.NewGuid(),
            RecordType.Alta, 1,
            new string('F', 64), "", "{}", "test-user");
}
