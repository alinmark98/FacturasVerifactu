using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

/// <summary>
/// Computes VeriFactu-compliant SHA-256 hash fingerprints (huellas).
/// Algorithm specification: RD 1007/2023, Annex I.
/// </summary>
public interface IHashService
{
    /// <summary>
    /// Computes the SHA-256 huella for a new invoice record.
    /// The input fields are deterministically serialized per the AEAT specification
    /// before hashing.
    /// </summary>
    string ComputeInvoiceHash(
        string issuerTaxId,
        string invoiceNumber,
        DateTimeOffset issueDate,
        string invoiceType,
        decimal totalTaxAmount,
        decimal totalAmount,
        string previousHash,
        DateTimeOffset generationTimestamp);

    /// <summary>Computes SHA-256 over an arbitrary UTF-8 string.</summary>
    string ComputeSha256(string input);

    /// <summary>
    /// Verifies both the chain linkage AND the content integrity of each record.
    ///
    /// VF-001 FIX: In addition to checking that PreviousHash[i] == ContentHash[i-1],
    /// this method now recomputes ContentHash from the fields stored in ContentJson
    /// and compares it against the stored ContentHash. This detects any tampering
    /// with ContentJson that leaves ContentHash unchanged.
    /// </summary>
    bool VerifyChain(IReadOnlyList<InvoiceRecord> records);

    /// <summary>
    /// Verifies the content integrity of a single record by recomputing its
    /// ContentHash from the fields stored in ContentJson.
    ///
    /// Returns false if ContentJson is malformed, required fields are missing,
    /// or the recomputed hash does not match the stored ContentHash.
    /// </summary>
    bool VerifyRecordContentHash(InvoiceRecord record);
}
