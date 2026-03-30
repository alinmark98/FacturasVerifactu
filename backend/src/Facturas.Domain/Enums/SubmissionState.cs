namespace Facturas.Domain.Enums;

/// <summary>
/// AEAT submission lifecycle state for each invoice record.
/// </summary>
public enum SubmissionState
{
    Pending = 0,
    Submitted = 1,
    Accepted = 2,
    AcceptedWithWarnings = 3,
    Rejected = 4,
    Error = 5
}
