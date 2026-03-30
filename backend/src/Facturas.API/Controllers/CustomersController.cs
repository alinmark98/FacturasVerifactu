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

    [HttpPost]
    [SwaggerOperation(Summary = "Create a new customer")]
    [ProducesResponseType(typeof(CustomerResponseDto), StatusCodes.Status201Created)]
    public async Task<IActionResult> Create([FromBody] CreateCustomerDto dto, CancellationToken ct)
    {
        var customer = Customer.Create(
            dto.IssuerId, dto.TaxId, dto.Name,
            dto.Address    ?? "",
            dto.PostalCode ?? "",
            dto.City       ?? "",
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
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var customer = await _customers.GetByIdAsync(id, ct);
        return customer is null ? NotFound() : Ok(MapToDto(customer));
    }

    [HttpGet]
    [SwaggerOperation(Summary = "List customers for an issuer (optional search)")]
    [ProducesResponseType(typeof(IReadOnlyList<CustomerResponseDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> List(
        [FromQuery] Guid    issuerId,
        [FromQuery] string? search   = null,
        CancellationToken   ct       = default)
    {
        var list = await _customers.GetByIssuerAsync(issuerId, search, ct);
        return Ok(list.Select(MapToDto));
    }

    [HttpPut("{id:guid}")]
    [SwaggerOperation(Summary = "Update customer details")]
    [ProducesResponseType(typeof(CustomerResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] UpdateCustomerDto dto,
        CancellationToken ct)
    {
        var customer = await _customers.GetByIdAsync(id, ct);
        if (customer is null) return NotFound();

        customer.Update(
            dto.Name,
            dto.Address    ?? customer.Address,
            dto.PostalCode ?? customer.PostalCode,
            dto.City       ?? customer.City,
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
