using Facturas.Domain.Enums;

namespace Facturas.Application.DTOs;

public record InvoiceDto(
    Guid                        Id,
    Guid                        IssuerId,
    Guid                        CustomerId,
    string                      SeriesCode,
    string?                     InvoiceNumber,  // Null while Draft
    InvoiceType                 InvoiceType,
    InvoiceStatus               Status,
    DateTimeOffset              IssueDate,
    DateTimeOffset?             OperationDate,
    string                      CurrencyCode,
    decimal                     ExchangeRate,
    decimal                     TotalTaxableBase,
    decimal                     TotalTaxAmount,
    decimal                     TotalWithholdingAmount,
    decimal                     TotalAmount,
    string?                     Notes,
    Guid?                       RectifiedInvoiceId,
    string?                     RectificationReason,
    DateTimeOffset              CreatedAt,
    IReadOnlyList<InvoiceLineDto> Lines,
    string                      CustomerName,
    string                      CustomerTaxId,
    string                      CustomerAddress,
    string                      CustomerPostalCode,
    string                      CustomerCity,
    string?                     AeatRejectionError);  // Raw AEAT response JSON when Rejected/Error

public record CreateInvoiceDto(
    Guid                              IssuerId,
    Guid                              CustomerId,
    string                            SeriesCode,
    // InvoiceNumber is intentionally absent: the backend generates it atomically
    // via IInvoiceSeriesRepository.AcquireNextNumberAsync (RD 1007/2023 Art. 3.9).
    InvoiceType                       InvoiceType,
    DateTimeOffset                    IssueDate,
    IReadOnlyList<CreateInvoiceLineDto> Lines,
    DateTimeOffset?                   OperationDate = null,
    string                            CurrencyCode  = "EUR",
    decimal                           ExchangeRate  = 1m,
    string?                           Notes         = null,
    Guid?                             RectifiedInvoiceId   = null,
    string?                           RectificationReason  = null,
    string?                           RectificationMethod  = null);  // "Substitution" | "Differences"

public record InvoiceListDto(
    Guid           Id,
    string?        InvoiceNumber,  // Null while Draft
    string         SeriesCode,
    InvoiceType    InvoiceType,
    InvoiceStatus  Status,
    DateTimeOffset IssueDate,
    decimal        TotalAmount,
    string         CurrencyCode,
    DateTimeOffset CreatedAt,
    string         CustomerName,
    string         CustomerTaxId,
    Guid?          RectifiedInvoiceId);

// Paginated response for the invoice list endpoint
public record PaginatedInvoicesDto(
    IReadOnlyList<InvoiceListDto> Items,
    int             Page,
    int             PageSize,
    int             TotalCount,
    int             TotalPages,
    InvoiceStatsDto Stats);

public record InvoiceStatsDto(
    int     TotalIssuedThisMonth,
    decimal TotalAmountThisMonth,
    int     PendingInvoices,
    int     AcceptedByAeat);

// CA-003: Cursor-based ledger page response
public record LedgerPageDto(
    IReadOnlyList<LedgerEntryDto> Items,
    long? NextCursor,
    bool  HasMore);

// VeriFactu ledger entry — one record from the hash chain with invoice metadata
public record LedgerEntryDto(
    Guid            RecordId,
    Guid            InvoiceId,
    string          FullNumber,
    string          CustomerName,
    string          CustomerTaxId,
    DateTimeOffset  IssueDate,
    decimal         TotalAmount,
    InvoiceStatus   Status,
    RecordType      RecordType,
    long            SequenceNumber,
    string          ContentHash,
    string          PreviousHash,
    SubmissionState SubmissionState,
    DateTimeOffset? SubmittedAt,
    string?         AeatCsv,
    DateTimeOffset  CreatedAt,
    string?         AeatResponseJson);  // Full AEAT response — populated on Rejected/Error/Accepted
