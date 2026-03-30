using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

/// <summary>
/// Immutable ledger record — the VeriFactu-compliant fiscal evidence.
///
/// VERIFACTU COMPLIANCE (RD 1007/2023, Art. 8–12):
///   - Records are NEVER updated or deleted after creation.
///   - Each record contains a SHA-256 fingerprint (huella) of its own content.
///   - Each record references the fingerprint of the previous record (hash chain).
///   - The chain guarantees fiscal integrity and tamper-evidence.
///   - ContentJson stores a full point-in-time snapshot for auditability.
///
/// ENFORCEMENT:
///   - Application level: InvoiceRecordRepository only exposes Add + ReadOnly operations.
///   - Database level:    PostgreSQL BEFORE UPDATE/DELETE trigger raises an exception.
/// </summary>
public sealed class InvoiceRecord : BaseEntity
{
    // ── Identity ──────────────────────────────────────────────────────────────
    /// <summary>
    /// Denormalized for performance and correct per-issuer uniqueness enforcement
    /// on (IssuerId, SequenceNumber). Never modified after creation.
    /// </summary>
    public Guid IssuerId { get; private set; }
    public Guid InvoiceId { get; private set; }
    public RecordType RecordType { get; private set; }

    /// <summary>
    /// Monotonically increasing sequence number within the issuer's chain.
    /// Gaps are not allowed; validated on creation.
    /// </summary>
    public long SequenceNumber { get; private set; }

    // ── VeriFactu hash chain ──────────────────────────────────────────────────
    /// <summary>
    /// SHA-256 (uppercase hex) of the deterministic serialization of this record.
    /// Algorithm follows RD 1007/2023 Annex I specification.
    /// </summary>
    public string ContentHash { get; private set; } = default!;

    /// <summary>
    /// SHA-256 of the previous record in the issuer's chain.
    /// Empty string for the very first record (no predecessor).
    /// </summary>
    public string PreviousHash { get; private set; } = default!;

    // ── Fiscal snapshot ───────────────────────────────────────────────────────
    /// <summary>
    /// Full JSON snapshot of the invoice at the moment this record was created.
    /// Stored as PostgreSQL jsonb. Provides self-contained auditability.
    /// </summary>
    public string ContentJson { get; private set; } = default!;

    // ── AEAT submission lifecycle ─────────────────────────────────────────────
    public SubmissionState SubmissionState { get; private set; } = SubmissionState.Pending;
    public DateTimeOffset? SubmittedAt { get; private set; }
    public DateTimeOffset? AcknowledgedAt { get; private set; }

    /// <summary>AEAT response payload (SOAP response), stored as jsonb.</summary>
    public string? AEATResponseJson { get; private set; }

    /// <summary>AEAT-assigned CSV (Código Seguro de Verificación) when accepted.</summary>
    public string? AEATCsv { get; private set; }

    // ── Retention (RD 1007/2023 Art. 3.6 — mínimo 4 años) ────────────────────
    public DateTimeOffset RetainUntil { get; private set; }

    // ── Audit ─────────────────────────────────────────────────────────────────
    public string CreatedByUserId { get; private set; } = default!;

    // ── Navigation ────────────────────────────────────────────────────────────
    public Invoice Invoice { get; private set; } = default!;

    private InvoiceRecord() { }

    public static InvoiceRecord Create(
        Guid issuerId,
        Guid invoiceId,
        RecordType recordType,
        long sequenceNumber,
        string contentHash,
        string previousHash,
        string contentJson,
        string createdByUserId)
    {
        if (issuerId == Guid.Empty)
            throw new DomainException("RECORD_ISSUERID_REQUIRED", "IssuerId is required.");
        if (invoiceId == Guid.Empty)
            throw new DomainException("RECORD_INVOICEID_REQUIRED", "InvoiceId is required.");
        if (string.IsNullOrWhiteSpace(contentHash))
            throw new DomainException("RECORD_HASH_REQUIRED", "ContentHash is required.");
        if (previousHash is null)
            throw new DomainException("RECORD_PREV_HASH_REQUIRED",
                "PreviousHash must be an empty string for the first record, not null.");
        if (sequenceNumber <= 0)
            throw new DomainException("RECORD_SEQUENCE_INVALID", "SequenceNumber must be positive.");

        return new InvoiceRecord
        {
            IssuerId = issuerId,
            InvoiceId = invoiceId,
            RecordType = recordType,
            SequenceNumber = sequenceNumber,
            ContentHash = contentHash,
            PreviousHash = previousHash,
            ContentJson = contentJson,
            CreatedByUserId = createdByUserId,
            // 6 años: LGT Art.66 exige 4 años fiscales; LSC Art.30 exige 6 años contables.
            // Se usa el plazo más largo para cumplir ambas normas.
            RetainUntil = DateTimeOffset.UtcNow.AddYears(6)
        };
    }

    // ── AEAT submission state machine ─────────────────────────────────────────
    // NOTE: These setters mutate the AEAT tracking columns only (not the fiscal payload).
    // The core fiscal data (ContentHash, ContentJson, PreviousHash) is immutable.

    public void MarkSubmitted(DateTimeOffset submittedAt)
    {
        if (SubmissionState != SubmissionState.Pending)
            throw new DomainException("RECORD_INVALID_STATE",
                $"Record must be in Pending state to be submitted (current: {SubmissionState}).");

        SubmissionState = SubmissionState.Submitted;
        SubmittedAt = submittedAt;
    }

    public void MarkAccepted(string csv, string aeatResponseJson, DateTimeOffset acknowledgedAt)
    {
        if (SubmissionState != SubmissionState.Submitted)
            throw new DomainException("RECORD_INVALID_STATE",
                $"Record must be in Submitted state to be accepted (current: {SubmissionState}).");

        SubmissionState = SubmissionState.Accepted;
        AEATCsv = csv;
        AEATResponseJson = aeatResponseJson;
        AcknowledgedAt = acknowledgedAt;
    }

    public void MarkAcceptedWithWarnings(string csv, string aeatResponseJson, DateTimeOffset acknowledgedAt)
    {
        if (SubmissionState != SubmissionState.Submitted)
            throw new DomainException("RECORD_INVALID_STATE",
                $"Record must be in Submitted state (current: {SubmissionState}).");

        SubmissionState = SubmissionState.AcceptedWithWarnings;
        AEATCsv = csv;
        AEATResponseJson = aeatResponseJson;
        AcknowledgedAt = acknowledgedAt;
    }

    public void MarkRejected(string aeatResponseJson, DateTimeOffset acknowledgedAt)
    {
        if (SubmissionState != SubmissionState.Submitted)
            throw new DomainException("RECORD_INVALID_STATE",
                $"Record must be in Submitted state (current: {SubmissionState}).");

        SubmissionState = SubmissionState.Rejected;
        AEATResponseJson = aeatResponseJson;
        AcknowledgedAt = acknowledgedAt;
    }

    public void MarkError(string errorJson)
    {
        SubmissionState = SubmissionState.Error;
        AEATResponseJson = errorJson;
    }
}
