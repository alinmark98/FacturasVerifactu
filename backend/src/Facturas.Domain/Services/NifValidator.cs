using System.Text.RegularExpressions;

namespace Facturas.Domain.Services;

/// <summary>
/// Valida NIFs (personas físicas), NIEs (extranjeros) y CIFs (personas jurídicas) españoles.
///
/// Referencias:
///   - Real Decreto 338/1990 (NIF personas físicas)
///   - Orden EHA/962/2007 (estructura NIF/CIF)
///   - Algoritmo oficial AEAT de dígito de control
/// </summary>
public static class NifValidator
{
    private const string NifLetters = "TRWAGMYFPDXBNJZSQVHLCKE";

    // Letras válidas para el primer carácter de un CIF
    private static readonly HashSet<char> CifFirstLetters =
        new("ABCDEFGHJNPQRSUVW");

    // Para tipos P, Q, S, W el dígito de control es siempre letra
    private static readonly HashSet<char> CifLetterControlTypes =
        new("PQSW");

    // Para tipos A, B, E, H el dígito de control es siempre número
    private static readonly HashSet<char> CifDigitControlTypes =
        new("ABEH");

    private static readonly char[] CifControlLetters = "JABCDEFGHI".ToCharArray();

    /// <summary>
    /// Valida cualquier identificador fiscal español (NIF, NIE o CIF).
    /// </summary>
    /// <param name="taxId">Identificador a validar (se normaliza internamente).</param>
    /// <returns>True si el identificador es válido.</returns>
    public static bool IsValid(string? taxId)
    {
        if (string.IsNullOrWhiteSpace(taxId)) return false;
        var id = taxId.Trim().ToUpperInvariant();

        return IsValidNif(id) || IsValidNie(id) || IsValidCif(id);
    }

    /// <summary>
    /// Valida NIF de persona física: 8 dígitos + letra de control.
    /// Ejemplo válido: 12345678Z
    /// </summary>
    public static bool IsValidNif(string id)
    {
        if (!Regex.IsMatch(id, @"^\d{8}[A-Z]$")) return false;

        var number = int.Parse(id[..8]);
        var expectedLetter = NifLetters[number % 23];
        return id[8] == expectedLetter;
    }

    /// <summary>
    /// Valida NIE de extranjero: X/Y/Z + 7 dígitos + letra de control.
    /// Ejemplo válido: X1234567L
    /// </summary>
    public static bool IsValidNie(string id)
    {
        if (!Regex.IsMatch(id, @"^[XYZ]\d{7}[A-Z]$")) return false;

        var prefix = id[0] switch { 'X' => "0", 'Y' => "1", 'Z' => "2", _ => "0" };
        var number = int.Parse(prefix + id[1..8]);
        var expectedLetter = NifLetters[number % 23];
        return id[8] == expectedLetter;
    }

    /// <summary>
    /// Valida CIF de persona jurídica: letra tipo + 7 dígitos + dígito/letra control.
    /// Ejemplo válido: B12345678
    /// </summary>
    public static bool IsValidCif(string id)
    {
        if (id.Length != 9) return false;
        if (!CifFirstLetters.Contains(id[0])) return false;
        if (!Regex.IsMatch(id[1..8], @"^\d{7}$")) return false;

        // Calcular dígito de control sobre los 7 dígitos del cuerpo
        var digits = id[1..8];
        var sumOdd  = 0; // posiciones impares (1, 3, 5, 7) → índice 0, 2, 4, 6
        var sumEven = 0; // posiciones pares  (2, 4, 6)    → índice 1, 3, 5

        for (var i = 0; i < digits.Length; i++)
        {
            var d = digits[i] - '0';
            if (i % 2 == 0) // posición impar (base 1)
            {
                var doubled = d * 2;
                sumOdd += doubled > 9 ? doubled - 9 : doubled;
            }
            else
            {
                sumEven += d;
            }
        }

        var total      = sumOdd + sumEven;
        var unitDigit  = total % 10;
        var controlNum = unitDigit == 0 ? 0 : 10 - unitDigit;

        var lastChar = id[8];
        var cifType  = id[0];

        if (CifLetterControlTypes.Contains(cifType))
        {
            // Solo acepta letra
            return lastChar == CifControlLetters[controlNum];
        }

        if (CifDigitControlTypes.Contains(cifType))
        {
            // Solo acepta dígito
            return lastChar == '0' + controlNum;
        }

        // Resto de tipos: acepta tanto dígito como letra
        return lastChar == '0' + controlNum
            || lastChar == CifControlLetters[controlNum];
    }

    /// <summary>
    /// Devuelve un mensaje de error descriptivo o null si el NIF es válido.
    /// </summary>
    public static string? GetValidationError(string? taxId)
    {
        if (string.IsNullOrWhiteSpace(taxId))
            return "El NIF/CIF no puede estar vacío.";

        var id = taxId.Trim().ToUpperInvariant();

        if (id.Length < 8 || id.Length > 9)
            return $"El NIF/CIF '{taxId}' tiene una longitud incorrecta ({id.Length} caracteres; debe ser 8 o 9).";

        if (!IsValid(id))
            return $"El NIF/CIF '{taxId}' no es válido (dígito de control incorrecto o formato no reconocido).";

        return null;
    }
}
