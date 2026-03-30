namespace Facturas.Domain.Enums;

/// <summary>
/// Spanish indirect tax regime types.
/// </summary>
public enum TaxType
{
    IVA = 1,   // Impuesto sobre el Valor Añadido (mainland + Balearics)
    IGIC = 2,  // Impuesto General Indirecto Canario (Canary Islands)
    IPSI = 3   // Impuesto sobre la Producción, los Servicios y la Importación (Ceuta/Melilla)
}
