namespace Facturas.Application.DTOs;

// ── Revenue ───────────────────────────────────────────────────────────────────

public sealed record RevenuePeriodDto(
    string  Period,           // "2024-01" | "2024-Q1" | "2024"
    decimal Revenue,          // Sum(TotalTaxableBase) — base imponible neta
    decimal VatCollected,     // Sum(TotalTaxAmount)
    decimal IrpfWithheld,     // Sum(TotalWithholdingAmount)
    decimal TotalInvoiced,    // Sum(TotalAmount)
    int     InvoiceCount
);

public sealed record RevenueComparisonDto(
    RevenuePeriodDto  Current,
    RevenuePeriodDto? Previous,    // null if no data for previous year
    decimal           GrowthRate   // percentage vs previous year
);

public sealed record RevenueAnalyticsDto(
    IReadOnlyList<RevenuePeriodDto> Periods,
    RevenueComparisonDto            Comparison
);

// ── Tax Estimation ────────────────────────────────────────────────────────────

public sealed record VatBreakdownDto(
    decimal Rate,     // 21 | 10 | 4 | ...
    decimal Base,     // taxable base at this rate
    decimal Amount    // IVA amount at this rate
);

/// <summary>
/// Modelo 303 — Declaración trimestral del IVA (Ley 37/1992, art. 164).
/// </summary>
public sealed record Modelo303Dto(
    int     Year,
    int     Quarter,
    IReadOnlyList<VatBreakdownDto> VatDevengado,   // IVA collected per rate
    decimal TotalVatDevengado,
    decimal TotalVatDeducible,    // 0 until expense module exists
    decimal Resultado             // positive = A ingresar; negative = A compensar/devolver
);

/// <summary>
/// Modelo 130 — Pago fraccionado IRPF (art. 109 RIRPF, estimación directa).
/// YTD = acumulado del 01/01 al último día del trimestre declarado.
/// Formula: MAX(0 ; 20% × RendimientoNetoYtd − RetencionesYtd)
/// </summary>
public sealed record Modelo130Dto(
    int     Year,
    int     Quarter,
    decimal IngresosTrimestre,      // revenue only in this quarter
    decimal IngresosYtd,            // revenue from Jan-1 to quarter-end
    decimal GastosYtd,              // 0 until expense module (shown as future placeholder)
    decimal RendimientoNetoYtd,     // IngresosYtd − GastosYtd
    decimal RetencionesYtd,         // IRPF withheld by clients YTD
    decimal CuotaEstimada,          // MAX(0, 20% × RendimientoNeto − Retenciones)
    string  DueDate                 // "20/04/YYYY" etc.
);

public sealed record TaxEstimationDto(
    Modelo303Dto Modelo303,
    Modelo130Dto Modelo130,
    decimal      IrpfWithheldThisQuarter  // clients already deducted this from your payments
);

// ── Invoice Status ────────────────────────────────────────────────────────────

public sealed record InvoiceStatusCountDto(int Count, decimal Amount);

public sealed record InvoiceStatusAnalyticsDto(
    InvoiceStatusCountDto Draft,
    InvoiceStatusCountDto Issued,
    InvoiceStatusCountDto Submitted,
    InvoiceStatusCountDto Accepted,
    InvoiceStatusCountDto Rejected,
    InvoiceStatusCountDto Cancelled,
    int    TotalCount,
    decimal TotalAmount,
    double LateRatio,               // fraction of invoices >30 days old not yet closed
    double AvgDaysToAcceptance      // avg days IssueDate → VeriFactu AcknowledgedAt
);

// ── Customer Analytics ────────────────────────────────────────────────────────

public sealed record CustomerRevenueDto(
    Guid    CustomerId,
    string  CustomerName,
    string  CustomerTaxId,
    decimal Revenue,
    decimal Percentage,     // % of total revenue in the selected period
    int     InvoiceCount,
    decimal AvgInvoice,
    bool    IsNew           // true if their very first invoice ever falls within the period
);

public sealed record CustomerAnalyticsDto(
    IReadOnlyList<CustomerRevenueDto> TopCustomers,
    int     TotalCustomers,
    int     NewCustomers,
    int     ReturningCustomers,
    decimal TotalRevenue,
    CustomerRevenueDto? TopCustomer
);
