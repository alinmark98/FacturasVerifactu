using Facturas.Application.Commands.CreateInvoice;
using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Domain.Entities;
using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/quotes")]
[Authorize]
[Produces("application/json")]
public sealed class QuotesController : ControllerBase
{
    private readonly IQuoteRepository    _quotes;
    private readonly IIssuerRepository   _issuers;
    private readonly ICustomerRepository _customers;
    private readonly IUnitOfWork         _uow;
    private readonly IMediator           _mediator;

    public QuotesController(
        IQuoteRepository    quotes,
        IIssuerRepository   issuers,
        ICustomerRepository customers,
        IUnitOfWork         uow,
        IMediator           mediator)
    {
        _quotes    = quotes;
        _issuers   = issuers;
        _customers = customers;
        _uow       = uow;
        _mediator  = mediator;
    }

    /// <summary>Creates a new quote in Draft status.</summary>
    [HttpPost]
    [SwaggerOperation(Summary = "Create a new quote (Draft)")]
    [ProducesResponseType(typeof(QuoteDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create([FromBody] CreateQuoteDto dto, CancellationToken ct)
    {
        // IDOR fix: IssuerId must match the authenticated tenant (SuperAdmin may pass any)
        if (!IsSuperAdmin() && dto.IssuerId != GetTenantId())
            return Forbid();

        var issuer = await _issuers.GetByIdAsync(dto.IssuerId, ct)
            ?? throw new DomainException("ISSUER_NOT_FOUND", $"Issuer '{dto.IssuerId}' not found.");

        var customer = await _customers.GetByIdAsync(dto.CustomerId, ct)
            ?? throw new DomainException("CUSTOMER_NOT_FOUND", $"Customer '{dto.CustomerId}' not found.");

        if (customer.IssuerId != dto.IssuerId)
            throw new DomainException("CUSTOMER_ISSUER_MISMATCH", "Customer does not belong to the specified issuer.");

        if (await _quotes.ExistsByNumberAsync(dto.IssuerId, dto.QuoteNumber, ct))
            throw new DomainException("QUOTE_DUPLICATE_NUMBER", $"Quote number '{dto.QuoteNumber}' already exists.");

        var quoteId = Guid.NewGuid();
        var lines = dto.Lines
            .Select((l, i) => QuoteLine.Create(
                quoteId, i + 1,
                l.Description, l.Quantity, l.UnitPriceWithoutTax,
                l.TaxType, l.TaxRate, l.DiscountRate))
            .ToList();

        var quote = Quote.Create(
            dto.IssuerId, dto.CustomerId,
            dto.SeriesCode, dto.QuoteNumber,
            dto.IssueDate, lines,
            dto.CurrencyCode, dto.ExchangeRate,
            dto.ExpiryDate, dto.OperationDate, dto.Notes);

        await _quotes.AddAsync(quote, ct);
        await _uow.SaveChangesAsync(ct);

        return CreatedAtAction(nameof(GetById), new { id = quote.Id }, MapToDto(quote, lines, customer));
    }

    /// <summary>Retrieves a quote by ID.</summary>
    [HttpGet("{id:guid}")]
    [SwaggerOperation(Summary = "Get quote by ID")]
    [ProducesResponseType(typeof(QuoteDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var quote = await _quotes.GetByIdAsync(id, ct);
        if (quote is null) return NotFound();

        // IDOR guard: verify the caller owns this quote (SuperAdmin bypasses)
        if (!IsSuperAdmin() && quote.IssuerId != GetTenantId())
            return NotFound(); // do not reveal existence

        return Ok(MapToDto(quote, quote.Lines.ToList(), quote.Customer!));
    }

    /// <summary>Lists quotes with optional filters and pagination.</summary>
    [HttpGet]
    [SwaggerOperation(Summary = "List quotes for an issuer (with filters)")]
    [ProducesResponseType(typeof(PaginatedQuotesDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> List(
        [FromQuery] Guid    issuerId,    // kept for API compatibility — value is ignored
        [FromQuery] int     page     = 1,
        [FromQuery] int     pageSize = 50,
        [FromQuery] string? search   = null,
        [FromQuery] string? status   = null,
        [FromQuery] DateTimeOffset? dateFrom = null,
        [FromQuery] DateTimeOffset? dateTo   = null,
        CancellationToken ct = default)
    {
        // IDOR fix: always use the tenant from the JWT, never the query param
        var tenantId = IsSuperAdmin() ? issuerId : GetTenantId();

        if (pageSize > 200) pageSize = 200;

        QuoteStatus? statusFilter = null;
        if (!string.IsNullOrWhiteSpace(status) &&
            Enum.TryParse<QuoteStatus>(status, ignoreCase: true, out var parsed))
        {
            statusFilter = parsed;
        }

        var (quotes, total) = await _quotes.GetByIssuerFilteredAsync(
            tenantId, page, pageSize, search, statusFilter, dateFrom, dateTo, ct);

        var dtos = quotes.Select(q => new QuoteListDto(
            q.Id, q.QuoteNumber, q.SeriesCode,
            q.Status, q.IssueDate, q.ExpiryDate,
            q.TotalAmount, q.CurrencyCode, q.CreatedAt,
            q.Customer?.Name  ?? "",
            q.Customer?.TaxId ?? "")).ToList();

        var totalPages = (int)Math.Ceiling((double)total / pageSize);

        return Ok(new PaginatedQuotesDto(
            Items:      dtos,
            Page:       page,
            PageSize:   pageSize,
            TotalCount: total,
            TotalPages: Math.Max(1, totalPages)));
    }

    /// <summary>Updates a Draft quote.</summary>
    [HttpPut("{id:guid}")]
    [SwaggerOperation(Summary = "Update a Draft quote")]
    [ProducesResponseType(typeof(QuoteDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] UpdateQuoteDto dto,
        CancellationToken ct)
    {
        var quote = await _quotes.GetByIdAsync(id, ct);
        if (quote is null) return NotFound();

        // IDOR guard
        if (!IsSuperAdmin() && quote.IssuerId != GetTenantId()) return NotFound();

        var customer = await _customers.GetByIdAsync(dto.CustomerId, ct)
            ?? throw new DomainException("CUSTOMER_NOT_FOUND", $"Customer '{dto.CustomerId}' not found.");

        var newLines = dto.Lines
            .Select((l, i) => QuoteLine.Create(
                id, i + 1,
                l.Description, l.Quantity, l.UnitPriceWithoutTax,
                l.TaxType, l.TaxRate, l.DiscountRate))
            .ToList();

        quote.Update(
            dto.CustomerId, dto.SeriesCode, dto.QuoteNumber,
            dto.IssueDate, newLines,
            dto.CurrencyCode, dto.ExchangeRate,
            dto.ExpiryDate, dto.OperationDate, dto.Notes);

        await _uow.SaveChangesAsync(ct);
        return Ok(MapToDto(quote, newLines, customer));
    }

    /// <summary>Transitions a quote to Sent status.</summary>
    [HttpPost("{id:guid}/send")]
    [SwaggerOperation(Summary = "Mark quote as Sent")]
    [ProducesResponseType(typeof(QuoteDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Send(Guid id, CancellationToken ct)
    {
        var quote = await _quotes.GetByIdAsync(id, ct);
        if (quote is null) return NotFound();
        if (!IsSuperAdmin() && quote.IssuerId != GetTenantId()) return NotFound();
        quote.MarkAsSent();
        await _uow.SaveChangesAsync(ct);
        return Ok(MapToDto(quote, quote.Lines.ToList(), quote.Customer!));
    }

    /// <summary>Marks a quote as Accepted.</summary>
    [HttpPost("{id:guid}/accept")]
    [SwaggerOperation(Summary = "Accept a quote")]
    [ProducesResponseType(typeof(QuoteDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Accept(Guid id, CancellationToken ct)
    {
        var quote = await _quotes.GetByIdAsync(id, ct);
        if (quote is null) return NotFound();
        if (!IsSuperAdmin() && quote.IssuerId != GetTenantId()) return NotFound();
        quote.Accept();
        await _uow.SaveChangesAsync(ct);
        return Ok(MapToDto(quote, quote.Lines.ToList(), quote.Customer!));
    }

    /// <summary>Marks a quote as Rejected.</summary>
    [HttpPost("{id:guid}/reject")]
    [SwaggerOperation(Summary = "Reject a quote")]
    [ProducesResponseType(typeof(QuoteDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Reject(Guid id, CancellationToken ct)
    {
        var quote = await _quotes.GetByIdAsync(id, ct);
        if (quote is null) return NotFound();
        if (!IsSuperAdmin() && quote.IssuerId != GetTenantId()) return NotFound();
        quote.Reject();
        await _uow.SaveChangesAsync(ct);
        return Ok(MapToDto(quote, quote.Lines.ToList(), quote.Customer!));
    }

    /// <summary>Cancels a quote.</summary>
    [HttpPost("{id:guid}/cancel")]
    [SwaggerOperation(Summary = "Cancel a quote")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Cancel(Guid id, CancellationToken ct)
    {
        var quote = await _quotes.GetByIdAsync(id, ct);
        if (quote is null) return NotFound();
        if (!IsSuperAdmin() && quote.IssuerId != GetTenantId()) return NotFound();
        quote.Cancel();
        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>Deletes a quote (only Draft or Cancelled).</summary>
    [HttpDelete("{id:guid}")]
    [SwaggerOperation(Summary = "Delete a quote")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var quote = await _quotes.GetByIdAsync(id, ct);
        if (quote is null) return NotFound();
        if (!IsSuperAdmin() && quote.IssuerId != GetTenantId()) return NotFound();

        if (quote.Status != QuoteStatus.Draft && quote.Status != QuoteStatus.Cancelled)
            throw new DomainException("QUOTE_DELETE_FORBIDDEN",
                "Only Draft or Cancelled quotes can be deleted.");

        await _quotes.DeleteAsync(id, ct);
        await _uow.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>
    /// Creates a Draft invoice from an Accepted quote.
    /// All lines are copied verbatim; the invoice number is assigned later when the invoice is issued.
    /// </summary>
    [HttpPost("{id:guid}/convert-to-invoice")]
    [SwaggerOperation(Summary = "Convert an accepted quote to a Draft invoice")]
    [ProducesResponseType(typeof(InvoiceDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> ConvertToInvoice(
        Guid id,
        [FromBody] ConvertQuoteToInvoiceDto dto,
        CancellationToken ct)
    {
        var quote = await _quotes.GetByIdAsync(id, ct);
        if (quote is null) return NotFound();
        if (!IsSuperAdmin() && quote.IssuerId != GetTenantId()) return NotFound();

        if (quote.Status != QuoteStatus.Accepted)
            return UnprocessableEntity(new ProblemDetails
            {
                Title  = "QUOTE_NOT_ACCEPTED",
                Detail = "Solo se pueden convertir presupuestos en estado Aceptado."
            });

        var lineDtos = quote.Lines
            .OrderBy(l => l.LineNumber)
            .Select(l => new CreateInvoiceLineDto(
                Description:         l.Description,
                Quantity:            l.Quantity,
                UnitPriceWithoutTax: l.UnitPriceWithoutTax,
                TaxType:             l.TaxType,
                TaxRate:             l.TaxRate,
                DiscountRate:        l.DiscountRate,
                WithholdingRate:     0m))
            .ToList();

        var createDto = new CreateInvoiceDto(
            IssuerId:      quote.IssuerId,
            CustomerId:    quote.CustomerId,
            SeriesCode:    dto.SeriesCode,
            InvoiceType:   dto.InvoiceType,
            IssueDate:     dto.IssueDate ?? DateTimeOffset.UtcNow,
            Lines:         lineDtos,
            OperationDate: quote.OperationDate,
            CurrencyCode:  quote.CurrencyCode,
            ExchangeRate:  quote.ExchangeRate,
            Notes:         quote.Notes);

        var command = new CreateInvoiceCommand(createDto, GetUserId(), GetUserEmail(), GetIpAddress());
        var result  = await _mediator.Send(command, ct);

        // CreatedAtAction pointing at InvoicesController.GetById
        return CreatedAtAction("GetById", "Invoices", new { id = result.Id }, result);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    /// <summary>
    /// Returns the tenant ID from the JWT "tenantId" claim.
    /// Falls back to the NameIdentifier (sub) claim for backwards compatibility.
    /// </summary>
    private Guid GetTenantId()
    {
        var v = User.FindFirst("tenantId")?.Value
             ?? User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        return Guid.TryParse(v, out var g) ? g : Guid.Empty;
    }

    private bool IsSuperAdmin()
        => User.IsInRole("SuperAdmin");

    private string GetUserId()
        => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
        ?? User.FindFirst("sub")?.Value
        ?? "anonymous";

    private string GetUserEmail()
        => User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value
        ?? User.FindFirst("email")?.Value
        ?? "unknown@unknown.com";

    private string? GetIpAddress()
    {
        var forwarded = HttpContext.Request.Headers["X-Forwarded-For"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(forwarded))
            return forwarded.Split(',')[0].Trim();
        return HttpContext.Connection.RemoteIpAddress?.ToString();
    }

    // ── Mapping ───────────────────────────────────────────────────────────────
    private static QuoteDto MapToDto(Quote quote, List<QuoteLine> lines, Domain.Entities.Customer customer)
    {
        var lineDtos = lines
            .OrderBy(l => l.LineNumber)
            .Select(l => new QuoteLineDto(
                l.Id, l.LineNumber, l.Description,
                l.Quantity, l.UnitPriceWithoutTax,
                l.DiscountRate, l.DiscountAmount,
                l.GrossAmount, l.TaxableBase,
                l.TaxType, l.TaxRate, l.TaxAmount, l.TotalAmount))
            .ToList();

        return new QuoteDto(
            quote.Id, quote.IssuerId, quote.CustomerId,
            quote.SeriesCode, quote.QuoteNumber,
            quote.Status, quote.IssueDate, quote.ExpiryDate,
            quote.OperationDate, quote.CurrencyCode, quote.ExchangeRate,
            quote.TotalTaxableBase, quote.TotalTaxAmount, quote.TotalAmount,
            quote.Notes, quote.CreatedAt, lineDtos,
            customer.Name, customer.TaxId,
            customer.Address ?? "", customer.PostalCode ?? "", customer.City ?? "");
    }
}

// ── DTOs ─────────────────────────────────────────────────────────────────────

public record ConvertQuoteToInvoiceDto(
    string      SeriesCode,
    InvoiceType InvoiceType   = InvoiceType.F1,
    DateTimeOffset? IssueDate = null);
