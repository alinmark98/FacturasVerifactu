using System.Security.Cryptography.X509Certificates;
using Facturas.Application.DTOs;
using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

/// <summary>
/// Generates and validates Facturae 3.2.x XML documents.
/// Reference: https://www.facturae.gob.es
/// </summary>
public interface IFacturaeXmlService
{
    /// <summary>
    /// Generates a Facturae 3.2.2 XML document from an invoice entity.
    /// When <paramref name="qrBase64"/> is provided, embeds the VeriFactu QR (RD 1007/2023 Art. 3.11)
    /// in an AdditionalData/Attachments node.
    /// </summary>
    Task<string> GenerateXmlAsync(
        Invoice           invoice,
        string?           qrBase64  = null,
        CancellationToken ct        = default);

    /// <summary>
    /// Applies XAdES-BES digital signature to a Facturae XML document.
    /// If <paramref name="certificate"/> is null, returns the unsigned XML unchanged
    /// (valid for development/testing; production requires a signed document).
    /// </summary>
    Task<string> SignXmlAsync(
        string             facturaeXml,
        X509Certificate2?  certificate,
        CancellationToken  ct = default);

    /// <summary>
    /// Generates a Facturae 3.2.2 XML document from a guest (stateless) invoice request.
    /// No database entities required — all data comes from the DTO.
    /// Used by the Free-tier anonymous invoice generation endpoint.
    /// </summary>
    Task<string> GenerateXmlFromGuestAsync(
        GuestInvoiceRequest             request,
        IReadOnlyList<GuestComputedLine> computedLines,
        CancellationToken               ct = default);

    /// <summary>Validates an XML string against the Facturae 3.2.2 XSD.</summary>
    Task<(bool IsValid, IReadOnlyList<string> Errors)> ValidateXmlAsync(
        string xml, CancellationToken ct = default);
}
