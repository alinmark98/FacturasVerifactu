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

    // ── Helpers ───────────────────────────────────────────────────────────────

    /// <summary>
    /// LEG-002 FIX: CCom Art. 30 requires retention for 6 years from the close
    /// of the accounting year (31-Dec) in which the invoice was issued.
    ///
    /// TZ FIX: converts to Spain local time before extracting the year so that a UTC
    /// 2024-12-31 23:30 invoice (which is 2025-01-01 01:30 in Spain) uses fiscal year 2025.
    /// </summary>
    private static DateTimeOffset CalculateRetainUntil(DateTimeOffset issueDate)
    {
        // Convert to Spain local time to get the correct fiscal year
        int fiscalYear;
        try
        {
            var spainZone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Madrid");
            var spainTime = TimeZoneInfo.ConvertTime(issueDate, spainZone);
            fiscalYear = spainTime.Year;
        }
        catch
        {
            // Fallback: UTC+1 (CET, Spain winter time — conservative)
            fiscalYear = issueDate.ToOffset(TimeSpan.FromHours(1)).Year;
        }
        // CCom Art. 30: 6 years from end of fiscal year (31-Dec)
        return new DateTimeOffset(fiscalYear, 12, 31, 23, 59, 59, TimeSpan.Zero).AddYears(6);
    }
}
