using System.Security.Cryptography.X509Certificates;
using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

/// <summary>
/// AEAT-002 FIX: Added Estado field to distinguish between Correcto and AceptadoConErrores.
/// </summary>
public record AEATSubmissionResult(
    bool                  Success,
    string?               Csv,
    string                ResponseJson,
    IReadOnlyList<string> Errors,
    string?               Estado = null);

/// <summary>
/// SOAP client for AEAT VeriFactu web service communication.
/// </summary>
public interface IAEATService
{
    Task<AEATSubmissionResult> SubmitAltaAsync(
        InvoiceRecord      record,
        X509Certificate2?  certificate,
        CancellationToken  ct = default);

    Task<AEATSubmissionResult> SubmitAnulacionAsync(
        InvoiceRecord      record,
        X509Certificate2?  certificate,
        CancellationToken  ct = default);

    Task<bool> PingAsync(CancellationToken ct = default);
}
