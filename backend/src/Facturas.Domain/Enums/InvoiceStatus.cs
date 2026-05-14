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
    Cancelled = 5,    // Explicitly cancelled (produces an Anulacion VeriFactu record)
    /// <summary>
    /// The invoice was superseded by an R1–R5 rectificativa.
    /// No Anulacion VeriFactu record is generated — the rectificativa itself is the
    /// correction mechanism per RD 1007/2023. AEAT still holds the original as Accepted.
    /// </summary>
    Rectified = 6,
    /// <summary>
    /// Soft-deleted draft. The document was discarded before issuance.
    /// No invoice number was ever assigned; no VeriFactu record exists.
    /// Hidden from workspace views but retained for audit trail integrity.
    /// ONLY reachable from Draft — issued documents cannot be voided.
    /// </summary>
    Voided = 7
}
