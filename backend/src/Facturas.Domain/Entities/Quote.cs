using Facturas.Domain.Enums;
using Facturas.Domain.Exceptions;

namespace Facturas.Domain.Entities;

/// <summary>
/// Represents a budget/presupuesto. Unlike invoices, quotes are mutable:
/// they can be edited, accepted, rejected or cancelled at any time.
/// Quotes are NOT subject to VeriFactu compliance.
/// </summary>
public sealed class Quote : BaseEntity
{
    public Guid    IssuerId    { get; private set; }
    public Guid    CustomerId  { get; private set; }
    public string  QuoteNumber { get; private set; } = default!;
    public string  SeriesCode  { get; private set; } = default!;

    public DateTimeOffset IssueDate       { get; private set; }
    public DateTimeOffset? ExpiryDate     { get; private set; }
    public DateTimeOffset? OperationDate  { get; private set; }

    public QuoteStatus Status  { get; private set; } = QuoteStatus.Draft;

    public string  CurrencyCode { get; private set; } = "EUR";
    public decimal ExchangeRate { get; private set; } = 1m;

    public decimal TotalTaxableBase { get; private set; }
    public decimal TotalTaxAmount   { get; private set; }
    public decimal TotalAmount      { get; private set; }

    public string? Notes { get; private set; }

    // ── Navigation ────────────────────────────────────────────────────────────
    public Issuer?   Issuer   { get; private set; }
    public Customer? Customer { get; private set; }

    private readonly List<QuoteLine> _lines = [];
    public IReadOnlyCollection<QuoteLine> Lines => _lines.AsReadOnly();

    private Quote() { }

    public static Quote Create(
        Guid   issuerId,
        Guid   customerId,
        string seriesCode,
        string quoteNumber,
        DateTimeOffset issueDate,
        IEnumerable<QuoteLine> lines,
        string  currencyCode   = "EUR",
        decimal exchangeRate   = 1m,
        DateTimeOffset? expiryDate    = null,
        DateTimeOffset? operationDate = null,
        string? notes = null)
    {
        if (string.IsNullOrWhiteSpace(seriesCode))
            throw new DomainException("QUOTE_SERIES_REQUIRED", "Series code is required.");
        if (string.IsNullOrWhiteSpace(quoteNumber))
            throw new DomainException("QUOTE_NUMBER_REQUIRED", "Quote number is required.");

        var quote = new Quote
        {
            IssuerId      = issuerId,
            CustomerId    = customerId,
            SeriesCode    = seriesCode.Trim().ToUpperInvariant(),
            QuoteNumber   = quoteNumber.Trim(),
            IssueDate     = issueDate,
            ExpiryDate    = expiryDate,
            OperationDate = operationDate,
            CurrencyCode  = currencyCode.Trim().ToUpperInvariant(),
            ExchangeRate  = exchangeRate,
            Notes         = notes?.Trim(),
            Status        = QuoteStatus.Draft
        };

        quote._lines.AddRange(lines);
        quote.RecalculateTotals();

        return quote;
    }

    public void Update(
        Guid   customerId,
        string seriesCode,
        string quoteNumber,
        DateTimeOffset issueDate,
        IEnumerable<QuoteLine> newLines,
        string  currencyCode   = "EUR",
        decimal exchangeRate   = 1m,
        DateTimeOffset? expiryDate    = null,
        DateTimeOffset? operationDate = null,
        string? notes = null)
    {
        if (Status != QuoteStatus.Draft)
            throw new DomainException("QUOTE_NOT_EDITABLE",
                "Only Draft quotes can be edited.");

        CustomerId    = customerId;
        SeriesCode    = seriesCode.Trim().ToUpperInvariant();
        QuoteNumber   = quoteNumber.Trim();
        IssueDate     = issueDate;
        ExpiryDate    = expiryDate;
        OperationDate = operationDate;
        CurrencyCode  = currencyCode.Trim().ToUpperInvariant();
        ExchangeRate  = exchangeRate;
        Notes         = notes?.Trim();

        _lines.Clear();
        _lines.AddRange(newLines);
        RecalculateTotals();
    }

    public void Accept()
    {
        if (Status != QuoteStatus.Draft && Status != QuoteStatus.Sent)
            throw new DomainException("QUOTE_INVALID_TRANSITION",
                "Only Draft or Sent quotes can be accepted.");
        Status = QuoteStatus.Accepted;
    }

    public void MarkAsSent()
    {
        if (Status != QuoteStatus.Draft)
            throw new DomainException("QUOTE_INVALID_TRANSITION",
                "Only Draft quotes can be marked as Sent.");
        Status = QuoteStatus.Sent;
    }

    public void Reject()
    {
        if (Status != QuoteStatus.Draft && Status != QuoteStatus.Sent)
            throw new DomainException("QUOTE_INVALID_TRANSITION",
                "Only Draft or Sent quotes can be rejected.");
        Status = QuoteStatus.Rejected;
    }

    public void Cancel()
    {
        if (Status == QuoteStatus.Cancelled)
            throw new DomainException("QUOTE_ALREADY_CANCELLED", "Quote is already cancelled.");
        Status = QuoteStatus.Cancelled;
    }

    private void RecalculateTotals()
    {
        TotalTaxableBase = _lines.Sum(l => l.TaxableBase);
        TotalTaxAmount   = _lines.Sum(l => l.TaxAmount);
        TotalAmount      = _lines.Sum(l => l.TotalAmount);
    }
}
