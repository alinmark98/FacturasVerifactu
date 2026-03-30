namespace Facturas.Domain.Exceptions;

/// <summary>
/// Thrown when an attempt is made to modify or delete an immutable invoice record.
/// VeriFactu (RD 1007/2023) strictly prohibits modification of issued invoice records.
/// </summary>
public sealed class InvoiceImmutabilityException : DomainException
{
    public Guid RecordId { get; }

    public InvoiceImmutabilityException(Guid recordId)
        : base(
            "INVOICE_IMMUTABILITY_VIOLATION",
            $"Invoice record '{recordId}' cannot be modified or deleted. " +
            "VeriFactu (RD 1007/2023) mandates an append-only ledger. " +
            "To correct an invoice, issue a rectifying invoice (R1–R5).")
    {
        RecordId = recordId;
    }
}
