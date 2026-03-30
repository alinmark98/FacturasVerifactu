using System.Security.Cryptography.X509Certificates;
using Facturas.Domain.Entities;

namespace Facturas.Application.Interfaces;

public record AEATSubmissionResult(
    bool                  Success,
    string?               Csv,
    string                ResponseJson,
    IReadOnlyList<string> Errors);

/// <summary>
/// SOAP client for AEAT VeriFactu web service communication.
///
/// The caller resolves the issuer's certificate and passes it directly.
/// This allows the certificate to be sourced from either the OS cert store
/// or an encrypted database blob, with no coupling to either in this interface.
///
/// If <paramref name="certificate"/> is null the submission is attempted
/// without mTLS — the AEAT testing endpoint (prewww10) accepts this;
/// production requires a valid FNMT certificate.
/// </summary>
public interface IAEATService
{
    /// <summary>Submits an Alta (new invoice) record to AEAT VeriFactu.</summary>
    Task<AEATSubmissionResult> SubmitAltaAsync(
        InvoiceRecord      record,
        X509Certificate2?  certificate,
        CancellationToken  ct = default);

    /// <summary>Submits an Anulacion (cancellation) record to AEAT VeriFactu.</summary>
    Task<AEATSubmissionResult> SubmitAnulacionAsync(
        InvoiceRecord      record,
        X509Certificate2?  certificate,
        CancellationToken  ct = default);

    /// <summary>Checks connectivity against the AEAT endpoint.</summary>
    Task<bool> PingAsync(CancellationToken ct = default);
}
