namespace Facturas.Application.Interfaces;

/// <summary>
/// Generates VeriFactu verification QR codes per RD 1007/2023 Art. 3.11.
/// The QR encodes a URL that allows Hacienda (and any citizen) to verify the invoice.
/// </summary>
public interface IQrCodeService
{
    /// <summary>Returns the QR as a PNG image (raw bytes).</summary>
    byte[] GenerateVerificationQrBytes(
        string          issuerTaxId,
        string          invoiceNumber,
        DateTimeOffset  issueDate,
        decimal         totalAmount,
        string          contentHash);

    /// <summary>Returns the QR as a base64-encoded PNG string (for embedding in XML/HTML).</summary>
    string GenerateVerificationQrBase64(
        string          issuerTaxId,
        string          invoiceNumber,
        DateTimeOffset  issueDate,
        decimal         totalAmount,
        string          contentHash);
}
