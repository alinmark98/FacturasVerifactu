namespace Facturas.Domain.Enums;

/// <summary>
/// Controls whether and how fiscal compliance (VeriFactu / hash chain) is applied
/// when an invoice is officially issued.
///
/// LEGAL CONTEXT:
///   RD 1007/2023 (VeriFactu regulation) + Orden HAC/1177/2024 (phased obligation calendar)
///   establish different mandatory dates for different taxpayer types.
///   This enum allows modelling those obligations correctly without hard-coding business rules.
///
/// IMPORTANT:
///   ComplianceMode.None does NOT mean "bypass regulations".
///   It means "this workspace operates in simple issuance mode" — typically because:
///     (a) the issuer is not yet legally obligated for VeriFactu, or
///     (b) the document is a proforma / estimate / draft not intended for fiscal use.
///
/// LIFECYCLE COUPLING:
///   None        → Issued (no InvoiceRecord created, no hash chain, no AEAT)
///   LocalChain  → Issued + InvoiceRecord (local hash chain, never submitted to AEAT)
///   VeriFactu   → Issued + InvoiceRecord (full chain, submitted to AEAT via worker)
/// </summary>
public enum ComplianceMode
{
    /// <summary>
    /// Simple issuance: assign number, lock document, generate PDF.
    /// No hash chain, no InvoiceRecord, no AEAT submission.
    /// Appropriate for: Free/Starter plans, proformas that transition to invoice,
    /// businesses not yet in VeriFactu mandate scope.
    /// </summary>
    None = 0,

    /// <summary>
    /// Local hash chain: create InvoiceRecord + compute hash for local audit trail.
    /// NOT submitted to AEAT. Provides tamper-evidence and auditability without
    /// the AEAT submission obligation.
    /// Appropriate for: Growth plan, voluntary early adoption, accountants who want
    /// internal integrity without the full mandate.
    /// </summary>
    LocalChain = 1,

    /// <summary>
    /// Full VeriFactu compliance per RD 1007/2023:
    ///   - InvoiceRecord with SHA-256 hash chain (huella encadenada)
    ///   - Submitted to AEAT via web service (SOAP + MTOM)
    ///   - QR code with verification URL (Art. 3.11)
    ///   - Immutable fiscal record (DB-level trigger enforcement)
    ///   - Anulacion records for cancellations
    /// Required for businesses in the VeriFactu mandate scope.
    /// </summary>
    VeriFactu = 2,
}
