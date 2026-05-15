using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

/// <summary>
/// Public (unauthenticated) endpoints for Free-tier document generation.
/// All operations are stateless — no data is persisted.
/// Rate limited per IP to prevent abuse.
/// </summary>
[ApiController]
[Route("api/v1/public")]
[AllowAnonymous]
[Produces("application/json")]
public sealed class PublicController : ControllerBase
{
    private readonly IGuestDocumentService _documents;

    public PublicController(IGuestDocumentService documents)
        => _documents = documents;

    /// <summary>
    /// Generates a PDF + Facturae XML invoice from manually-provided data.
    /// No authentication, no persistence. Ideal for the Free tier quick-invoice flow.
    /// The generated document is NOT registered in VeriFactu — it has no fiscal hash chain.
    /// </summary>
    [HttpPost("invoice/generate")]
    [EnableRateLimiting("guest")]
    [SwaggerOperation(Summary = "Generate invoice PDF + XML (no auth, no persistence)")]
    [ProducesResponseType(typeof(GuestDocumentResult), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    public async Task<IActionResult> Generate(
        [FromBody] GuestInvoiceRequest request,
        CancellationToken ct)
    {
        // Basic validation
        var errors = ValidateRequest(request);
        if (errors.Count > 0)
            return BadRequest(new { errors });

        var result = await _documents.GenerateAsync(request, ct);
        return Ok(result);
    }

    // ── Validation ────────────────────────────────────────────────────────────

    private static List<string> ValidateRequest(GuestInvoiceRequest req)
    {
        var errors = new List<string>();

        if (string.IsNullOrWhiteSpace(req.InvoiceNumber))
            errors.Add("invoiceNumber es obligatorio.");
        else if (req.InvoiceNumber.Length > 20)
            errors.Add("invoiceNumber no puede superar 20 caracteres.");

        if (string.IsNullOrWhiteSpace(req.SeriesCode))
            errors.Add("seriesCode es obligatorio.");

        if (req.IssueDate == default)
            errors.Add("issueDate es obligatorio.");

        if (string.IsNullOrWhiteSpace(req.Issuer?.TaxId))
            errors.Add("issuer.taxId es obligatorio.");

        if (string.IsNullOrWhiteSpace(req.Issuer?.Name))
            errors.Add("issuer.name es obligatorio.");

        if (string.IsNullOrWhiteSpace(req.Issuer?.Address))
            errors.Add("issuer.address es obligatorio.");

        if (string.IsNullOrWhiteSpace(req.Issuer?.PostalCode))
            errors.Add("issuer.postalCode es obligatorio.");

        if (string.IsNullOrWhiteSpace(req.Issuer?.City))
            errors.Add("issuer.city es obligatorio.");

        if (string.IsNullOrWhiteSpace(req.Issuer?.ProvinceCode))
            errors.Add("issuer.provinceCode es obligatorio.");

        if (string.IsNullOrWhiteSpace(req.Customer?.Name))
            errors.Add("customer.name es obligatorio.");

        // F1 requires customer TaxId
        if (req.InvoiceType == InvoiceType.F1 && string.IsNullOrWhiteSpace(req.Customer?.TaxId))
            errors.Add("customer.taxId es obligatorio para facturas completas (F1). Usa tipo F2 para simplificadas.");

        if (req.Lines is null || req.Lines.Count == 0)
            errors.Add("Debe incluir al menos una línea.");
        else
        {
            for (var i = 0; i < req.Lines.Count; i++)
            {
                var l = req.Lines[i];
                if (string.IsNullOrWhiteSpace(l.Description))
                    errors.Add($"Línea {i + 1}: description es obligatorio.");
                if (l.Quantity <= 0)
                    errors.Add($"Línea {i + 1}: quantity debe ser mayor que 0.");
                if (l.UnitPriceWithoutTax < 0)
                    errors.Add($"Línea {i + 1}: unitPriceWithoutTax no puede ser negativo.");
                if (l.TaxRate is < 0 or > 100)
                    errors.Add($"Línea {i + 1}: taxRate debe estar entre 0 y 100.");
                if (l.DiscountRate is < 0 or > 100)
                    errors.Add($"Línea {i + 1}: discountRate debe estar entre 0 y 100.");
                if (l.WithholdingRate is < 0 or > 100)
                    errors.Add($"Línea {i + 1}: withholdingRate debe estar entre 0 y 100.");
            }
        }

        // Logo size guard — frontend compresses to JPEG ~800px before sending,
        // so a 50MB original becomes well under 200KB. Cap at 5MB post-compression (base64 ≈ ×1.37).
        if (!string.IsNullOrWhiteSpace(req.LogoBase64) && req.LogoBase64.Length > 7_000_000)
            errors.Add("El logo no puede superar 5 MB tras la compresión.");

        return errors;
    }
}
