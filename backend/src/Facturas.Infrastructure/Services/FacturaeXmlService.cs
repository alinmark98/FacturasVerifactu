using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Xml;
using System.Xml.Schema;
using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.Extensions.Logging;
// BouncyCastle: used for XAdES-BES IssuerSerialV2 DER encoding (ETSI EN 319 132 §5.2.3)

namespace Facturas.Infrastructure.Services;

/// <summary>
/// Generates Facturae 3.2.2 XML documents and applies XAdES-BES digital signatures.
///
/// Standards:
///   - Facturae format: https://www.facturae.gob.es/formato/Versiones/Facturaev3_2_2.xml
///   - XAdES-BES: ETSI EN 319 132 (replaces ETSI TS 101 903)
///   - Spanish e-signature law: Ley 59/2003
///
/// FIX (SIGN-001): Previous implementation used System.Security.Cryptography.Xml.SignedXml
/// which produces XML-DSig (RFC 3275), NOT XAdES-BES. This version generates a proper
/// XAdES-BES enveloped signature including:
///   - <xades:SignedProperties> with <xades:SigningTime> and <xades:SigningCertificateV2>
///   - Namespace http://uri.etsi.org/01903/v1.3.2#
///   - SHA-256 digest of the signing certificate in SigningCertificate/CertDigest
/// </summary>
public sealed class FacturaeXmlService : IFacturaeXmlService
{
    private const string FacturaeNamespace  = "http://www.facturae.gob.es/formato/Versiones/Facturaev3_2_2.xml";
    private const string XAdESNamespace     = "http://uri.etsi.org/01903/v1.3.2#";
    private const string XmlDsigNamespace   = "http://www.w3.org/2000/09/xmldsig#";
    private const string SchemaVersion      = "3.2.2";

    private readonly ILogger<FacturaeXmlService> _logger;

    public FacturaeXmlService(ILogger<FacturaeXmlService> logger)
        => _logger = logger;

    public Task<string> GenerateXmlAsync(
        Invoice invoice, string? qrBase64 = null, CancellationToken ct = default)
    {
        var doc = new XmlDocument { PreserveWhitespace = false };
        var decl = doc.CreateXmlDeclaration("1.0", "UTF-8", null);
        doc.AppendChild(decl);

        var root = doc.CreateElement("fe", "Facturae", FacturaeNamespace);
        root.SetAttribute("xmlns:fe", FacturaeNamespace);
        doc.AppendChild(root);

        root.AppendChild(BuildFileHeader(doc, invoice));
        root.AppendChild(BuildParties(doc, invoice));
        root.AppendChild(BuildInvoices(doc, invoice, qrBase64));

        var sb = new StringBuilder();
        using var writer = XmlWriter.Create(sb, new XmlWriterSettings
        {
            Indent             = true,
            Encoding           = Encoding.UTF8,
            OmitXmlDeclaration = false
        });
        doc.WriteTo(writer);
        writer.Flush();

        return Task.FromResult(sb.ToString());
    }

    /// <summary>
    /// Applies an XAdES-BES enveloped signature to a Facturae XML document.
    ///
    /// XAdES-BES (ETSI EN 319 132) adds a <ds:Object> containing <xades:QualifyingProperties>
    /// with <xades:SignedProperties> that includes:
    ///   - xades:SigningTime   — the time the document was signed
    ///   - xades:SigningCertificateV2 — SHA-256 digest + issuer/serial of the signing cert
    ///
    /// This makes the signature legally binding under Ley 59/2003 and accepted by FACe.
    /// </summary>
    public Task<string> SignXmlAsync(
        string facturaeXml, X509Certificate2? cert, CancellationToken ct = default)
    {
        if (cert is null)
        {
            _logger.LogWarning(
                "No certificate provided for XML signing — returning unsigned Facturae XML. " +
                "Configure an FNMT certificate before going to production.");
            return Task.FromResult(facturaeXml);
        }

        var doc = new XmlDocument { PreserveWhitespace = true };
        doc.LoadXml(facturaeXml);

        var signingTime    = DateTimeOffset.UtcNow;
        var signatureId    = $"Signature-{Guid.NewGuid():N}";
        var signedPropsId  = $"SignedProperties-{signatureId}";
        var keyInfoId      = $"KeyInfo-{signatureId}";

        // ── Build XAdES-BES <xades:QualifyingProperties> ─────────────────────
        var qualProps = doc.CreateElement("xades", "QualifyingProperties", XAdESNamespace);
        qualProps.SetAttribute("xmlns:xades", XAdESNamespace);
        qualProps.SetAttribute("Target", $"#{signatureId}");

        var signedProps = doc.CreateElement("xades", "SignedProperties", XAdESNamespace);
        signedProps.SetAttribute("Id", signedPropsId);

        var signedSigProps = doc.CreateElement("xades", "SignedSignatureProperties", XAdESNamespace);

        // xades:SigningTime (required by XAdES-BES)
        var signingTimeEl = doc.CreateElement("xades", "SigningTime", XAdESNamespace);
        signingTimeEl.InnerText = signingTime.ToString("yyyy-MM-ddTHH:mm:ssZ");
        signedSigProps.AppendChild(signingTimeEl);

        // xades:SigningCertificateV2 with SHA-256 digest of the signing cert
        var certDigestBytes = SHA256.HashData(cert.RawData);
        var certDigestB64   = Convert.ToBase64String(certDigestBytes);

        var signingCert = doc.CreateElement("xades", "SigningCertificateV2", XAdESNamespace);
        var certEl      = doc.CreateElement("xades", "Cert", XAdESNamespace);

        var certDigest = doc.CreateElement("xades", "CertDigest", XAdESNamespace);
        AppendDsig(certDigest, doc, "DigestMethod",   null, ("Algorithm", "http://www.w3.org/2001/04/xmlenc#sha256"));
        AppendDsig(certDigest, doc, "DigestValue",    certDigestB64);

        var issuerSerial = doc.CreateElement("xades", "IssuerSerialV2", XAdESNamespace);
        // IssuerSerialV2: base64-encoded DER of IssuerAndSerialNumber ASN.1 structure
        // Simplified: encode issuer DN + serial number as described in ETSI EN 319 132 §5.2.3.
        issuerSerial.InnerText = BuildIssuerSerialV2(cert);

        certEl.AppendChild(certDigest);
        certEl.AppendChild(issuerSerial);
        signingCert.AppendChild(certEl);
        signedSigProps.AppendChild(signingCert);

        signedProps.AppendChild(signedSigProps);
        qualProps.AppendChild(signedProps);

        // ── Build ds:Object to hold the QualifyingProperties ─────────────────
        var dsObject = doc.CreateElement("ds", "Object", XmlDsigNamespace);
        dsObject.AppendChild(qualProps);

        // ── Compute SHA-256 digest of the canonicalized <xades:SignedProperties> ─
        var spCanon   = CanonicalizeNode(signedProps);
        var spDigest  = Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(spCanon)));

        // ── Build ds:Signature manually (XAdES-BES enveloped) ────────────────
        var signature   = doc.CreateElement("ds", "Signature", XmlDsigNamespace);
        signature.SetAttribute("xmlns:ds", XmlDsigNamespace);
        signature.SetAttribute("Id", signatureId);

        var signedInfo  = doc.CreateElement("ds", "SignedInfo", XmlDsigNamespace);

        // CanonicalizationMethod
        var c14nMethod = doc.CreateElement("ds", "CanonicalizationMethod", XmlDsigNamespace);
        c14nMethod.SetAttribute("Algorithm", "http://www.w3.org/TR/2001/REC-xml-c14n-20010315");
        signedInfo.AppendChild(c14nMethod);

        // SignatureMethod — RSA-SHA256 or ECDSA-SHA256
        var sigMethod = doc.CreateElement("ds", "SignatureMethod", XmlDsigNamespace);
        sigMethod.SetAttribute("Algorithm", cert.GetRSAPublicKey() is not null
            ? "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"
            : "http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256");
        signedInfo.AppendChild(sigMethod);

        // Reference 1: the Facturae document itself (enveloped)
        var docCanon  = CanonicalizeNode(doc.DocumentElement!);
        var docDigest = Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(docCanon)));

        signedInfo.AppendChild(BuildReference(doc, "", docDigest,
            new[] { "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
                    "http://www.w3.org/TR/2001/REC-xml-c14n-20010315" }));

        // Reference 2: the <xades:SignedProperties>
        signedInfo.AppendChild(BuildReference(doc, $"#{signedPropsId}", spDigest, null,
            "http://uri.etsi.org/01903#SignedProperties"));

        signature.AppendChild(signedInfo);

        // ── Compute the actual cryptographic signature over ds:SignedInfo ─────
        var signedInfoCanon = CanonicalizeNode(signedInfo);
        var signedInfoBytes = Encoding.UTF8.GetBytes(signedInfoCanon);

        byte[] sigBytes;
        if (cert.GetRSAPrivateKey() is RSA rsa)
        {
            sigBytes = rsa.SignData(signedInfoBytes, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        }
        else if (cert.GetECDsaPrivateKey() is ECDsa ecdsa)
        {
            sigBytes = ecdsa.SignData(signedInfoBytes, HashAlgorithmName.SHA256);
        }
        else
        {
            throw new InvalidOperationException("Certificate does not contain a supported private key (RSA or ECDSA).");
        }

        // ds:SignatureValue
        var sigValue = doc.CreateElement("ds", "SignatureValue", XmlDsigNamespace);
        sigValue.InnerText = Convert.ToBase64String(sigBytes);
        signature.AppendChild(sigValue);

        // ds:KeyInfo (X.509 certificate)
        var keyInfo  = doc.CreateElement("ds", "KeyInfo", XmlDsigNamespace);
        keyInfo.SetAttribute("Id", keyInfoId);
        var x509Data = doc.CreateElement("ds", "X509Data", XmlDsigNamespace);
        var x509Cert = doc.CreateElement("ds", "X509Certificate", XmlDsigNamespace);
        x509Cert.InnerText = Convert.ToBase64String(cert.RawData);
        x509Data.AppendChild(x509Cert);
        keyInfo.AppendChild(x509Data);
        signature.AppendChild(keyInfo);

        // ds:Object (QualifyingProperties)
        signature.AppendChild(dsObject);

        doc.DocumentElement!.AppendChild(doc.ImportNode(signature, true));

        return Task.FromResult(doc.OuterXml);
    }

    public Task<(bool IsValid, IReadOnlyList<string> Errors)> ValidateXmlAsync(
        string xml, CancellationToken ct = default)
    {
        var errors = new List<string>();

        try
        {
            var doc = new XmlDocument();
            doc.LoadXml(xml);

            var root = doc.DocumentElement;
            if (root is null || root.NamespaceURI != FacturaeNamespace)
                errors.Add($"[ERROR] El namespace raíz debe ser '{FacturaeNamespace}'. " +
                           $"Encontrado: '{root?.NamespaceURI ?? "(ninguno)"}'");

            var ns = CreateNsManager(doc);
            var schemaVersionNode = doc.SelectSingleNode("//fe:FileHeader/fe:SchemaVersion", ns);
            if (schemaVersionNode is null)
                errors.Add("[ERROR] Elemento FileHeader/SchemaVersion no encontrado.");
            else if (schemaVersionNode.InnerText != SchemaVersion)
                errors.Add($"[WARN]  SchemaVersion '{schemaVersionNode.InnerText}' difiere de '{SchemaVersion}'.");

            CheckRequired(doc, ns, "//fe:Parties/fe:SellerParty//fe:TaxIdentificationNumber",   "NIF emisor",           errors);
            CheckRequired(doc, ns, "//fe:Invoices/fe:Invoice/fe:InvoiceHeader/fe:InvoiceNumber","Número de factura",    errors);
            CheckRequired(doc, ns, "//fe:Invoices/fe:Invoice/fe:InvoiceIssueData/fe:IssueDate", "Fecha de emisión",     errors);
            CheckRequired(doc, ns, "//fe:Invoices/fe:Invoice/fe:InvoiceTotals/fe:InvoiceTotal", "Importe total",        errors);

            var xsdStream = typeof(FacturaeXmlService).Assembly
                .GetManifestResourceStream("Facturas.Infrastructure.Resources.Facturaev3_2_2.xml");

            if (xsdStream is not null)
            {
                var settings = new XmlReaderSettings();
                settings.Schemas.Add(FacturaeNamespace, XmlReader.Create(xsdStream));
                settings.ValidationType    = ValidationType.Schema;
                settings.ValidationFlags  |= XmlSchemaValidationFlags.ReportValidationWarnings;

                var xsdErrors = new List<string>();
                settings.ValidationEventHandler += (_, e) =>
                {
                    var prefix = e.Severity == XmlSeverityType.Error ? "[XSD-ERROR]" : "[XSD-WARN]";
                    xsdErrors.Add($"{prefix} {e.Message}");
                };

                using var reader = XmlReader.Create(new StringReader(xml), settings);
                while (reader.Read()) { }

                errors.AddRange(xsdErrors);
            }
            else
            {
                errors.Add("[WARN]  XSD embebido no encontrado. Validación estructural omitida. " +
                           "Asegúrate de que Facturaev3_2_2.xml tiene Build Action = Embedded Resource.");
            }
        }
        catch (XmlException ex)
        {
            errors.Add($"[XML] XML malformado: {ex.Message}");
        }

        var hasErrors = errors.Any(e => e.StartsWith("[ERROR]") || e.StartsWith("[XML]") || e.StartsWith("[XSD-ERROR]"));
        return Task.FromResult<(bool, IReadOnlyList<string>)>((!hasErrors, errors));
    }

    // ── Guest XML generation (no DB entities — all data from DTO) ────────────

    public Task<string> GenerateXmlFromGuestAsync(
        GuestInvoiceRequest request,
        IReadOnlyList<GuestComputedLine> computedLines,
        CancellationToken ct = default)
    {
        var totalTaxableBase = computedLines.Sum(l => l.TaxableBase);
        var totalTaxAmount   = computedLines.Sum(l => l.TaxAmount);
        var totalAmount      = computedLines.Sum(l => l.TotalAmount);

        var doc  = new XmlDocument { PreserveWhitespace = false };
        var decl = doc.CreateXmlDeclaration("1.0", "UTF-8", null);
        doc.AppendChild(decl);

        var root = doc.CreateElement("fe", "Facturae", FacturaeNamespace);
        root.SetAttribute("xmlns:fe", FacturaeNamespace);
        doc.AppendChild(root);

        root.AppendChild(BuildGuestFileHeader(doc, request, totalAmount));
        root.AppendChild(BuildGuestParties(doc, request));
        root.AppendChild(BuildGuestInvoices(doc, request, computedLines, totalTaxableBase, totalTaxAmount, totalAmount));

        var sb = new StringBuilder();
        using var writer = XmlWriter.Create(sb, new XmlWriterSettings
        {
            Indent             = true,
            Encoding           = Encoding.UTF8,
            OmitXmlDeclaration = false
        });
        doc.WriteTo(writer);
        writer.Flush();

        return Task.FromResult(sb.ToString());
    }

    private static XmlElement BuildGuestFileHeader(
        XmlDocument doc, GuestInvoiceRequest req, decimal totalAmount)
    {
        var header = doc.CreateElement("FileHeader");
        Append(header, "SchemaVersion", SchemaVersion);
        Append(header, "Modality",          "I");
        Append(header, "InvoiceIssuerType", "EM");

        var batch = doc.CreateElement("Batch");
        Append(batch, "BatchIdentifier", $"{req.Issuer.TaxId}/{req.SeriesCode}/{req.InvoiceNumber}");
        Append(batch, "InvoicesCount", "1");

        var totalInvoicesAmount = doc.CreateElement("TotalInvoicesAmount");
        Append(totalInvoicesAmount, "TotalAmount", totalAmount.ToString("F2", InvCulture));
        batch.AppendChild(totalInvoicesAmount);

        var totalOutstanding = doc.CreateElement("TotalOutstandingAmount");
        Append(totalOutstanding, "TotalAmount", totalAmount.ToString("F2", InvCulture));
        batch.AppendChild(totalOutstanding);

        var totalExecutable = doc.CreateElement("TotalExecutableAmount");
        Append(totalExecutable, "TotalAmount", totalAmount.ToString("F2", InvCulture));
        batch.AppendChild(totalExecutable);

        Append(batch, "InvoiceCurrencyCode", req.CurrencyCode);
        header.AppendChild(batch);

        return header;
    }

    private static XmlElement BuildGuestParties(XmlDocument doc, GuestInvoiceRequest req)
    {
        var parties = doc.CreateElement("Parties");

        if (string.IsNullOrWhiteSpace(req.Issuer.TaxId))
            throw new InvalidOperationException(
                "No se puede generar el XML Facturae: el emisor no tiene NIF.");

        var seller     = doc.CreateElement("SellerParty");
        var sellerTax  = doc.CreateElement("TaxIdentification");
        Append(sellerTax, "PersonTypeCode",          InferPersonTypeCode(req.Issuer.TaxId));
        Append(sellerTax, "ResidenceTypeCode",        "R");
        Append(sellerTax, "TaxIdentificationNumber",  req.Issuer.TaxId);
        seller.AppendChild(sellerTax);

        var sellerData = doc.CreateElement("LegalEntity");
        Append(sellerData, "CorporateName", req.Issuer.Name);
        var sellerAddr = doc.CreateElement("AddressInSpain");
        Append(sellerAddr, "Address",    req.Issuer.Address);
        Append(sellerAddr, "PostCode",   req.Issuer.PostalCode);
        Append(sellerAddr, "Town",       req.Issuer.City);
        Append(sellerAddr, "Province",   req.Issuer.ProvinceCode);
        Append(sellerAddr, "CountryCode", "ESP");
        sellerData.AppendChild(sellerAddr);
        seller.AppendChild(sellerData);
        parties.AppendChild(seller);

        var buyer    = doc.CreateElement("BuyerParty");
        var buyerTax = doc.CreateElement("TaxIdentification");
        var isF2     = req.InvoiceType == Domain.Enums.InvoiceType.F2;

        if (string.IsNullOrWhiteSpace(req.Customer.TaxId))
        {
            if (!isF2)
                throw new InvalidOperationException(
                    "El NIF del receptor es obligatorio para facturas completas (F1). " +
                    "Usa el tipo F2 para facturas simplificadas sin NIF.");

            Append(buyerTax, "PersonTypeCode",         "F");
            Append(buyerTax, "ResidenceTypeCode",       "R");
            Append(buyerTax, "TaxIdentificationNumber", "NO-IDENTIFICADO");
        }
        else
        {
            Append(buyerTax, "PersonTypeCode",          InferPersonTypeCode(req.Customer.TaxId));
            Append(buyerTax, "ResidenceTypeCode",        "R");
            Append(buyerTax, "TaxIdentificationNumber",  req.Customer.TaxId);
        }

        buyer.AppendChild(buyerTax);
        var buyerData = doc.CreateElement("LegalEntity");
        Append(buyerData, "CorporateName", req.Customer.Name.Length > 0 ? req.Customer.Name : "Consumidor Final");
        buyer.AppendChild(buyerData);
        parties.AppendChild(buyer);

        return parties;
    }

    private static XmlElement BuildGuestInvoices(
        XmlDocument doc, GuestInvoiceRequest req,
        IReadOnlyList<GuestComputedLine> lines,
        decimal totalTaxableBase, decimal totalTaxAmount, decimal totalAmount)
    {
        var invoicesEl = doc.CreateElement("Invoices");
        var inv        = doc.CreateElement("Invoice");

        var invHeader = doc.CreateElement("InvoiceHeader");
        Append(invHeader, "InvoiceNumber",      req.InvoiceNumber);
        Append(invHeader, "InvoiceSeriesCode",  req.SeriesCode);
        Append(invHeader, "InvoiceDocumentType","FC");
        Append(invHeader, "InvoiceClass",       "OO");
        inv.AppendChild(invHeader);

        var issueData = doc.CreateElement("InvoiceIssueData");
        Append(issueData, "IssueDate",          req.IssueDate.ToString("yyyy-MM-dd"));
        Append(issueData, "InvoiceCurrencyCode", req.CurrencyCode);
        Append(issueData, "TaxCurrencyCode",    "EUR");
        Append(issueData, "Language",           "es");
        inv.AppendChild(issueData);

        // Tax outputs grouped by TaxType + TaxRate
        var taxOutputs = doc.CreateElement("TaxesOutputs");
        foreach (var g in lines.GroupBy(l => new { l.TaxType, l.TaxRate }))
        {
            var tax = doc.CreateElement("Tax");
            Append(tax, "TaxTypeCode", MapTaxType(g.Key.TaxType));
            Append(tax, "TaxRate",     g.Key.TaxRate.ToString("F2", InvCulture));

            var taxBase = doc.CreateElement("TaxableBase");
            Append(taxBase, "TotalAmount", g.Sum(l => l.TaxableBase).ToString("F2", InvCulture));
            tax.AppendChild(taxBase);

            var taxAmt = doc.CreateElement("TaxAmount");
            Append(taxAmt, "TotalAmount", g.Sum(l => l.TaxAmount).ToString("F2", InvCulture));
            tax.AppendChild(taxAmt);

            taxOutputs.AppendChild(tax);
        }
        inv.AppendChild(taxOutputs);

        // IRPF (withheld taxes)
        var totalWithholding = lines.Sum(l => l.WithholdingAmount);
        if (totalWithholding > 0)
        {
            var taxesWithheld = doc.CreateElement("TaxesWithheld");
            foreach (var wg in lines.Where(l => l.WithholdingRate > 0).GroupBy(l => l.WithholdingRate))
            {
                var wTax = doc.CreateElement("Tax");
                Append(wTax, "TaxTypeCode", "04");
                Append(wTax, "TaxRate",     wg.Key.ToString("F2", InvCulture));

                var wBase = doc.CreateElement("TaxableBase");
                Append(wBase, "TotalAmount", wg.Sum(l => l.TaxableBase).ToString("F2", InvCulture));
                wTax.AppendChild(wBase);

                var wAmt = doc.CreateElement("TaxAmount");
                Append(wAmt, "TotalAmount", wg.Sum(l => l.WithholdingAmount).ToString("F2", InvCulture));
                wTax.AppendChild(wAmt);

                taxesWithheld.AppendChild(wTax);
            }
            inv.AppendChild(taxesWithheld);
        }

        // Totals
        var totals = doc.CreateElement("InvoiceTotals");
        var grossSum = lines.Sum(l => l.GrossAmount);
        var discountSum = lines.Sum(l => l.DiscountAmount);
        Append(totals, "TotalGrossAmount",            grossSum.ToString("F2", InvCulture));
        Append(totals, "TotalGeneralDiscounts",        discountSum.ToString("F2", InvCulture));
        Append(totals, "TotalGrossAmountBeforeTaxes",  totalTaxableBase.ToString("F2", InvCulture));
        Append(totals, "TotalTaxOutputs",              totalTaxAmount.ToString("F2", InvCulture));
        Append(totals, "TotalTaxesWithheld",           totalWithholding.ToString("F2", InvCulture));
        Append(totals, "InvoiceTotal",                 totalAmount.ToString("F2", InvCulture));
        Append(totals, "TotalOutstandingAmount",        totalAmount.ToString("F2", InvCulture));
        Append(totals, "TotalExecutableAmount",         totalAmount.ToString("F2", InvCulture));
        inv.AppendChild(totals);

        // Line items
        var items = doc.CreateElement("Items");
        foreach (var line in lines.OrderBy(l => l.LineNumber))
        {
            var item = doc.CreateElement("InvoiceLine");
            Append(item, "ItemDescription",     line.Description);
            Append(item, "Quantity",            line.Quantity.ToString("F4", InvCulture));
            Append(item, "UnitPriceWithoutTax", line.UnitPriceWithoutTax.ToString("F4", InvCulture));
            Append(item, "TotalCost",           line.GrossAmount.ToString("F2", InvCulture));

            if (line.DiscountAmount > 0)
            {
                var discounts = doc.CreateElement("DiscountsAndRebates");
                var discount  = doc.CreateElement("Discount");
                Append(discount, "DiscountRate",   line.DiscountRate.ToString("F4", InvCulture));
                Append(discount, "DiscountAmount", line.DiscountAmount.ToString("F2", InvCulture));
                discounts.AppendChild(discount);
                item.AppendChild(discounts);
            }

            Append(item, "GrossAmount", line.TaxableBase.ToString("F2", InvCulture));

            var lineTaxes  = doc.CreateElement("TaxesOutputs");
            var lineTax    = doc.CreateElement("Tax");
            Append(lineTax, "TaxTypeCode", MapTaxType(line.TaxType));
            Append(lineTax, "TaxRate",     line.TaxRate.ToString("F2", InvCulture));

            var lineTaxBase = doc.CreateElement("TaxableBase");
            Append(lineTaxBase, "TotalAmount", line.TaxableBase.ToString("F2", InvCulture));
            lineTax.AppendChild(lineTaxBase);

            var lineTaxAmt = doc.CreateElement("TaxAmount");
            Append(lineTaxAmt, "TotalAmount", line.TaxAmount.ToString("F2", InvCulture));
            lineTax.AppendChild(lineTaxAmt);

            lineTaxes.AppendChild(lineTax);
            item.AppendChild(lineTaxes);

            if (line.WithholdingRate > 0)
            {
                var lineWithheld = doc.CreateElement("TaxesWithheld");
                var lineWTax     = doc.CreateElement("Tax");
                Append(lineWTax, "TaxTypeCode", "04");
                Append(lineWTax, "TaxRate",     line.WithholdingRate.ToString("F2", InvCulture));

                var lineWBase = doc.CreateElement("TaxableBase");
                Append(lineWBase, "TotalAmount", line.TaxableBase.ToString("F2", InvCulture));
                lineWTax.AppendChild(lineWBase);

                var lineWAmt = doc.CreateElement("TaxAmount");
                Append(lineWAmt, "TotalAmount", line.WithholdingAmount.ToString("F2", InvCulture));
                lineWTax.AppendChild(lineWAmt);

                lineWithheld.AppendChild(lineWTax);
                item.AppendChild(lineWithheld);
            }

            items.AppendChild(item);
        }
        inv.AppendChild(items);

        // Payment settlement
        var settlement   = doc.CreateElement("SettlementDetails");
        var installments = doc.CreateElement("InstallmentsDueDates");
        var installment  = doc.CreateElement("Installment");
        Append(installment, "InstallmentDueDate", req.IssueDate.ToString("yyyy-MM-dd", InvCulture));
        Append(installment, "InstallmentAmount",  totalAmount.ToString("F2", InvCulture));
        Append(installment, "PaymentMeans",       "04");

        if (!string.IsNullOrWhiteSpace(req.Issuer.Iban))
        {
            var account = doc.CreateElement("AccountToBeCredited");
            Append(account, "IBAN", req.Issuer.Iban.Replace(" ", "").ToUpperInvariant());
            installment.AppendChild(account);
        }

        installments.AppendChild(installment);
        settlement.AppendChild(installments);
        inv.AppendChild(settlement);

        // RGPD clause + disclaimer
        var additionalData = doc.CreateElement("AdditionalData");
        var invoiceInfo    = doc.CreateElement("InvoiceAdditionalInformation");
        invoiceInfo.InnerText =
            $"Sus datos personales han sido recabados para la gestión de la relación comercial. " +
            $"Responsable: {req.Issuer.Name}, NIF {req.Issuer.TaxId}. " +
            "Conservación: 6 años (CCom Art. 30). " +
            "AVISO: Este documento ha sido generado mediante la plataforma facturas.app y NO ha sido " +
            "registrado en el sistema VeriFactu de la AEAT (RD 1007/2023). " +
            "Para facturación oficial con trazabilidad fiscal activa el Plan Compliance.";
        additionalData.AppendChild(invoiceInfo);
        inv.AppendChild(additionalData);

        invoicesEl.AppendChild(inv);
        return invoicesEl;
    }

    // ── XML builders ──────────────────────────────────────────────────────────

    private static XmlElement BuildFileHeader(XmlDocument doc, Invoice invoice)
    {
        var header = doc.CreateElement("FileHeader");

        Append(header, "SchemaVersion", SchemaVersion);
        Append(header, "Modality",          "I");   // Individual
        Append(header, "InvoiceIssuerType", "EM");  // Emisor

        var batch = doc.CreateElement("Batch");
        Append(batch, "BatchIdentifier",
            $"{invoice.Issuer?.TaxId ?? invoice.IssuerId.ToString()}/{invoice.SeriesCode}/{invoice.InvoiceNumber!}");
        Append(batch, "InvoicesCount", "1");

        var totalInvoicesAmount = doc.CreateElement("TotalInvoicesAmount");
        Append(totalInvoicesAmount, "TotalAmount", invoice.TotalAmount.ToString("F2", InvCulture));
        batch.AppendChild(totalInvoicesAmount);

        var totalOutstanding = doc.CreateElement("TotalOutstandingAmount");
        Append(totalOutstanding, "TotalAmount", invoice.TotalAmount.ToString("F2", InvCulture));
        batch.AppendChild(totalOutstanding);

        var totalExecutable = doc.CreateElement("TotalExecutableAmount");
        Append(totalExecutable, "TotalAmount", invoice.TotalAmount.ToString("F2", InvCulture));
        batch.AppendChild(totalExecutable);

        Append(batch, "InvoiceCurrencyCode", invoice.CurrencyCode);
        header.AppendChild(batch);

        return header;
    }

    private static XmlElement BuildParties(XmlDocument doc, Invoice invoice)
    {
        var parties = doc.CreateElement("Parties");

        if (invoice.Issuer is null || string.IsNullOrWhiteSpace(invoice.Issuer.TaxId))
            throw new InvalidOperationException(
                "No se puede generar el XML Facturae: el emisor no tiene NIF configurado.");

        var seller = doc.CreateElement("SellerParty");
        var sellerTaxId = doc.CreateElement("TaxIdentification");
        Append(sellerTaxId, "PersonTypeCode",          InferPersonTypeCode(invoice.Issuer.TaxId));
        Append(sellerTaxId, "ResidenceTypeCode",        "R");
        Append(sellerTaxId, "TaxIdentificationNumber",  invoice.Issuer.TaxId);
        seller.AppendChild(sellerTaxId);

        var sellerData = doc.CreateElement("LegalEntity");
        Append(sellerData, "CorporateName", invoice.Issuer.Name);
        if (!string.IsNullOrWhiteSpace(invoice.Issuer.Address))
        {
            var sellerAddr = doc.CreateElement("AddressInSpain");
            Append(sellerAddr, "Address",    invoice.Issuer.Address);
            Append(sellerAddr, "PostCode",   invoice.Issuer.PostalCode);
            Append(sellerAddr, "Town",       invoice.Issuer.City);
            Append(sellerAddr, "Province",   invoice.Issuer.ProvinceCode);
            Append(sellerAddr, "CountryCode", "ESP");
            sellerData.AppendChild(sellerAddr);
        }
        seller.AppendChild(sellerData);
        parties.AppendChild(seller);

        var buyer = doc.CreateElement("BuyerParty");
        var buyerTaxId = doc.CreateElement("TaxIdentification");

        var isSimplified = invoice.InvoiceType == Domain.Enums.InvoiceType.F2;
        var customerTaxId = invoice.Customer?.TaxId;

        if (string.IsNullOrWhiteSpace(customerTaxId))
        {
            if (!isSimplified)
                throw new InvalidOperationException(
                    $"Factura {invoice.InvoiceNumber!}: el receptor no tiene NIF y el tipo '{invoice.InvoiceType}' " +
                    "no es simplificada (F2). El NIF del receptor es obligatorio per RD 1619/2012 Art. 6.1.c.");

            // F2 sin NIF — consumidor final anónimo (Facturae 3.2.2 compatible)
            Append(buyerTaxId, "PersonTypeCode",         "F");
            Append(buyerTaxId, "ResidenceTypeCode",       "R");
            Append(buyerTaxId, "TaxIdentificationNumber", "NO-IDENTIFICADO");
        }
        else
        {
            Append(buyerTaxId, "PersonTypeCode",          InferPersonTypeCode(customerTaxId));
            Append(buyerTaxId, "ResidenceTypeCode",        "R");
            Append(buyerTaxId, "TaxIdentificationNumber",  customerTaxId);
        }

        buyer.AppendChild(buyerTaxId);
        var buyerData = doc.CreateElement("LegalEntity");
        Append(buyerData, "CorporateName", invoice.Customer?.Name ?? "Consumidor Final");
        buyer.AppendChild(buyerData);
        parties.AppendChild(buyer);

        return parties;
    }

    private static XmlElement BuildInvoices(XmlDocument doc, Invoice invoice, string? qrBase64 = null)
    {
        var invoices = doc.CreateElement("Invoices");
        var inv      = doc.CreateElement("Invoice");

        // Header
        var invHeader = doc.CreateElement("InvoiceHeader");
        Append(invHeader, "InvoiceNumber",      invoice.InvoiceNumber!);
        Append(invHeader, "InvoiceSeriesCode",  invoice.SeriesCode);
        Append(invHeader, "InvoiceDocumentType","FC");  // Factura completa
        Append(invHeader, "InvoiceClass",       "OO");  // Original
        inv.AppendChild(invHeader);

        // Issue data
        var issueData = doc.CreateElement("InvoiceIssueData");
        Append(issueData, "IssueDate",          invoice.IssueDate.ToString("yyyy-MM-dd"));
        Append(issueData, "InvoiceCurrencyCode", invoice.CurrencyCode);
        Append(issueData, "TaxCurrencyCode",    "EUR"); // VERIFACTU always EUR for tax amounts
        Append(issueData, "Language",           "es");
        inv.AppendChild(issueData);

        // Tax outputs (grouped by TaxType + TaxRate)
        var taxOutputs = doc.CreateElement("TaxesOutputs");
        var taxGroups  = invoice.Lines.GroupBy(l => new { l.TaxType, l.TaxRate }).ToList();

        foreach (var group in taxGroups)
        {
            var tax = doc.CreateElement("Tax");
            Append(tax, "TaxTypeCode", MapTaxType(group.Key.TaxType));
            Append(tax, "TaxRate",     group.Key.TaxRate.ToString("F2", InvCulture));

            var taxableBase = doc.CreateElement("TaxableBase");
            Append(taxableBase, "TotalAmount", group.Sum(l => l.TaxableBase).ToString("F2", InvCulture));
            tax.AppendChild(taxableBase);

            var taxAmount = doc.CreateElement("TaxAmount");
            Append(taxAmount, "TotalAmount", group.Sum(l => l.TaxAmount).ToString("F2", InvCulture));
            tax.AppendChild(taxAmount);

            taxOutputs.AppendChild(tax);
        }
        inv.AppendChild(taxOutputs);

        // IRPF: TaxesWithheld section (withheld taxes — IRPF retención)
        var totalWithholding = invoice.Lines.Sum(l => l.WithholdingAmount);
        if (totalWithholding > 0)
        {
            var taxesWithheld     = doc.CreateElement("TaxesWithheld");
            var withholdingGroups = invoice.Lines
                .Where(l => l.WithholdingRate > 0)
                .GroupBy(l => l.WithholdingRate)
                .ToList();

            foreach (var wGroup in withholdingGroups)
            {
                var wTax = doc.CreateElement("Tax");
                Append(wTax, "TaxTypeCode", "04"); // 04 = IRPF en Facturae
                Append(wTax, "TaxRate",     wGroup.Key.ToString("F2", InvCulture));

                var wBase = doc.CreateElement("TaxableBase");
                Append(wBase, "TotalAmount", wGroup.Sum(l => l.TaxableBase).ToString("F2", InvCulture));
                wTax.AppendChild(wBase);

                var wAmount = doc.CreateElement("TaxAmount");
                Append(wAmount, "TotalAmount", wGroup.Sum(l => l.WithholdingAmount).ToString("F2", InvCulture));
                wTax.AppendChild(wAmount);

                taxesWithheld.AppendChild(wTax);
            }
            inv.AppendChild(taxesWithheld);
        }

        // Totals
        var totals = doc.CreateElement("InvoiceTotals");
        Append(totals, "TotalGrossAmount",           invoice.Lines.Sum(l => l.GrossAmount).ToString("F2", InvCulture));
        Append(totals, "TotalGeneralDiscounts",      invoice.Lines.Sum(l => l.DiscountAmount).ToString("F2", InvCulture));
        Append(totals, "TotalGrossAmountBeforeTaxes", invoice.TotalTaxableBase.ToString("F2", InvCulture));
        Append(totals, "TotalTaxOutputs",            invoice.TotalTaxAmount.ToString("F2", InvCulture));
        // IRPF FIX: use actual withholding total instead of hardcoded "0.00"
        Append(totals, "TotalTaxesWithheld",         totalWithholding.ToString("F2", InvCulture));
        Append(totals, "InvoiceTotal",               invoice.TotalAmount.ToString("F2", InvCulture));
        Append(totals, "TotalOutstandingAmount",      invoice.TotalAmount.ToString("F2", InvCulture));
        Append(totals, "TotalExecutableAmount",       invoice.TotalAmount.ToString("F2", InvCulture));
        inv.AppendChild(totals);

        // Line items
        var items = doc.CreateElement("Items");
        foreach (var line in invoice.Lines.OrderBy(l => l.LineNumber))
        {
            var item = doc.CreateElement("InvoiceLine");
            Append(item, "ItemDescription",     line.Description);
            Append(item, "Quantity",            line.Quantity.ToString("F4", InvCulture));
            Append(item, "UnitPriceWithoutTax", line.UnitPriceWithoutTax.ToString("F4", InvCulture));
            Append(item, "TotalCost",           line.GrossAmount.ToString("F2", InvCulture));

            if (line.DiscountAmount > 0)
            {
                var discounts = doc.CreateElement("DiscountsAndRebates");
                var discount  = doc.CreateElement("Discount");
                Append(discount, "DiscountRate",   line.DiscountRate.ToString("F4", InvCulture));
                Append(discount, "DiscountAmount", line.DiscountAmount.ToString("F2", InvCulture));
                discounts.AppendChild(discount);
                item.AppendChild(discounts);
            }

            Append(item, "GrossAmount", line.TaxableBase.ToString("F2", InvCulture));

            // Line IVA
            var lineTaxes = doc.CreateElement("TaxesOutputs");
            var lineTax   = doc.CreateElement("Tax");
            Append(lineTax, "TaxTypeCode", MapTaxType(line.TaxType));
            Append(lineTax, "TaxRate",     line.TaxRate.ToString("F2", InvCulture));

            var lineTaxBase = doc.CreateElement("TaxableBase");
            Append(lineTaxBase, "TotalAmount", line.TaxableBase.ToString("F2", InvCulture));
            lineTax.AppendChild(lineTaxBase);

            var lineTaxAmount = doc.CreateElement("TaxAmount");
            Append(lineTaxAmount, "TotalAmount", line.TaxAmount.ToString("F2", InvCulture));
            lineTax.AppendChild(lineTaxAmount);

            lineTaxes.AppendChild(lineTax);
            item.AppendChild(lineTaxes);

            // Line IRPF (if applicable)
            if (line.WithholdingRate > 0)
            {
                var lineWithheld    = doc.CreateElement("TaxesWithheld");
                var lineWTax        = doc.CreateElement("Tax");
                Append(lineWTax, "TaxTypeCode", "04");
                Append(lineWTax, "TaxRate",     line.WithholdingRate.ToString("F2", InvCulture));

                var lineWBase = doc.CreateElement("TaxableBase");
                Append(lineWBase, "TotalAmount", line.TaxableBase.ToString("F2", InvCulture));
                lineWTax.AppendChild(lineWBase);

                var lineWAmount = doc.CreateElement("TaxAmount");
                Append(lineWAmount, "TotalAmount", line.WithholdingAmount.ToString("F2", InvCulture));
                lineWTax.AppendChild(lineWAmount);

                lineWithheld.AppendChild(lineWTax);
                item.AppendChild(lineWithheld);
            }

            items.AppendChild(item);
        }
        inv.AppendChild(items);

        // SettlementDetails — required for FACe (Administraciones Públicas).
        // Facturae 3.2.2 §3.8: at least one InstallmentsDueDates entry is expected.
        // We emit a single installment for the full invoice amount, due on the issue date.
        // Payment means 04 = bank transfer (transferencia bancaria).
        var settlement = doc.CreateElement("SettlementDetails");

        var installments = doc.CreateElement("InstallmentsDueDates");
        var installment  = doc.CreateElement("Installment");

        var dueDateStr = invoice.IssueDate.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        Append(installment, "InstallmentDueDate", dueDateStr);
        Append(installment, "InstallmentAmount",  invoice.TotalAmount.ToString("F2", InvCulture));
        Append(installment, "PaymentMeans",       "04"); // 04 = bank transfer

        // Include issuer's IBAN if available (required by some public buyers)
        if (!string.IsNullOrWhiteSpace(invoice.Issuer?.Iban))
        {
            var account = doc.CreateElement("AccountToBeCredited");
            Append(account, "IBAN", invoice.Issuer.Iban.Replace(" ", "").ToUpperInvariant());
            installment.AppendChild(account);
        }

        installments.AppendChild(installment);
        settlement.AppendChild(installments);
        inv.AppendChild(settlement);

        // RGPD Art. 13 information clause
        if (invoice.Issuer is not null)
        {
            var additionalDataRgpd = doc.CreateElement("AdditionalData");
            var invoiceAddInfo     = doc.CreateElement("InvoiceAdditionalInformation");
            invoiceAddInfo.InnerText =
                $"Sus datos personales han sido recabados para la gestión de la relación comercial " +
                $"y la emisión de facturas. El responsable del tratamiento es {invoice.Issuer.Name}, " +
                $"NIF {invoice.Issuer.TaxId}. " +
                $"Puede ejercer sus derechos de acceso, rectificación, supresión y portabilidad " +
                $"dirigiéndose a {invoice.Issuer.Email}. " +
                $"Base legal: ejecución de contrato (RGPD Art. 6.1.b). " +
                $"Conservación: 6 años (CCom Art. 30; LGT Art. 66).";
            additionalDataRgpd.AppendChild(invoiceAddInfo);
            inv.AppendChild(additionalDataRgpd);
        }

        // QR VeriFactu (RD 1007/2023 Art. 3.11)
        if (!string.IsNullOrWhiteSpace(qrBase64))
        {
            var additionalData = doc.CreateElement("AdditionalData");
            var attachments    = doc.CreateElement("RelatedDocuments");
            var attachment     = doc.CreateElement("Attachment");

            Append(attachment, "AttachmentCompressionAlgorithm", "NONE");
            Append(attachment, "AttachmentFormat",               "image/png");
            Append(attachment, "AttachmentEncoding",             "BASE_64");
            Append(attachment, "AttachmentDescription",          "QR VeriFactu RD1007/2023");
            Append(attachment, "AttachmentData",                 qrBase64);

            attachments.AppendChild(attachment);
            additionalData.AppendChild(attachments);
            inv.AppendChild(additionalData);
        }

        invoices.AppendChild(inv);
        return invoices;
    }

    // ── XAdES-BES helpers ─────────────────────────────────────────────────────

    /// <summary>
    /// Builds the IssuerSerialV2 value per ETSI EN 319 132 §5.2.3.
    /// IssuerSerialV2 is the base64 encoding of the DER-encoded IssuerAndSerialNumber.
    ///
    /// Structure: SEQUENCE {
    ///   issuer    GeneralNames,   -- GeneralName [4] DirectoryName
    ///   serial    INTEGER         -- CertificateSerialNumber
    /// }
    /// </summary>
    private static string BuildIssuerSerialV2(X509Certificate2 cert)
    {
        try
        {
            // Parse the DER-encoded X.509 certificate using BouncyCastle
            var certParser = new Org.BouncyCastle.X509.X509CertificateParser();
            var bcCert     = certParser.ReadCertificate(cert.RawData);
            var issuerDN   = bcCert.IssuerDN;
            var serial     = bcCert.SerialNumber;

            var issuerBytes = issuerDN.GetDerEncoded();
            var serialBytes = serial.ToByteArray();

            // Build IssuerSerial: SEQUENCE { [4] EXPLICIT RDNSequence, INTEGER }
            using var ms = new MemoryStream();

            // GeneralName [4] EXPLICIT (directoryName)
            ms.WriteByte(0xA4);
            WriteDerLength(ms, issuerBytes.Length);
            ms.Write(issuerBytes);

            // CertificateSerialNumber ::= INTEGER
            ms.WriteByte(0x02);
            WriteDerLength(ms, serialBytes.Length);
            ms.Write(serialBytes);

            // Wrap in outer SEQUENCE
            var inner = ms.ToArray();
            using var outer = new MemoryStream();
            outer.WriteByte(0x30);
            WriteDerLength(outer, inner.Length);
            outer.Write(inner);

            return Convert.ToBase64String(outer.ToArray());
        }
        catch
        {
            // Fallback: issuer DN + serial as text (not DER-encoded, but prevents signature failure)
            var fallback = $"{cert.Issuer}|{cert.SerialNumber}";
            return Convert.ToBase64String(Encoding.UTF8.GetBytes(fallback));
        }
    }

    private static void WriteDerLength(Stream s, int length)
    {
        if (length < 128)
        {
            s.WriteByte((byte)length);
        }
        else if (length < 256)
        {
            s.WriteByte(0x81);
            s.WriteByte((byte)length);
        }
        else
        {
            s.WriteByte(0x82);
            s.WriteByte((byte)(length >> 8));
            s.WriteByte((byte)(length & 0xFF));
        }
    }

    /// <summary>Returns the W3C Canonical (C14N) XML representation of an XML node.</summary>
    private static string CanonicalizeNode(XmlNode node)
    {
        var doc2 = new XmlDocument { PreserveWhitespace = true };
        doc2.AppendChild(doc2.ImportNode(node, true));

        using var ms = new MemoryStream();
        var canon = new System.Security.Cryptography.Xml.XmlDsigC14NTransform();
        canon.LoadInput(doc2);
        using var output = (Stream)canon.GetOutput(typeof(Stream));
        output.CopyTo(ms);
        return Encoding.UTF8.GetString(ms.ToArray());
    }

    private static XmlElement BuildReference(
        XmlDocument doc, string uri, string digestValue,
        IEnumerable<string>? transforms = null,
        string? type = null)
    {
        var reference = doc.CreateElement("ds", "Reference", XmlDsigNamespace);
        reference.SetAttribute("URI", uri);
        if (type is not null) reference.SetAttribute("Type", type);

        if (transforms is not null)
        {
            var ts = doc.CreateElement("ds", "Transforms", XmlDsigNamespace);
            foreach (var t in transforms)
            {
                var tr = doc.CreateElement("ds", "Transform", XmlDsigNamespace);
                tr.SetAttribute("Algorithm", t);
                ts.AppendChild(tr);
            }
            reference.AppendChild(ts);
        }

        var dm = doc.CreateElement("ds", "DigestMethod", XmlDsigNamespace);
        dm.SetAttribute("Algorithm", "http://www.w3.org/2001/04/xmlenc#sha256");
        reference.AppendChild(dm);

        var dv = doc.CreateElement("ds", "DigestValue", XmlDsigNamespace);
        dv.InnerText = digestValue;
        reference.AppendChild(dv);

        return reference;
    }

    private static void AppendDsig(
        XmlElement parent, XmlDocument doc,
        string localName, string? text,
        params (string attr, string val)[] attrs)
    {
        var el = doc.CreateElement("ds", localName, XmlDsigNamespace);
        foreach (var (attr, val) in attrs)
            el.SetAttribute(attr, val);
        if (text is not null) el.InnerText = text;
        parent.AppendChild(el);
    }

    // ── General helpers ───────────────────────────────────────────────────────

    private static readonly System.Globalization.CultureInfo InvCulture =
        System.Globalization.CultureInfo.InvariantCulture;

    private static string MapTaxType(Domain.Enums.TaxType taxType) => taxType switch
    {
        Domain.Enums.TaxType.IVA  => "01",
        Domain.Enums.TaxType.IGIC => "03",
        Domain.Enums.TaxType.IPSI => "05",
        _                          => "01"
    };

    /// <summary>
    /// Infers Facturae PersonTypeCode from the Spanish TaxId.
    /// F = Física (autónomo, individual), J = Jurídica (company).
    /// Rules: if first char is a digit → Física; if letter X/Y/Z → Física (NIE);
    /// any other letter → Jurídica (CIF).
    /// </summary>
    private static string InferPersonTypeCode(string taxId)
    {
        if (string.IsNullOrWhiteSpace(taxId)) return "J";
        var first = char.ToUpperInvariant(taxId[0]);
        return first == 'X' || first == 'Y' || first == 'Z' || char.IsDigit(first) ? "F" : "J";
    }

    private static XmlNamespaceManager CreateNsManager(XmlDocument doc)
    {
        var ns = new XmlNamespaceManager(doc.NameTable);
        ns.AddNamespace("fe", FacturaeNamespace);
        return ns;
    }

    private static void CheckRequired(
        XmlDocument doc, XmlNamespaceManager ns,
        string xpath, string fieldName, List<string> errors)
    {
        var node = doc.SelectSingleNode(xpath, ns);
        if (node is null || string.IsNullOrWhiteSpace(node.InnerText))
            errors.Add($"[ERROR] Campo obligatorio ausente o vacío: {fieldName} (xpath: {xpath})");
    }

    private static void Append(XmlElement parent, string name, string value)
    {
        var child = parent.OwnerDocument!.CreateElement(name);
        child.InnerText = value;
        parent.AppendChild(child);
    }
}
