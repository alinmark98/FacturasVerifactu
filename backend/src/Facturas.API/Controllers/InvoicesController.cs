using Facturas.Application.Commands.CancelInvoice;
using Facturas.Application.Commands.CreateInvoice;
using Facturas.Application.Commands.DuplicateInvoice;
using Facturas.Application.Commands.IssueInvoice;
using Facturas.Application.Commands.PromoteToProforma;
using Facturas.Application.Commands.ResetInvoiceRecord;
using Facturas.Application.Commands.SubmitInvoiceToAEAT;
using Facturas.Application.Commands.UpdateInvoice;
using Facturas.Application.Commands.VoidInvoice;
using Facturas.Application.DTOs;
using Facturas.Application.Interfaces;
using Facturas.Application.Queries.GetInvoiceById;
using Facturas.Application.Queries.GetInvoiceQr;
using Facturas.Domain.Enums;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Swashbuckle.AspNetCore.Annotations;

namespace Facturas.API.Controllers;

[ApiController]
[Route("api/v1/invoices")]
[Authorize]
[Produces("application/json")]
public sealed class InvoicesController : ControllerBase
{
    private readonly IMediator                _mediator;
    private readonly IInvoiceRepository       _invoiceRepo;
    private readonly IInvoiceRecordRepository  _recordRepo;
    private readonly IFacturaeXmlService      _xmlService;
    private readonly IAuditLogRepository      _auditLogs;
    private readonly IUnitOfWork              _uow;

    public InvoicesController(
        IMediator                mediator,
        IInvoiceRepository       invoiceRepo,
        IInvoiceRecordRepository  recordRepo,
        IFacturaeXmlService      xmlService,
        IAuditLogRepository      auditLogs,
        IUnitOfWork              uow)
    {
        _mediator    = mediator;
        _invoiceRepo = invoiceRepo;
        _recordRepo  = recordRepo;
        _xmlService  = xmlService;
        _auditLogs   = auditLogs;
        _uow         = uow;
    }

    /// <summary>Creates a new invoice in Draft status.</summary>
    [HttpPost]
    [SwaggerOperation(Summary = "Create a new invoice (Draft)")]
    [ProducesResponseType(typeof(InvoiceDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(
        [FromBody] CreateInvoiceDto dto,
        CancellationToken ct)
    {
        var command = new CreateInvoiceCommand(dto, GetUserId(), GetUserEmail(), GetIpAddress());
        var result  = await _mediator.Send(command, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    /// <summary>Retrieves an invoice with all its line items.</summary>
    [HttpGet("{id:guid}")]
    [SwaggerOperation(Summary = "Get invoice by ID")]
    [ProducesResponseType(typeof(InvoiceDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var result = await _mediator.Send(new GetInvoiceByIdQuery(id), ct);
        if (result is null) return NotFound();

        // IDOR guard: verify the caller owns this invoice (SuperAdmin bypasses)
        if (!IsSuperAdmin() && result.IssuerId != GetTenantId())
            return NotFound(); // do not reveal existence

        // RGPD Art. 30: log reads of personal data (invoice contains customer PII).
        // Audit failure must never block nor fail the read response.
        try
        {
            var log = Facturas.Domain.Entities.AuditLog.Create(
                entityType:  "Invoice",
                entityId:    id,
                action:      "INVOICE_READ",
                userId:      GetUserId(),
                userEmail:   GetUserEmail(),
                changesJson: $"{{\"invoiceNumber\":\"{result.InvoiceNumber}\"}}",
                ipAddress:   GetIpAddress(),
                userAgent:   Request.Headers.UserAgent.ToString());
            await _auditLogs.AddAsync(log, ct);
            await _uow.SaveChangesAsync(ct);
        }
        catch { /* audit failure must not surface to caller */ }

        return Ok(result);
    }

    /// <summary>Lists invoices with filters and pagination. Returns stats for the dashboard.</summary>
    [HttpGet]
    [SwaggerOperation(Summary = "List invoices for an issuer (with filters and stats)")]
    [ProducesResponseType(typeof(PaginatedInvoicesDto), StatusCodes.Status200OK)]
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

        InvoiceStatus? statusFilter = null;
        if (!string.IsNullOrWhiteSpace(status) &&
            Enum.TryParse<InvoiceStatus>(status, ignoreCase: true, out var parsed))
        {
            statusFilter = parsed;
        }

        var (invoices, total) = await _invoiceRepo.GetByIssuerFilteredAsync(
            tenantId, page, pageSize, search, statusFilter, dateFrom, dateTo, ct);

        var (issuedThisMonth, amountThisMonth, pending, accepted) =
            await _invoiceRepo.GetStatsAsync(tenantId, ct);

        var dtos = invoices.Select(i => new InvoiceListDto(
            i.Id, i.InvoiceNumber, i.SeriesCode,
            i.InvoiceType, i.Status, i.IssueDate,
            i.TotalAmount, i.CurrencyCode, i.CreatedAt,
            i.Customer?.Name  ?? "",
            i.Customer?.TaxId ?? "",
            i.RectifiedInvoiceId)).ToList();

        var totalPages = (int)Math.Ceiling((double)total / pageSize);

        return Ok(new PaginatedInvoicesDto(
            Items:     dtos,
            Page:      page,
            PageSize:  pageSize,
            TotalCount: total,
            TotalPages: Math.Max(1, totalPages),
            Stats: new InvoiceStatsDto(
                TotalIssuedThisMonth: issuedThisMonth,
                TotalAmountThisMonth: amountThisMonth,
                PendingInvoices:      pending,
                AcceptedByAeat:       accepted)));
    }

    /// <summary>Updates a Draft invoice (fields and lines). Forbidden on issued invoices.</summary>
    [HttpPut("{id:guid}")]
    [SwaggerOperation(Summary = "Update a draft invoice")]
    [ProducesResponseType(typeof(InvoiceDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] UpdateInvoiceDto dto,
        CancellationToken ct)
    {
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var command = new UpdateInvoiceCommand(id, dto, GetUserId(), GetUserEmail(), GetIpAddress());
        var result  = await _mediator.Send(command, ct);
        return Ok(result);
    }

    /// <summary>Soft-deletes a Draft invoice (Voided). Cannot be undone; no fiscal record is created.</summary>
    [HttpDelete("{id:guid}")]
    [SwaggerOperation(Summary = "Void (soft-delete) a draft invoice")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Void(Guid id, CancellationToken ct)
    {
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var command = new VoidInvoiceCommand(id, GetUserId(), GetUserEmail(), GetIpAddress());
        await _mediator.Send(command, ct);
        return NoContent();
    }

    /// <summary>Duplicates any invoice as a new Draft with today's date. The duplicate is unlinked from the original.</summary>
    [HttpPost("{id:guid}/duplicate")]
    [SwaggerOperation(Summary = "Duplicate an invoice as a new draft")]
    [ProducesResponseType(typeof(InvoiceDto), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Duplicate(Guid id, CancellationToken ct)
    {
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var command = new DuplicateInvoiceCommand(id, GetUserId(), GetUserEmail(), GetIpAddress());
        var result  = await _mediator.Send(command, ct);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, result);
    }

    /// <summary>Promotes a Draft invoice to Proforma (non-fiscal preview, still editable).</summary>
    [HttpPost("{id:guid}/promote-to-proforma")]
    [SwaggerOperation(Summary = "Promote a draft to Proforma (non-fiscal preview document)")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> PromoteToProforma(Guid id, CancellationToken ct)
    {
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var command = new PromoteToProformaCommand(id, GetUserId(), GetUserEmail(), GetIpAddress());
        await _mediator.Send(command, ct);
        return NoContent();
    }

    /// <summary>Transitions a Draft or Proforma invoice to Issued and creates its VeriFactu Alta record.</summary>
    [HttpPost("{id:guid}/issue")]
    [SwaggerOperation(Summary = "Issue a draft invoice (creates VeriFactu ledger record)")]
    [ProducesResponseType(typeof(IssueInvoiceResult), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Issue(Guid id, CancellationToken ct)
    {
        // IDOR guard: verify ownership before dispatching command
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var command = new IssueInvoiceCommand(id, GetUserId(), GetUserEmail(), GetIpAddress(), GetTenantId());
        var result  = await _mediator.Send(command, ct);
        return Ok(result);
    }

    /// <summary>Cancels an invoice (Draft: discard; Issued/Submitted/Accepted: VeriFactu Anulacion).</summary>
    [HttpPost("{id:guid}/cancel")]
    [SwaggerOperation(Summary = "Cancel or discard an invoice")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Cancel(
        Guid id,
        [FromBody] CancelInvoiceRequestDto body,
        CancellationToken ct)
    {
        // IDOR guard: verify ownership before dispatching command
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var command = new CancelInvoiceCommand(id, body.Reason, GetUserId(), GetUserEmail(), GetIpAddress(), GetTenantId());
        await _mediator.Send(command, ct);
        return NoContent();
    }

    /// <summary>Submits an issued invoice to AEAT VeriFactu web service.</summary>
    [HttpPost("{id:guid}/submit")]
    [SwaggerOperation(Summary = "Submit invoice to AEAT")]
    [ProducesResponseType(typeof(InvoiceRecordDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> Submit(Guid id, CancellationToken ct)
    {
        // IDOR guard: verify ownership before dispatching command
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var command = new SubmitInvoiceToAEATCommand(id, GetUserId(), GetUserEmail(), GetIpAddress());
        var result  = await _mediator.Send(command, ct);
        return Ok(result);
    }

    /// <summary>Returns the immutable ledger records (hash chain) for a single invoice.</summary>
    [HttpGet("{id:guid}/records")]
    [SwaggerOperation(Summary = "Get VeriFactu hash chain records for an invoice")]
    [ProducesResponseType(typeof(IReadOnlyList<InvoiceRecordDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetRecords(Guid id, CancellationToken ct)
    {
        // IDOR guard: verify ownership before returning records
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var records = await _recordRepo.GetByInvoiceIdAsync(id, ct);

        var dtos = records.Select(r => new InvoiceRecordDto(
            r.Id, r.InvoiceId, r.RecordType, r.SequenceNumber,
            r.ContentHash, r.PreviousHash, r.SubmissionState,
            r.SubmittedAt, r.AcknowledgedAt, r.AEATCsv, r.CreatedAt));

        return Ok(dtos);
    }

    /// <summary>Returns the VeriFactu verification QR code (PNG) for an issued invoice.</summary>
    [HttpGet("{id:guid}/qr")]
    [SwaggerOperation(Summary = "Get VeriFactu verification QR code (RD 1007/2023 Art. 3.11)")]
    [Produces("image/png")]
    [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> GetQr(Guid id, CancellationToken ct)
    {
        // IDOR guard: load invoice first to verify ownership
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var pngBytes = await _mediator.Send(new GetInvoiceQrQuery(id), ct);

        if (pngBytes is null)
        {
            return UnprocessableEntity(new ProblemDetails
            {
                Title  = "QR no disponible",
                Detail = "El QR VeriFactu solo está disponible para facturas en estado Emitida o posterior.",
                Status = StatusCodes.Status422UnprocessableEntity
            });
        }

        return File(pngBytes, "image/png", $"qr-verifactu-{id}.png");
    }

    /// <summary>Generates Facturae 3.2.x XML for an invoice.</summary>
    [HttpGet("{id:guid}/xml")]
    [SwaggerOperation(Summary = "Export invoice as Facturae XML")]
    [Produces("application/xml", "application/json")]
    [ProducesResponseType(typeof(string), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetXml(Guid id, CancellationToken ct)
    {
        var invoice = await _invoiceRepo.GetByIdAsync(id, ct);
        if (invoice is null) return NotFound();

        // IDOR guard: verify ownership
        if (!IsSuperAdmin() && invoice.IssuerId != GetTenantId()) return NotFound();

        var xml = await _xmlService.GenerateXmlAsync(invoice, ct: ct);

        return Content(xml, "application/xml");
    }

    /// <summary>
    /// Returns a cursor-based page of the VeriFactu ledger for an issuer.
    /// CA-003: Use afterSequence=0 (default) for the first page.
    /// Subsequent pages: pass the NextCursor from the previous response.
    /// </summary>
    [HttpGet("ledger")]
    [SwaggerOperation(Summary = "Get the global VeriFactu ledger (cursor-paged) for an issuer")]
    [ProducesResponseType(typeof(LedgerPageDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetLedger(
        [FromQuery] Guid issuerId,     // kept for API compatibility — ignored unless SuperAdmin
        [FromQuery] long afterSequence = 0,
        [FromQuery] int  pageSize      = 50,
        CancellationToken ct = default)
    {
        var tenantId = IsSuperAdmin() ? issuerId : GetTenantId();
        if (pageSize > 200) pageSize = 200;

        // Primary query: records for this issuer after the cursor, ordered by sequence
        var records = await _recordRepo.GetByIssuerAfterSequenceAsync(
            tenantId, afterSequence, pageSize, ct);

        if (records.Count == 0)
            return Ok(new LedgerPageDto([], null, false));

        // Single JOIN query to load invoices + customers for this page (no N+1)
        var invoiceIds = records.Select(r => r.InvoiceId).Distinct().ToList();
        var invoices   = await _invoiceRepo.GetByIdsWithCustomerAsync(invoiceIds, ct);
        var invoiceMap = invoices.ToDictionary(i => i.Id);

        var items = records
            .Where(r => invoiceMap.ContainsKey(r.InvoiceId))
            .Select(r =>
            {
                var inv = invoiceMap[r.InvoiceId];
                return new LedgerEntryDto(
                    RecordId:        r.Id,
                    InvoiceId:       inv.Id,
                    FullNumber:      inv.InvoiceNumber is not null
                                         ? $"{inv.SeriesCode}-{inv.InvoiceNumber}"
                                         : inv.SeriesCode,
                    CustomerName:    inv.Customer?.Name  ?? "",
                    CustomerTaxId:   inv.Customer?.TaxId ?? "",
                    IssueDate:       inv.IssueDate,
                    TotalAmount:     inv.TotalAmount,
                    Status:          inv.Status,
                    RecordType:      r.RecordType,
                    SequenceNumber:  r.SequenceNumber,
                    ContentHash:     r.ContentHash,
                    PreviousHash:    r.PreviousHash,
                    SubmissionState: r.SubmissionState,
                    SubmittedAt:     r.SubmittedAt,
                    AeatCsv:         r.AEATCsv,
                    CreatedAt:       r.CreatedAt,
                    AeatResponseJson: r.AEATResponseJson);
            })
            .ToList();

        var hasMore    = records.Count == pageSize;
        var nextCursor = hasMore ? records[^1].SequenceNumber : (long?)null;

        return Ok(new LedgerPageDto(items, nextCursor, hasMore));
    }

    /// <summary>
    /// CL-003: Re-queues a Rejected or Error VeriFactu record for resubmission to AEAT.
    /// Only SuperAdmin can trigger this — it bypasses normal submission flow.
    /// The record's fiscal content (hash chain) is never modified.
    /// </summary>
    [HttpPost("{invoiceId:guid}/records/{recordId:guid}/reset")]
    [Authorize(Roles = "SuperAdmin")]
    [SwaggerOperation(Summary = "Re-queue a Rejected/Error VeriFactu record for resubmission (SuperAdmin only)")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status422UnprocessableEntity)]
    public async Task<IActionResult> ResetRecord(
        Guid invoiceId,
        Guid recordId,
        [FromBody] ResetRecordRequestDto body,
        CancellationToken ct)
    {
        // Verify the record belongs to this invoice (basic navigation guard)
        var records = await _recordRepo.GetByInvoiceIdAsync(invoiceId, ct);
        if (!records.Any(r => r.Id == recordId))
            return NotFound();

        var command = new ResetInvoiceRecordCommand(
            recordId, GetTenantId(), body.Reason,
            GetUserId(), GetUserEmail(), GetIpAddress());

        await _mediator.Send(command, ct);
        return NoContent();
    }

    // ── Helpers ───────────────────────────────────────────────────────────────
    private string GetUserId()
        => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value
        ?? User.FindFirst("sub")?.Value
        ?? "anonymous";

    private string GetUserEmail()
        => User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value
        ?? User.FindFirst("email")?.Value
        ?? "unknown@unknown.com";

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

    /// <summary>
    /// Returns the real client IP address.
    /// Honours X-Forwarded-For set by a trusted reverse proxy (nginx, CloudFlare, etc.).
    /// The first IP in the comma-separated list is the original client.
    /// </summary>
    private string? GetIpAddress()
    {
        // Honour X-Forwarded-For set by trusted reverse proxy
        var forwarded = HttpContext.Request.Headers["X-Forwarded-For"].FirstOrDefault();
        if (!string.IsNullOrWhiteSpace(forwarded))
            return forwarded.Split(',')[0].Trim(); // first IP is the client
        return HttpContext.Connection.RemoteIpAddress?.ToString();
    }
}

public record CancelInvoiceRequestDto(string Reason);
public record ResetRecordRequestDto(string Reason);
