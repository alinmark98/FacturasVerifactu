using Facturas.Application.DTOs;

namespace Facturas.Application.Interfaces;

public interface IAnalyticsRepository
{
    /// <param name="granularity">"monthly" or "quarterly"</param>
    Task<RevenueAnalyticsDto> GetRevenueAsync(
        Guid issuerId, int year, string granularity, CancellationToken ct = default);

    Task<TaxEstimationDto> GetTaxEstimationAsync(
        Guid issuerId, int year, int quarter, CancellationToken ct = default);

    Task<InvoiceStatusAnalyticsDto> GetInvoiceStatusAsync(
        Guid issuerId, DateTimeOffset dateFrom, DateTimeOffset dateTo, CancellationToken ct = default);

    Task<CustomerAnalyticsDto> GetCustomerAnalyticsAsync(
        Guid issuerId, DateTimeOffset dateFrom, DateTimeOffset dateTo, int topN = 10, CancellationToken ct = default);
}
