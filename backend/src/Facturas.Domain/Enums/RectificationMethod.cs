namespace Facturas.Domain.Enums;

/// <summary>
/// Método de rectificación — RD 1619/2012 Art. 15.
/// Obligatorio para todas las facturas de tipo R1–R5.
/// </summary>
public enum RectificationMethod
{
    /// <summary>
    /// Por sustitución: la rectificativa sustituye íntegramente a la original.
    /// Se emite con los datos correctos completos. La original queda sin efecto.
    /// </summary>
    Substitution = 1,

    /// <summary>
    /// Por diferencias: la rectificativa expresa únicamente el importe de la
    /// rectificación (diferencia entre el importe correcto y el consignado en
    /// la factura original).
    /// </summary>
    Differences = 2
}
