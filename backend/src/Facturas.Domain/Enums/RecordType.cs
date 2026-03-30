namespace Facturas.Domain.Enums;

/// <summary>
/// Type of ledger record in the immutable invoice_records table.
/// </summary>
public enum RecordType
{
    /// <summary>High/Alta: a new invoice is issued.</summary>
    Alta = 1,

    /// <summary>Anulacion: an existing invoice is annulled.</summary>
    Anulacion = 2
}
