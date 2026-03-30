namespace Facturas.Domain.Enums;

/// <summary>
/// Invoice types as defined by AEAT VeriFactu specification.
/// F1: Standard invoice; F2: Simplified; F3: Summary (tickets);
/// R1–R5: Corrective/rectifying invoices.
/// </summary>
public enum InvoiceType
{
    F1 = 1,  // Factura completa
    F2 = 2,  // Factura simplificada (ticket)
    F3 = 3,  // Factura emitida en sustitución de facturas simplificadas
    R1 = 11, // Rectificativa por errores fundados en derecho
    R2 = 12, // Rectificativa por art. 80.1
    R3 = 13, // Rectificativa por art. 80.2
    R4 = 14, // Rectificativa por art. 80.6 y otras
    R5 = 15  // Rectificativa simplificada
}
