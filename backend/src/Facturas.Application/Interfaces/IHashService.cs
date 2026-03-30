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
    /// <param name="issuerTaxId">NIF/CIF of the issuer.</param>
    /// <param name="invoiceNumber">Full invoice number (series+number).</param>
    /// <param name="issueDate">Invoice issue date.</param>
    /// <param name="invoiceType">Invoice type code (F1, R1, etc.).</param>
    /// <param name="totalTaxAmount">Total tax amount (CuotaTotal).</param>
    /// <param name="totalAmount">Total invoice amount (ImporteTotal).</param>
    /// <param name="previousHash">Fingerprint of the previous record; empty string if first.</param>
    /// <param name="generationTimestamp">Timestamp of record creation.</param>
    /// <returns>Uppercase hex-encoded SHA-256 digest.</returns>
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

    /// <summary>Verifies that the hash chain from a list of records is intact.</summary>
    bool VerifyChain(IReadOnlyList<InvoiceRecord> records);
}
