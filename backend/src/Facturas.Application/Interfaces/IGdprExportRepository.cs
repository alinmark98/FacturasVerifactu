using Facturas.Application.DTOs;

namespace Facturas.Application.Interfaces;

public interface IGdprExportRepository
{
    Task<GdprExportDto> BuildExportAsync(Guid issuerId, CancellationToken ct = default);
}
