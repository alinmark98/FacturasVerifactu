using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using Facturas.Domain.Services;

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
    public Guid IssuerId { get; private set; }
    public Guid InvoiceId { get; private set; }
    public RecordType RecordType { get; private set; }

    public long SequenceNumber { get; private set; }

    // ── VeriFactu hash chain ──────────────────────────────────────────────────
    public string ContentHash { get; private set; } = default!;
    public string PreviousHash { get; private set; } = default!;

    // ── Fiscal snapshot ───────────────────────────────────────────────────────
    public string ContentJson { get; private set; } = default!;

    // ── AEAT submission lifecycle ─────────────────────────────────────────────
    public SubmissionState SubmissionState { get; private set; } = SubmissionState.Pending;
    public DateTimeOffset? SubmittedAt { get; private set; }
    public DateTimeOffset? AcknowledgedAt { get; private set; }

    public string? AEATResponseJson { get; private set; }
    public string? AEATCsv { get; private set; }

    // ── Retention ─────────────────────────────────────────────────────────────
    /// <summary>
    /// LEG-002 FIX: Calculated from the end of the fiscal year of the original
    /// invoice's issue date + 6 years (CCom Art. 30).
    /// </summary>
    public DateTimeOffset RetainUntil { get; private set; }

    // ── Audit ─────────────────────────────────────────────────────────────────
    public string CreatedByUserId { get; private set; } = default!;

    // ── Navigation ────────────────────────────────────────────────────────────
    public Invoice Invoice { get; private set; } = default!;

    private InvoiceRecord() { }

    /// <param name="invoiceIssueDate">
    /// The issue date of the invoice this record belongs to.
    /// Used to calculate RetainUntil correctly from the end of the fiscal year.
    /// Optional for backwards compatibility — falls back to DateTimeOffset.UtcNow.AddYears(6).
    /// </param>
    public static InvoiceRecord Create(
        Guid issuerId,
        Guid invoiceId,
        RecordType recordType,
        long sequenceNumber,
        string contentHash,
        string previousHash,
        string contentJson,
        string createdByUserId,
        DateTimeOffset? invoiceIssueDate = null)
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
            IssuerId         = issuerId,
            InvoiceId        = invoiceId,
            RecordType       = recordType,
            SequenceNumber   = sequenceNumber,
            ContentHash      = contentHash,
            PreviousHash     = previousHash,
            ContentJson      = contentJson,
            CreatedByUserId  = createdByUserId,
            RetainUntil      = invoiceIssueDate.HasValue
                                   ? CalculateRetainUntil(invoiceIssueDate.Value)
                                   : DateTimeOffset.UtcNow.AddYears(6)
        };
    }

    // ── AEAT submission state machine ─────────────────────────────────────────

    public void MarkSubmitted(DateTimeOffset submittedAt)
    {
        if (SubmissionState != SubmissionState.Pending)
            throw new DomainException("RECORD_INVALID_STATE",
                $"Record must be in Pending state to be submitted (current: {SubmissionState}).");

        SubmissionState = SubmissionState.Submitted;
        SubmittedAt     = submittedAt;
    }

    public void MarkAccepted(string csv, string aeatResponseJson, DateTimeOffset acknowledgedAt)
    {
        if (SubmissionState != SubmissionState.Submitted)
            throw new DomainException("RECORD_INVALID_STATE",
                $"Record must be in Submitted state to be accepted (current: {SubmissionState}).");

        SubmissionState  = SubmissionState.Accepted;
        AEATCsv          = csv;
        AEATResponseJson = aeatResponseJson;
        AcknowledgedAt   = acknowledgedAt;
    }

    public void MarkAcceptedWithWarnings(string csv, string aeatResponseJson, DateTimeOffset acknowledgedAt)
    {
        if (SubmissionState != SubmissionState.Submitted)
            throw new DomainException("RECORD_INVALID_STATE",
                $"Record must be in Submitted state (current: {SubmissionState}).");

        SubmissionState  = SubmissionState.AcceptedWithWarnings;
        AEATCsv          = csv;
        AEATResponseJson = aeatResponseJson;
        AcknowledgedAt   = acknowledgedAt;
    }

    public void MarkRejected(string aeatResponseJson, DateTimeOffset acknowledgedAt)
    {
        if (SubmissionState != SubmissionState.Submitted)
            throw new DomainException("RECORD_INVALID_STATE",
                $"Record must be in Submitted state (current: {SubmissionState}).");

        SubmissionState  = SubmissionState.Rejected;
        AEATResponseJson = aeatResponseJson;
        AcknowledgedAt   = acknowledgedAt;
    }

    public void MarkError(string errorJson)
    {
        if (SubmissionState != SubmissionState.Pending &&
            SubmissionState != SubmissionState.Submitted)
            throw new DomainException("RECORD_INVALID_STATE",
                $"Cannot mark as Error from state '{SubmissionState}'. Only Pending or Submitted allowed.");

        SubmissionState  = SubmissionState.Error;
        AEATResponseJson = errorJson;
    }

    /// <summary>
    /// CL-003: Allows a SuperAdmin to re-queue a Rejected or Error record for resubmission.
    ///
    /// The fiscal content (hash, ContentJson, SequenceNumber) is immutable and unchanged.
    /// Only the AEAT submission lifecycle fields are reset. The previous AEAT response is
    /// preserved in AEATResponseJson so the rejection reason remains visible for debugging.
    /// The audit log (written by the command handler) records who reset it and why.
    /// </summary>
    public void ResetToPending()
    {
        if (SubmissionState is not (SubmissionState.Rejected or SubmissionState.Error))
            throw new DomainException("RECORD_INVALID_STATE",
                $"Cannot reset to Pending from state '{SubmissionState}'. " +
                "Only Rejected or Error records can be re-queued.");

        SubmissionState = SubmissionState.Pending;
    }

    // Delegates to the shared FiscalCalendar domain service (CCom Art. 30: 6 years from fiscal year end).
    private static DateTimeOffset CalculateRetainUntil(DateTimeOffset issueDate)
        => FiscalCalendar.InvoiceRetainUntil(issueDate);
}
