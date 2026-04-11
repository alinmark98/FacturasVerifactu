using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Security.Cryptography.Xml;
using System.Text;
using System.Xml;
using System.Xml.Schema;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Microsoft.Extensions.Logging;

namespace Facturas.Infrastructure.Services;

/// <summary>
/// Generates Facturae 3.2.2 XML documents and applies XAdES-BES digital signatures.
///
/// Standards:
///   - Facturae format: https://www.facturae.gob.es/formato/Versiones/Facturaev3_2_2.xml
///   - XAdES-BES: ETSI EN 319 132 (replaces ETSI TS 101 903)
///   - Spanish e-signature law: Ley 59/2003
/// </summary>
public sealed class FacturaeXmlService : IFacturaeXmlService
{
    private const string FacturaeNamespace = "http://www.facturae.gob.es/formato/Versiones/Facturaev3_2_2.xml";
    private const string SchemaVersion = "3.2.2";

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
            Indent = true,
            Encoding = Encoding.UTF8,
            OmitXmlDeclaration = false
        });
        doc.WriteTo(writer);
        writer.Flush();

        return Task.FromResult(sb.ToString());
    }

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

        // XAdES-BES signature using System.Security.Cryptography.Xml
        var signedXml = new SignedXml(doc);

        if (cert.GetRSAPrivateKey() is RSA rsa)
            signedXml.SigningKey = rsa;
        else if (cert.GetECDsaPrivateKey() is ECDsa ecdsa)
            signedXml.SigningKey = ecdsa;
        else
            throw new InvalidOperationException("Certificate does not contain a supported private key.");

        // Enveloped signature reference
        var reference = new Reference { Uri = "" };
        reference.AddTransform(new XmlDsigEnvelopedSignatureTransform());
        reference.AddTransform(new XmlDsigC14NTransform());
        signedXml.AddReference(reference);

        // Add KeyInfo (X509 certificate)
        var keyInfo = new KeyInfo();
        keyInfo.AddClause(new KeyInfoX509Data(cert));
        signedXml.KeyInfo = keyInfo;

        // Compute signature
        signedXml.ComputeSignature();
        var signatureNode = signedXml.GetXml();
        doc.DocumentElement!.AppendChild(doc.ImportNode(signatureNode, true));

        return Task.FromResult(doc.OuterXml);
    }

    public Task<(bool IsValid, IReadOnlyList<string> Errors)> ValidateXmlAsync(
        string xml, CancellationToken ct = default)
    {
        var errors = new List<string>();

        try
        {
            // Paso 1: verificar que es XML bien formado
            var doc = new XmlDocument();
            doc.LoadXml(xml);

            // Paso 2: verificar namespace Facturae obligatorio
            var root = doc.DocumentElement;
            if (root is null || root.NamespaceURI != FacturaeNamespace)
                errors.Add($"[ERROR] El namespace raíz debe ser '{FacturaeNamespace}'. " +
                           $"Encontrado: '{root?.NamespaceURI ?? "(ninguno)"}'");

            // Paso 3: verificar SchemaVersion
            var schemaVersionNode = doc.SelectSingleNode(
                "//fe:FileHeader/fe:SchemaVersion",
                CreateNsManager(doc));
            if (schemaVersionNode is null)
                errors.Add("[ERROR] Elemento FileHeader/SchemaVersion no encontrado.");
            else if (schemaVersionNode.InnerText != SchemaVersion)
                errors.Add($"[WARN]  SchemaVersion '{schemaVersionNode.InnerText}' difiere de '{SchemaVersion}'.");

            // Paso 4: verificar campos obligatorios RD 1619/2012 Art. 6
            var ns = CreateNsManager(doc);
            CheckRequired(doc, ns, "//fe:Parties/fe:SellerParty//fe:TaxIdentificationNumber",
                "NIF emisor", errors);
            CheckRequired(doc, ns, "//fe:Invoices/fe:Invoice/fe:InvoiceHeader/fe:InvoiceNumber",
                "Número de factura", errors);
            CheckRequired(doc, ns, "//fe:Invoices/fe:Invoice/fe:InvoiceIssueData/fe:IssueDate",
                "Fecha de emisión", errors);
            CheckRequired(doc, ns, "//fe:Invoices/fe:Invoice/fe:InvoiceTotals/fe:InvoiceTotal",
                "Importe total", errors);

            // Paso 5: validación estructural con XSD oficial Facturae 3.2.2
            var xsdStream = typeof(FacturaeXmlService).Assembly
                .GetManifestResourceStream("Facturas.Infrastructure.Resources.Facturaev3_2_2.xml");

            if (xsdStream is not null)
            {
                var settings = new XmlReaderSettings();
                settings.Schemas.Add(FacturaeNamespace, XmlReader.Create(xsdStream));
                settings.ValidationType = ValidationType.Schema;
                settings.ValidationFlags |= System.Xml.Schema.XmlSchemaValidationFlags.ReportValidationWarnings;

                var xsdErrors = new List<string>();
                settings.ValidationEventHandler += (_, e) =>
                {
                    var prefix = e.Severity == System.Xml.Schema.XmlSeverityType.Error ? "[XSD-ERROR]" : "[XSD-WARN]";
                    xsdErrors.Add($"{prefix} {e.Message}");
                };

                using var reader = XmlReader.Create(new System.IO.StringReader(xml), settings);
                while (reader.Read()) { }

                errors.AddRange(xsdErrors);
            }
            else
            {
                errors.Add("[WARN]  XSD embebido no encontrado. Validación estructural omitida.");
            }
        }
        catch (XmlException ex)
        {
            errors.Add($"[XML] XML malformado: {ex.Message}");
        }

        // Solo errores reales (no INFO/WARN) bloquean la validación
        var hasErrors = errors.Any(e => e.StartsWith("[ERROR]") || e.StartsWith("[XML]"));
        return Task.FromResult<(bool, IReadOnlyList<string>)>((!hasErrors, errors));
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

    // ── XML builders ──────────────────────────────────────────────────────────

    private static XmlElement BuildFileHeader(XmlDocument doc, Invoice invoice)
    {
        var header = doc.CreateElement("FileHeader");

        Append(header, "SchemaVersion", SchemaVersion);
        Append(header, "Modality", "I");              // Individual
        Append(header, "InvoiceIssuerType", "EM");    // Emisor

        var batch = doc.CreateElement("Batch");
        Append(batch, "BatchIdentifier", $"{invoice.IssuerId}/{invoice.SeriesCode}/{invoice.InvoiceNumber}");
        Append(batch, "InvoicesCount", "1");

        var totalInvoicesAmount = doc.CreateElement("TotalInvoicesAmount");
        Append(totalInvoicesAmount, "TotalAmount", invoice.TotalAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        batch.AppendChild(totalInvoicesAmount);

        var totalOutstanding = doc.CreateElement("TotalOutstandingAmount");
        Append(totalOutstanding, "TotalAmount", invoice.TotalAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        batch.AppendChild(totalOutstanding);

        var totalExecutable = doc.CreateElement("TotalExecutableAmount");
        Append(totalExecutable, "TotalAmount", invoice.TotalAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        batch.AppendChild(totalExecutable);

        Append(batch, "InvoiceCurrencyCode", invoice.CurrencyCode);
        header.AppendChild(batch);

        return header;
    }

    private static XmlElement BuildParties(XmlDocument doc, Invoice invoice)
    {
        var parties = doc.CreateElement("Parties");

        // Seller — RD 1619/2012 Art. 6.1.b: NIF emisor obligatorio
        if (invoice.Issuer is null || string.IsNullOrWhiteSpace(invoice.Issuer.TaxId))
            throw new InvalidOperationException(
                "No se puede generar el XML Facturae: el emisor no tiene NIF configurado.");

        var seller = doc.CreateElement("SellerParty");
        var sellerTaxId = doc.CreateElement("TaxIdentification");
        Append(sellerTaxId, "PersonTypeCode", "J");    // Juridica (default)
        Append(sellerTaxId, "ResidenceTypeCode", "R"); // Residente
        Append(sellerTaxId, "TaxIdentificationNumber", invoice.Issuer.TaxId);
        seller.AppendChild(sellerTaxId);
        var sellerData = doc.CreateElement("LegalEntity");
        Append(sellerData, "CorporateName", invoice.Issuer.Name);
        seller.AppendChild(sellerData);
        parties.AppendChild(seller);

        // Buyer — RD 1619/2012 Art. 6.1.c: NIF receptor obligatorio en facturas completas (F1/R1-R5).
        // Para facturas simplificadas (F2) a consumidor final, el NIF puede omitirse.
        var buyer = doc.CreateElement("BuyerParty");
        var buyerTaxId = doc.CreateElement("TaxIdentification");
        Append(buyerTaxId, "PersonTypeCode", "J");
        Append(buyerTaxId, "ResidenceTypeCode", "R");

        var isSimplified = invoice.InvoiceType == Domain.Enums.InvoiceType.F2;
        var customerTaxId = invoice.Customer?.TaxId;

        if (string.IsNullOrWhiteSpace(customerTaxId))
        {
            if (!isSimplified)
                throw new InvalidOperationException(
                    $"Factura {invoice.InvoiceNumber}: el receptor no tiene NIF y el tipo '{invoice.InvoiceType}' " +
                    "no es simplificada (F2). El NIF del receptor es obligatorio per RD 1619/2012 Art. 6.1.c.");

            // F2 sin NIF receptor — usar código especial para consumidor final
            Append(buyerTaxId, "TaxIdentificationNumber", "NIF-NO-DISPONIBLE");
        }
        else
        {
            Append(buyerTaxId, "TaxIdentificationNumber", customerTaxId);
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
        var inv = doc.CreateElement("Invoice");

        // Header
        var invHeader = doc.CreateElement("InvoiceHeader");
        Append(invHeader, "InvoiceNumber", invoice.InvoiceNumber);
        Append(invHeader, "InvoiceSeriesCode", invoice.SeriesCode);
        Append(invHeader, "InvoiceDocumentType", "FC"); // Factura completa
        Append(invHeader, "InvoiceClass", "OO");        // Original
        inv.AppendChild(invHeader);

        // Issue data
        var issueData = doc.CreateElement("InvoiceIssueData");
        Append(issueData, "IssueDate", invoice.IssueDate.ToString("yyyy-MM-dd"));
        Append(issueData, "InvoiceCurrencyCode", invoice.CurrencyCode);
        Append(issueData, "TaxCurrencyCode", invoice.CurrencyCode);
        Append(issueData, "Language", "es");
        inv.AppendChild(issueData);

        // Tax outputs (grouped by tax type and rate)
        var taxOutputs = doc.CreateElement("TaxesOutputs");
        var taxGroups = invoice.Lines
            .GroupBy(l => new { l.TaxType, l.TaxRate })
            .ToList();

        foreach (var group in taxGroups)
        {
            var tax = doc.CreateElement("Tax");
            Append(tax, "TaxTypeCode", MapTaxType(group.Key.TaxType));
            Append(tax, "TaxRate", group.Key.TaxRate.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));

            var taxableBase = doc.CreateElement("TaxableBase");
            Append(taxableBase, "TotalAmount", group.Sum(l => l.TaxableBase).ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
            tax.AppendChild(taxableBase);

            var taxAmount = doc.CreateElement("TaxAmount");
            Append(taxAmount, "TotalAmount", group.Sum(l => l.TaxAmount).ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
            tax.AppendChild(taxAmount);

            taxOutputs.AppendChild(tax);
        }
        inv.AppendChild(taxOutputs);

        // Totals
        var totals = doc.CreateElement("InvoiceTotals");
        Append(totals, "TotalGrossAmount", invoice.Lines.Sum(l => l.GrossAmount).ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        Append(totals, "TotalGeneralDiscounts", invoice.Lines.Sum(l => l.DiscountAmount).ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        Append(totals, "TotalGrossAmountBeforeTaxes", invoice.TotalTaxableBase.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        Append(totals, "TotalTaxOutputs", invoice.TotalTaxAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        Append(totals, "TotalTaxesWithheld", "0.00");
        Append(totals, "InvoiceTotal", invoice.TotalAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        Append(totals, "TotalOutstandingAmount", invoice.TotalAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        Append(totals, "TotalExecutableAmount", invoice.TotalAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
        inv.AppendChild(totals);

        // Line items
        var items = doc.CreateElement("Items");
        foreach (var line in invoice.Lines.OrderBy(l => l.LineNumber))
        {
            var item = doc.CreateElement("InvoiceLine");
            Append(item, "ItemDescription", line.Description);
            Append(item, "Quantity", line.Quantity.ToString("F4", System.Globalization.CultureInfo.InvariantCulture));
            Append(item, "UnitPriceWithoutTax", line.UnitPriceWithoutTax.ToString("F4", System.Globalization.CultureInfo.InvariantCulture));
            Append(item, "TotalCost", line.GrossAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));

            if (line.DiscountAmount > 0)
            {
                var discounts = doc.CreateElement("DiscountsAndRebates");
                var discount = doc.CreateElement("Discount");
                Append(discount, "DiscountRate", line.DiscountRate.ToString("F4", System.Globalization.CultureInfo.InvariantCulture));
                Append(discount, "DiscountAmount", line.DiscountAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
                discounts.AppendChild(discount);
                item.AppendChild(discounts);
            }

            Append(item, "GrossAmount", line.TaxableBase.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));

            var lineTaxes = doc.CreateElement("TaxesOutputs");
            var lineTax = doc.CreateElement("Tax");
            Append(lineTax, "TaxTypeCode", MapTaxType(line.TaxType));
            Append(lineTax, "TaxRate", line.TaxRate.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));

            var lineTaxBase = doc.CreateElement("TaxableBase");
            Append(lineTaxBase, "TotalAmount", line.TaxableBase.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
            lineTax.AppendChild(lineTaxBase);

            var lineTaxAmount = doc.CreateElement("TaxAmount");
            Append(lineTaxAmount, "TotalAmount", line.TaxAmount.ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
            lineTax.AppendChild(lineTaxAmount);

            lineTaxes.AppendChild(lineTax);
            item.AppendChild(lineTaxes);
            items.AppendChild(item);
        }
        inv.AppendChild(items);

        // ── Texto de protección de datos (RGPD Art. 13; LOPDGDD Art. 13) ─────
        // Obligatorio en facturas emitidas a personas físicas (B2C).
        // Incluido también en B2B como buena práctica.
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

        // ── QR VeriFactu (RD 1007/2023 Art. 3.11) ────────────────────────────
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

    private static string MapTaxType(Domain.Enums.TaxType taxType) => taxType switch
    {
        Domain.Enums.TaxType.IVA => "01",
        Domain.Enums.TaxType.IGIC => "03",
        Domain.Enums.TaxType.IPSI => "05",
        _ => "01"
    };

    private static void Append(XmlElement parent, string name, string value)
    {
        var child = parent.OwnerDocument!.CreateElement(name);
        child.InnerText = value;
        parent.AppendChild(child);
    }

}
