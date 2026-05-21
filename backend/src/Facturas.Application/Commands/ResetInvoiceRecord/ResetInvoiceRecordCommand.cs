using MediatR;

namespace Facturas.Application.Commands.ResetInvoiceRecord;

/// <summary>
/// CL-003: Re-queues a Rejected or Error InvoiceRecord for resubmission to AEAT.
/// Only the submission lifecycle state is modified; fiscal content is immutable.
/// </summary>
public sealed record ResetInvoiceRecordCommand(
    Guid   RecordId,
    Guid   IssuerId,
    string Reason,
    string UserId,
    string UserEmail,
    string? IpAddress) : IRequest<Guid>;
