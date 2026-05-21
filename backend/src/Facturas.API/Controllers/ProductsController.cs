using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/products")]
[Authorize]
[EnableRateLimiting("api")]
[Produces("application/json")]
public sealed class ProductsController : ControllerBase
{
    private readonly IProductRepository _products;
    private readonly IUnitOfWork        _uow;

    public ProductsController(IProductRepository products, IUnitOfWork uow)
    {
        _products = products;
        _uow      = uow;
    }

    // ── List ──────────────────────────────────────────────────────────────────

    [HttpGet]
    [SwaggerOperation(Summary = "List active products for an issuer (with optional full-text search + optional pagination)")]
    [ProducesResponseType(typeof(IReadOnlyList<ProductResponseDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> List(
        [FromQuery] Guid    issuerId,
        [FromQuery] string? search   = null,
        [FromQuery] int?    page     = null,
        [FromQuery] int?    pageSize = null,
        CancellationToken   ct       = default)
    {
        var callerTenantId = User.FindFirst("tenantId")?.Value;
        if (!Guid.TryParse(callerTenantId, out var callerId) || callerId != issuerId)
            return Forbid();

        if (page.HasValue && pageSize.HasValue)
        {
            var p  = Math.Max(1, page.Value);
            var ps = Math.Clamp(pageSize.Value, 1, 200);
            var (items, total) = await _products.GetPagedAsync(issuerId, search, p, ps, ct);
            return Ok(new PagedResult<ProductResponseDto>(
                items.Select(MapToDto).ToList(), total, p, ps));
        }

        var list = await _products.GetByIssuerAsync(issuerId, search, ct);
        return Ok(list.Select(MapToDto));
    }

    // ── Get by ID ─────────────────────────────────────────────────────────────

    [HttpGet("{id:guid}")]
    [SwaggerOperation(Summary = "Get product by ID")]
    [ProducesResponseType(typeof(ProductResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var product = await _products.GetByIdAsync(id, ct);
        if (product is null) return NotFound();

        // Enforce tenant isolation even for direct ID lookups.
        var callerTenantId = User.FindFirst("tenantId")?.Value;
        if (!Guid.TryParse(callerTenantId, out var callerId) || callerId != product.IssuerId)
            return Forbid();

        return Ok(MapToDto(product));
    }

    // ── Create ────────────────────────────────────────────────────────────────

    [HttpPost]
    [SwaggerOperation(Summary = "Create a new product in the issuer's catalog")]
    [ProducesResponseType(typeof(ProductResponseDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> Create([FromBody] CreateProductDto dto, CancellationToken ct)
    {
        var callerTenantId = User.FindFirst("tenantId")?.Value;
        if (!Guid.TryParse(callerTenantId, out var callerId) || callerId != dto.IssuerId)
            return Forbid();

        if (!TryParseTaxType(dto.TaxType, out var taxType))
            return BadRequest(new { error = "TaxType inválido. Valores permitidos: IVA, IGIC, IPSI." });

        try
        {
            var product = Product.Create(
                issuerId:     dto.IssuerId,
                name:         dto.Name,
                unitPrice:    dto.UnitPrice,
                unit:         dto.Unit ?? "Unidad",
                taxType:      taxType,
                taxRate:      dto.TaxRate,
                discountRate: dto.DiscountRate,
                description:  dto.Description,
                sku:          dto.Sku);

            await _products.AddAsync(product, ct);
            await _uow.SaveChangesAsync(ct);

            return CreatedAtAction(nameof(GetById), new { id = product.Id }, MapToDto(product));
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    // ── Update ────────────────────────────────────────────────────────────────

    [HttpPut("{id:guid}")]
    [SwaggerOperation(Summary = "Update a product")]
    [ProducesResponseType(typeof(ProductResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] UpdateProductDto dto,
        CancellationToken ct)
    {
        var product = await _products.GetByIdAsync(id, ct);
        if (product is null) return NotFound();

        var callerTenantId = User.FindFirst("tenantId")?.Value;
        if (!Guid.TryParse(callerTenantId, out var callerId) || callerId != product.IssuerId)
            return Forbid();

        if (!TryParseTaxType(dto.TaxType, out var taxType))
            return BadRequest(new { error = "TaxType inválido. Valores permitidos: IVA, IGIC, IPSI." });

        try
        {
            product.Update(
                name:         dto.Name,
                unitPrice:    dto.UnitPrice,
                unit:         dto.Unit ?? "Unidad",
                taxType:      taxType,
                taxRate:      dto.TaxRate,
                discountRate: dto.DiscountRate,
                description:  dto.Description,
                sku:          dto.Sku);

            await _uow.SaveChangesAsync(ct);
            return Ok(MapToDto(product));
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    // ── Delete (soft) ─────────────────────────────────────────────────────────

    [HttpDelete("{id:guid}")]
    [SwaggerOperation(Summary = "Deactivate (soft-delete) a product")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var callerTenantId = User.FindFirst("tenantId")?.Value;
        if (!Guid.TryParse(callerTenantId, out var callerId)) return Unauthorized();

        var found = await _products.DeactivateAsync(id, callerId, ct);
        if (!found) return NotFound();

        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static bool TryParseTaxType(string? raw, out TaxType result)
    {
        result = TaxType.IVA;
        if (string.IsNullOrWhiteSpace(raw)) return true; // default to IVA
        return Enum.TryParse(raw, ignoreCase: true, out result);
    }

    private static ProductResponseDto MapToDto(Product p) => new(
        p.Id,
        p.IssuerId,
        p.Name,
        p.Description,
        p.Sku,
        p.UnitPrice,
        p.Unit,
        p.TaxType.ToString(),
        p.TaxRate,
        p.DiscountRate,
        p.IsActive,
        p.CreatedAt);
}

// ── DTOs ──────────────────────────────────────────────────────────────────────

public record CreateProductDto(
    Guid     IssuerId,
    string   Name,
    decimal  UnitPrice    = 0m,
    string?  Unit         = "Unidad",
    /// <summary>"IVA" | "IGIC" | "IPSI" — defaults to IVA when omitted.</summary>
    string?  TaxType      = "IVA",
    decimal  TaxRate      = 21m,
    decimal  DiscountRate = 0m,
    string?  Description  = null,
    string?  Sku          = null);

public record UpdateProductDto(
    string   Name,
    decimal  UnitPrice,
    string?  Unit         = "Unidad",
    string?  TaxType      = "IVA",
    decimal  TaxRate      = 21m,
    decimal  DiscountRate = 0m,
    string?  Description  = null,
    string?  Sku          = null);

public record ProductResponseDto(
    Guid           Id,
    Guid           IssuerId,
    string         Name,
    string?        Description,
    string?        Sku,
    decimal        UnitPrice,
    string         Unit,
    string         TaxType,
    decimal        TaxRate,
    decimal        DiscountRate,
    bool           IsActive,
    DateTimeOffset CreatedAt);
