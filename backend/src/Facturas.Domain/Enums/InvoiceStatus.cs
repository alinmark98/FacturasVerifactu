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
    /// ONLY reachable from Draft or Proforma — issued documents cannot be voided.
    /// </summary>
    Voided = 7,

    /// <summary>
    /// Promoted from Draft. Shared with the customer as a preview / reference document.
    /// Still editable; no invoice number assigned; no VeriFactu record created.
    /// NOT a fiscally valid invoice — it has no legal standing before the AEAT.
    /// Can transition to Issued (fiscal emission) or Voided (discard).
    /// </summary>
    Proforma = 8
}
