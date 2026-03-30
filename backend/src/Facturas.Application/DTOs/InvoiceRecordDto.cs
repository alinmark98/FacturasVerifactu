using Facturas.Domain.Enums;

namespace Facturas.Application.DTOs;

public record InvoiceRecordDto(
    Guid Id,
    Guid InvoiceId,
    RecordType RecordType,
    long SequenceNumber,
    string ContentHash,
    string PreviousHash,
    SubmissionState SubmissionState,
    DateTimeOffset? SubmittedAt,
    DateTimeOffset? AcknowledgedAt,
    string? AEATCsv,
    DateTimeOffset CreatedAt);
