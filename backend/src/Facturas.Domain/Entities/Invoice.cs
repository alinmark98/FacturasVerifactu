using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

/// <summary>
/// Logical invoice aggregate root.
///
/// This entity tracks the CURRENT STATUS of an invoice but is NOT the immutable ledger.
/// All fiscal evidence lives in InvoiceRecord (append-only).
///
/// VERIFACTU COMPLIANCE NOTE (RD 1007/2023):
///   - Status transitions are one-way; no row is ever deleted.
///   - Financial amounts are computed from lines and stored for fast query.
///   - The immutable audit trail is maintained via InvoiceRecord.
/// </summary>
public sealed class Invoice : BaseEntity
{
    // ── Identity ──────────────────────────────────────────────────────────────
    public Guid IssuerId { get; private set; }
    public Guid CustomerId { get; private set; }

    public string SeriesCode { get; private set; } = default!;   // e.g. "A"

    /// <summary>
    /// Null while the invoice is a Draft — assigned atomically at the moment of
    /// emission (IssueInvoiceCommandHandler) to guarantee gap-free numbering.
    /// Once set it is immutable.
    /// </summary>
    public string? InvoiceNumber { get; private set; }
    public InvoiceType InvoiceType { get; private set; }

    // ── Dates ─────────────────────────────────────────────────────────────────
    public DateTimeOffset IssueDate { get; private set; }
    public DateTimeOffset? OperationDate { get; private set; }    // Fecha operación

    // ── Amounts (EUR, 2dp) ────────────────────────────────────────────────────
    public string CurrencyCode { get; private set; } = "EUR";
    public decimal ExchangeRate { get; private set; } = 1m;

    public decimal TotalTaxableBase { get; private set; }
    public decimal TotalTaxAmount { get; private set; }
    public decimal TotalWithholdingAmount { get; private set; }
    public decimal TotalAmount { get; private set; }

    // ── Rectification (for R1–R5 types) ──────────────────────────────────────
    public Guid? RectifiedInvoiceId { get; private set; }
    public string? RectificationReason { get; private set; }

    /// <summary>
    /// LEG-001: Método de rectificación — RD 1619/2012 Art. 15.
    /// Obligatorio para facturas rectificativas (R1–R5).
    /// Null para facturas no rectificativas.
    /// </summary>
    public RectificationMethod? RectificationMethod { get; private set; }

    // ── Status ────────────────────────────────────────────────────────────────
    public InvoiceStatus Status { get; private set; } = InvoiceStatus.Draft;

    // ── Additional data ───────────────────────────────────────────────────────
    public string? Notes { get; private set; }

    // ── Retention ─────────────────────────────────────────────────────────────
    /// <summary>
    /// LEG-002 FIX: RetainUntil is calculated from the END of the fiscal year in
    /// which the invoice was issued + 6 years.
    ///
    /// CCom Art. 30 (6 years from fiscal year close) takes precedence over LGT
    /// Art. 66 (4 years from tax period end). Both are satisfied by this calculation.
    ///
    /// Example: invoice issued 2024-03-15 → fiscal year ends 2024-12-31
    ///          → RetainUntil = 2030-12-31 23:59:59 UTC
    /// </summary>
    public DateTimeOffset RetainUntil { get; private set; }

    // ── Navigation ────────────────────────────────────────────────────────────
    public Issuer Issuer { get; private set; } = default!;
    public Customer Customer { get; private set; } = default!;
    public Invoice? RectifiedInvoice { get; private set; }

    public IReadOnlyCollection<InvoiceLine> Lines => _lines.AsReadOnly();
    private readonly List<InvoiceLine> _lines = [];

    public IReadOnlyCollection<InvoiceRecord> Records => _records.AsReadOnly();
    private readonly List<InvoiceRecord> _records = [];

    private Invoice() { }

    // ── Factory ───────────────────────────────────────────────────────────────
    /// <summary>
    /// Creates an invoice in Draft status without an invoice number.
    /// The number is assigned later, atomically, when the invoice is issued.
    /// </summary>
    public static Invoice Create(
        Guid issuerId,
        Guid customerId,
        string seriesCode,
        InvoiceType invoiceType,
        DateTimeOffset issueDate,
        IEnumerable<InvoiceLine> lines,
        string currencyCode = "EUR",
        decimal exchangeRate = 1m,
        DateTimeOffset? operationDate = null,
        string? notes = null,
        Guid? rectifiedInvoiceId = null,
        string? rectificationReason = null,
        RectificationMethod? rectificationMethod = null,
        Guid? id = null)
    {
        if (issuerId == Guid.Empty)
            throw new DomainException("INVOICE_ISSUERID_REQUIRED", "IssuerId is required.");
        if (customerId == Guid.Empty)
            throw new DomainException("INVOICE_CUSTOMERID_REQUIRED", "CustomerId is required.");

        var isRectifying = invoiceType is InvoiceType.R1 or InvoiceType.R2
            or InvoiceType.R3 or InvoiceType.R4 or InvoiceType.R5;

        if (isRectifying && rectifiedInvoiceId is null)
            throw new DomainException("INVOICE_RECTIFIED_ID_REQUIRED",
                "Rectifying invoices must reference the original invoice.");

        // LEG-001: RectificationMethod is mandatory for rectifying invoices (RD 1619/2012 Art. 15).
        if (isRectifying && rectificationMethod is null)
            throw new DomainException("INVOICE_RECTIFICATION_METHOD_REQUIRED",
                "Rectifying invoices (R1–R5) must specify the rectification method " +
                "(Substitution or Differences) as required by RD 1619/2012 Art. 15.");

        if (!isRectifying && rectificationMethod is not null)
            throw new DomainException("INVOICE_RECTIFICATION_METHOD_NOT_ALLOWED",
                "RectificationMethod can only be set on rectifying invoice types (R1–R5).");

        var lineList = lines.ToList();
        if (lineList.Count == 0)
            throw new DomainException("INVOICE_LINES_REQUIRED", "An invoice must have at least one line.");

        var invoice = new Invoice
        {
            Id = id ?? Guid.NewGuid(),
            IssuerId = issuerId,
            CustomerId = customerId,
            SeriesCode = seriesCode.Trim().ToUpperInvariant(),
            InvoiceType = invoiceType,
            IssueDate = issueDate,
            OperationDate = operationDate,
            CurrencyCode = currencyCode,
            ExchangeRate = exchangeRate,
            Notes = notes?.Trim(),
            RectifiedInvoiceId = rectifiedInvoiceId,
            RectificationReason = rectificationReason?.Trim(),
            RectificationMethod = rectificationMethod,
            // LEG-002 FIX: calculate from end of fiscal year, not from DateTimeOffset.UtcNow.
            RetainUntil = CalculateRetainUntil(issueDate)
        };

        foreach (var line in lineList)
            invoice._lines.Add(line);

        invoice.RecalculateTotals();
        return invoice;
    }

    // ── Draft editing ─────────────────────────────────────────────────────────

    /// <summary>
    /// Replaces the editable fields of a Draft invoice.
    /// Only callable while Status == Draft; once issued the document is immutable.
    ///
    /// IMPORTANT: The caller must pass the NEW set of lines for this invoice.
    /// EF Core will reconcile deletions/additions via the tracked entity graph.
    /// Load the invoice with Include(i => i.Lines) before calling this method.
    /// </summary>
    public void UpdateDraft(
        Guid customerId,
        string seriesCode,
        InvoiceType invoiceType,
        DateTimeOffset issueDate,
        IEnumerable<InvoiceLine> newLines,
        string currencyCode = "EUR",
        decimal exchangeRate = 1m,
        DateTimeOffset? operationDate = null,
        string? notes = null,
        string? rectificationReason = null,
        RectificationMethod? rectificationMethod = null)
    {
        if (Status is not InvoiceStatus.Draft and not InvoiceStatus.Proforma)
            throw new DomainException("INVOICE_NOT_EDITABLE",
                $"Only Draft or Proforma invoices can be edited. Current status: '{Status}'.");
        if (customerId == Guid.Empty)
            throw new DomainException("INVOICE_CUSTOMERID_REQUIRED", "CustomerId is required.");

        var isRectifying = invoiceType is InvoiceType.R1 or InvoiceType.R2
            or InvoiceType.R3 or InvoiceType.R4 or InvoiceType.R5;
        if (isRectifying && rectificationMethod is null)
            throw new DomainException("INVOICE_RECTIFICATION_METHOD_REQUIRED",
                "Rectifying invoices (R1–R5) must specify the rectification method.");
        if (!isRectifying && rectificationMethod is not null)
            throw new DomainException("INVOICE_RECTIFICATION_METHOD_NOT_ALLOWED",
                "RectificationMethod can only be set on rectifying invoice types (R1–R5).");

        var lineList = newLines.ToList();
        if (lineList.Count == 0)
            throw new DomainException("INVOICE_LINES_REQUIRED", "An invoice must have at least one line.");

        CustomerId          = customerId;
        SeriesCode          = seriesCode.Trim().ToUpperInvariant();
        InvoiceType         = invoiceType;
        IssueDate           = issueDate;
        OperationDate       = operationDate;
        CurrencyCode        = currencyCode;
        ExchangeRate        = exchangeRate;
        Notes               = notes?.Trim();
        RectificationReason = rectificationReason?.Trim();
        RectificationMethod = rectificationMethod;
        RetainUntil         = CalculateRetainUntil(issueDate);

        _lines.Clear();
        foreach (var line in lineList)
            _lines.Add(line);

        RecalculateTotals();
    }

    /// <summary>
    /// Soft-deletes a Draft invoice. The document is hidden from all workspace views
    /// but retained in the database for audit trail purposes.
    ///
    /// PRE-CONDITION: Status must be Draft — issued documents are immutable by law.
    /// POST-STATE:    Status = Voided. No invoice number is ever assigned.
    ///                No VeriFactu record exists (drafts are pre-fiscal).
    /// </summary>
    public void MarkAsVoided()
    {
        if (Status is not InvoiceStatus.Draft and not InvoiceStatus.Proforma)
            throw new DomainException("INVOICE_VOID_FORBIDDEN",
                $"Only Draft or Proforma invoices can be voided. Current status: '{Status}'. " +
                "To cancel an issued invoice, use the Cancel endpoint (which creates a VeriFactu Anulacion record).");
        Status = InvoiceStatus.Voided;
    }

    // ── State transitions ─────────────────────────────────────────────────────

    /// <summary>
    /// Promotes a Draft to Proforma — a non-fiscal preview document shared with the customer.
    /// Still editable; no number assigned; no VeriFactu record created.
    /// The proforma has no legal standing before the AEAT.
    /// </summary>
    public void MarkAsProforma()
    {
        if (Status != InvoiceStatus.Draft)
            throw new DomainException("INVOICE_INVALID_TRANSITION",
                $"Only Draft invoices can be promoted to Proforma. Current status: '{Status}'.");
        Status = InvoiceStatus.Proforma;
    }

    public void MarkAsIssued()
    {
        if (Status is not InvoiceStatus.Draft and not InvoiceStatus.Proforma)
            throw new DomainException("INVOICE_INVALID_TRANSITION",
                $"Cannot issue an invoice in status '{Status}'. Expected Draft or Proforma.");
        Status = InvoiceStatus.Issued;
    }

    public void MarkAsSubmitted()
    {
        if (Status != InvoiceStatus.Issued)
            throw new DomainException("INVOICE_INVALID_TRANSITION",
                $"Cannot submit an invoice in status '{Status}'.");
        Status = InvoiceStatus.Submitted;
    }

    public void MarkAsAccepted()
    {
        if (Status != InvoiceStatus.Submitted)
            throw new DomainException("INVOICE_INVALID_TRANSITION",
                $"Cannot accept an invoice in status '{Status}'.");
        Status = InvoiceStatus.Accepted;
    }

    public void MarkAsRejected()
    {
        if (Status != InvoiceStatus.Submitted)
            throw new DomainException("INVOICE_INVALID_TRANSITION",
                $"Cannot reject an invoice in status '{Status}'.");
        Status = InvoiceStatus.Rejected;
    }

    public void Cancel()
    {
        if (Status is InvoiceStatus.Cancelled or InvoiceStatus.Rectified)
            throw new DomainException("INVOICE_INVALID_TRANSITION",
                $"Invoice is already in terminal state '{Status}'.");
        Status = InvoiceStatus.Cancelled;
    }

    /// <summary>
    /// Marks the original invoice as superseded by an R1–R5 rectificativa.
    /// VERIFACTU: No Anulacion record is created — the rectificativa is the correction
    /// mechanism. AEAT retains the original record. Only the local status changes.
    /// </summary>
    public void MarkAsRectified()
    {
        if (Status is InvoiceStatus.Cancelled or InvoiceStatus.Rectified)
            throw new DomainException("INVOICE_INVALID_TRANSITION",
                $"Invoice is already in terminal state '{Status}'.");
        Status = InvoiceStatus.Rectified;
    }

    /// <summary>
    /// Assigns the fiscal invoice number. Called atomically inside the Issue transaction,
    /// before MarkAsIssued(), to guarantee gap-free numbering (RD 1007/2023 Art. 3.9).
    /// </summary>
    public void AssignNumber(string invoiceNumber)
    {
        if (Status is not InvoiceStatus.Draft and not InvoiceStatus.Proforma)
            throw new DomainException("INVOICE_INVALID_TRANSITION",
                "Invoice number can only be assigned to a Draft or Proforma invoice.");
        if (string.IsNullOrWhiteSpace(invoiceNumber))
            throw new DomainException("INVOICE_NUMBER_REQUIRED", "Invoice number is required.");
        if (InvoiceNumber is not null)
            throw new DomainException("INVOICE_NUMBER_ALREADY_SET",
                "Invoice number has already been assigned.");
        InvoiceNumber = invoiceNumber.Trim();
    }

    // ── Internal helpers ─────────────────────────────────────────────────────
    private void RecalculateTotals()
    {
        TotalTaxableBase      = _lines.Sum(l => l.TaxableBase);
        TotalTaxAmount        = _lines.Sum(l => l.TaxAmount);
        TotalWithholdingAmount = _lines.Sum(l => l.WithholdingAmount);
        TotalAmount           = _lines.Sum(l => l.TotalAmount);
    }

    /// <summary>
    /// LEG-002: Calculates the fiscal retention date from the end of the fiscal year.
    /// CCom Art. 30 requires 6 years from the close of the accounting year (31-Dec).
    /// LGT Art. 66 requires 4 years from the end of the tax period — satisfied by the above.
    ///
    /// TZ FIX: converts to Spain local time before extracting the year so that a UTC
    /// 2024-12-31 23:30 invoice (which is 2025-01-01 01:30 in Spain) uses fiscal year 2025.
    /// </summary>
    private static DateTimeOffset CalculateRetainUntil(DateTimeOffset issueDate)
    {
        // Convert to Spain local time to get the correct fiscal year
        int fiscalYear;
        try
        {
            var spainZone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Madrid");
            var spainTime = TimeZoneInfo.ConvertTime(issueDate, spainZone);
            fiscalYear = spainTime.Year;
        }
        catch
        {
            // Fallback: UTC+1 (CET, Spain winter time — conservative)
            fiscalYear = issueDate.ToOffset(TimeSpan.FromHours(1)).Year;
        }
        // CCom Art. 30: 6 years from end of fiscal year (31-Dec)
        return new DateTimeOffset(fiscalYear, 12, 31, 23, 59, 59, TimeSpan.Zero).AddYears(6);
    }
}
