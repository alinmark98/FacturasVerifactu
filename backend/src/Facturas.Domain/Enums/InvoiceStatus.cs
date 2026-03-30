namespace Facturas.Domain.Enums;

/// <summary>
/// Logical lifecycle state of an invoice.
/// State transitions are enforced in the domain; records in the ledger are immutable.
/// </summary>
public enum InvoiceStatus
{
    Draft = 0,
    Issued = 1,
    Submitted = 2,    // Submitted to AEAT
    Accepted = 3,     // Accepted by AEAT
    Rejected = 4,     // Rejected by AEAT (must correct and resubmit)
    Cancelled = 5     // Rectified/annulled (produces a cancellation record)
}
