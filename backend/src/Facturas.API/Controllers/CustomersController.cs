using System.Security.Claims;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/customers")]
[Authorize]
[Produces("application/json")]
public sealed class CustomersController : ControllerBase
{
    private readonly ICustomerRepository _customers;
    private readonly IUnitOfWork         _uow;

    public CustomersController(ICustomerRepository customers, IUnitOfWork uow)
    {
        _customers = customers;
        _uow       = uow;
    }

    /// <summary>Returns the authenticated user's tenant ID from the JWT claim.</summary>
    private bool TryGetTenantId(out Guid tenantId)
    {
        var raw = User.FindFirstValue("tenantId");
        return Guid.TryParse(raw, out tenantId);
    }

    [HttpPost]
    [SwaggerOperation(Summary = "Create a new customer for the authenticated tenant")]
    [ProducesResponseType(typeof(CustomerResponseDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> Create([FromBody] CreateCustomerDto dto, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Unauthorized();

        var customer = Customer.Create(
            tenantId, dto.TaxId, dto.Name,
            dto.Address      ?? "",
            dto.PostalCode   ?? "",
            dto.City         ?? "",
            dto.ProvinceCode ?? "",
            dto.Email,
            dto.TradeName, dto.Phone,
            dto.CountryCode);

        await _customers.AddAsync(customer, ct);
        await _uow.SaveChangesAsync(ct);

        return CreatedAtAction(nameof(GetById), new { id = customer.Id }, MapToDto(customer));
    }

    [HttpGet("{id:guid}")]
    [SwaggerOperation(Summary = "Get customer by ID")]
    [ProducesResponseType(typeof(CustomerResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Unauthorized();

        var customer = await _customers.GetByIdAsync(id, ct);
        if (customer is null) return NotFound();

        // IDOR guard: only the owning tenant (or SuperAdmin) may access this customer
        if (!User.IsInRole("SuperAdmin") && customer.IssuerId != tenantId)
            return NotFound(); // Return 404 instead of 403 to avoid confirming existence

        return Ok(MapToDto(customer));
    }

    [HttpGet]
    [SwaggerOperation(Summary = "List customers for the authenticated tenant (optional search + optional pagination)")]
    [ProducesResponseType(typeof(IReadOnlyList<CustomerResponseDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    public async Task<IActionResult> List(
        [FromQuery] string? search   = null,
        [FromQuery] int?    page     = null,
        [FromQuery] int?    pageSize = null,
        CancellationToken   ct       = default)
    {
        if (!TryGetTenantId(out var tenantId)) return Unauthorized();

        if (page.HasValue && pageSize.HasValue)
        {
            var p  = Math.Max(1, page.Value);
            var ps = Math.Clamp(pageSize.Value, 1, 200);
            var (items, total) = await _customers.GetPagedAsync(tenantId, search, p, ps, ct);
            var totalPages = (int)Math.Ceiling(total / (double)ps);
            return Ok(new PagedResult<CustomerResponseDto>(
                items.Select(MapToDto).ToList(), total, p, ps));
        }

        var list = await _customers.GetByIssuerAsync(tenantId, search, ct);
        return Ok(list.Select(MapToDto));
    }

    [HttpPut("{id:guid}")]
    [SwaggerOperation(Summary = "Update customer details")]
    [ProducesResponseType(typeof(CustomerResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] UpdateCustomerDto dto,
        CancellationToken ct)
    {
        if (!TryGetTenantId(out var tenantId)) return Unauthorized();

        var customer = await _customers.GetByIdAsync(id, ct);
        if (customer is null) return NotFound();

        // IDOR guard: only the owning tenant (or SuperAdmin) may modify this customer
        if (!User.IsInRole("SuperAdmin") && customer.IssuerId != tenantId)
            return NotFound();

        customer.Update(
            dto.Name,
            dto.Address      ?? customer.Address,
            dto.PostalCode   ?? customer.PostalCode,
            dto.City         ?? customer.City,
            dto.ProvinceCode ?? customer.ProvinceCode,
            dto.Email,
            dto.TradeName,
            dto.Phone);

        await _uow.SaveChangesAsync(ct);
        return Ok(MapToDto(customer));
    }

    [HttpDelete("{id:guid}")]
    [SwaggerOperation(Summary = "Deactivate (soft-delete) a customer")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var issuerId = User.FindFirst("tenantId")?.Value;
        if (!Guid.TryParse(issuerId, out var tid)) return Unauthorized();

        var found = await _customers.DeactivateAsync(id, tid, ct);
        if (!found) return NotFound();

        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// GDPR Art. 17 — Right to Erasure (derecho al olvido).
    ///
    /// Anonymizes non-fiscal personal data (email, phone, trade name) for a customer.
    /// Fiscally mandatory data (TaxId, Name, Address) is preserved for the 6-year
    /// legal retention period (CCom Art. 30). The customer is deactivated.
    ///
    /// This operation is irreversible.
    /// </summary>
    [HttpPost("{id:guid}/anonymize")]
    [SwaggerOperation(
        Summary = "Anonymize customer (GDPR Art. 17 — Right to Erasure)",
        Description =
            "Clears non-fiscal personal data (email, phone, trade name). " +
            "Fiscally required fields are retained for the mandatory 6-year period. " +
            "The operation is irreversible. Only the owning issuer can anonymize its customers.")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<IActionResult> Anonymize(Guid id, CancellationToken ct)
    {
        var rawTenantId = User.FindFirstValue("tenantId")
                       ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(rawTenantId, out var tenantId)) return Unauthorized();

        var customer = await _customers.GetByIdAsync(id, ct);
        if (customer is null) return NotFound();

        // IDOR guard: only the owning issuer (or SuperAdmin) can anonymize
        if (!User.IsInRole("SuperAdmin") && customer.IssuerId != tenantId)
            return Forbid();

        customer.Anonymize();
        await _uow.SaveChangesAsync(ct);

        return NoContent();
    }

    private static CustomerResponseDto MapToDto(Customer c) => new(
        c.Id, c.IssuerId, c.TaxId, c.Name, c.TradeName,
        c.Address, c.PostalCode, c.City,
        c.ProvinceCode, c.CountryCode,
        c.Email, c.Phone, c.IsActive, c.CreatedAt);
}

// ── DTOs ─────────────────────────────────────────────────────────────────────

public record CreateCustomerDto(
    Guid    IssuerId,
    string  TaxId,
    string  Name,
    string? Address      = null,
    string? PostalCode   = null,
    string? City         = null,
    string? ProvinceCode = null,
    string? Email        = null,
    string? TradeName    = null,
    string? Phone        = null,
    string  CountryCode  = "ESP");

public record UpdateCustomerDto(
    string  Name,
    string? TradeName    = null,
    string? Address      = null,
    string? PostalCode   = null,
    string? City         = null,
    string? ProvinceCode = null,
    string? Email        = null,
    string? Phone        = null);

public record CustomerResponseDto(
    Guid           Id,
    Guid           IssuerId,
    string         TaxId,
    string         Name,
    string?        TradeName,
    string         Address,
    string         PostalCode,
    string         City,
    string         ProvinceCode,
    string         CountryCode,
    string?        Email,
    string?        Phone,
    bool           IsActive,
    DateTimeOffset CreatedAt);
