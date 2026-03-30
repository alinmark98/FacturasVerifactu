using System.Globalization;
using Facturas.Application.Interfaces;
using QRCoder;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// Implements VeriFactu QR code generation (RD 1007/2023 Art. 3.11).
///
/// The QR encodes the AEAT verification URL with the following parameters:
///   nif      — NIF/CIF del emisor
///   num      — número de factura
///   fecha    — fecha de expedición (dd-MM-yyyy)
///   importe  — importe total (2 decimales, punto como separador)
///   huella   — SHA-256 en hexadecimal uppercase
///
/// Example:
///   https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ws/VERIFACTUv1
///     ?nif=B12345678&num=A-2024-001&fecha=15-03-2024&importe=1210.00&huella=A3F2...
/// </summary>
public sealed class QrCodeService : IQrCodeService
{
    private const string VerificationBaseUrl =
        "https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ws/VERIFACTUv1";

    public byte[] GenerateVerificationQrBytes(
        string         issuerTaxId,
        string         invoiceNumber,
        DateTimeOffset issueDate,
        decimal        totalAmount,
        string         contentHash)
    {
        var url = BuildVerificationUrl(issuerTaxId, invoiceNumber, issueDate, totalAmount, contentHash);

        using var generator = new QRCodeGenerator();
        using var data      = generator.CreateQrCode(url, QRCodeGenerator.ECCLevel.M);
        using var qr        = new PngByteQRCode(data);

        return qr.GetGraphic(pixelsPerModule: 4);
    }

    public string GenerateVerificationQrBase64(
        string         issuerTaxId,
        string         invoiceNumber,
        DateTimeOffset issueDate,
        decimal        totalAmount,
        string         contentHash)
        => Convert.ToBase64String(
            GenerateVerificationQrBytes(issuerTaxId, invoiceNumber, issueDate, totalAmount, contentHash));

    // ── Internal ──────────────────────────────────────────────────────────────

    private static string BuildVerificationUrl(
        string         issuerTaxId,
        string         invoiceNumber,
        DateTimeOffset issueDate,
        decimal        totalAmount,
        string         contentHash)
    {
        var nif     = Uri.EscapeDataString(issuerTaxId.ToUpperInvariant().Trim());
        var num     = Uri.EscapeDataString(invoiceNumber.Trim());
        var fecha   = issueDate.ToString("dd-MM-yyyy", CultureInfo.InvariantCulture);
        var importe = totalAmount.ToString("F2", CultureInfo.InvariantCulture);
        var huella  = contentHash.ToUpperInvariant();

        return $"{VerificationBaseUrl}?nif={nif}&num={num}&fecha={fecha}&importe={importe}&huella={huella}";
    }
}
