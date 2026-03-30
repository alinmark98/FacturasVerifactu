using System.Text.Json;
using Facturas.Domain.Exceptions;
using Microsoft.AspNetCore.Mvc;

namespace Facturas.API.Middleware;

/// <summary>
/// Global exception handler that converts domain and infrastructure exceptions
/// into RFC 7807 ProblemDetails responses.
/// Ensures no internal stack traces leak to API consumers.
/// </summary>
public sealed class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    private static readonly JsonSerializerOptions _jsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public ExceptionHandlingMiddleware(
        RequestDelegate next,
        ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (InvoiceImmutabilityException ex)
        {
            _logger.LogWarning(ex, "Immutability violation attempt for record {RecordId}", ex.RecordId);
            await WriteProblemAsync(context, StatusCodes.Status422UnprocessableEntity,
                "Invoice Immutability Violation", ex.Message, ex.Code);
        }
        catch (DomainException ex)
        {
            _logger.LogWarning(ex, "Domain rule violation: {Code}", ex.Code);
            var status = ex.Code switch
            {
                var c when c.EndsWith("_NOT_FOUND")     => StatusCodes.Status404NotFound,
                var c when c.EndsWith("_DUPLICATE")     => StatusCodes.Status409Conflict,
                var c when c.Contains("DUPLICATE")      => StatusCodes.Status409Conflict,
                var c when c.EndsWith("_REQUIRED")      => StatusCodes.Status400BadRequest,
                var c when c.EndsWith("_INVALID")       => StatusCodes.Status400BadRequest,
                var c when c.Contains("INVALID")        => StatusCodes.Status400BadRequest,
                var c when c.Contains("TRANSITION")     => StatusCodes.Status422UnprocessableEntity,
                _ => StatusCodes.Status422UnprocessableEntity
            };
            await WriteProblemAsync(context, status, "Business Rule Violation", ex.Message, ex.Code);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            // Client disconnected — not an error
            _logger.LogDebug("Request cancelled by client");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled exception processing {Method} {Path}",
                context.Request.Method, context.Request.Path);
            await WriteProblemAsync(context,
                StatusCodes.Status500InternalServerError,
                "Internal Server Error",
                "An unexpected error occurred. Please contact support.",
                "INTERNAL_ERROR");
        }
    }

    private static Task WriteProblemAsync(
        HttpContext context, int statusCode, string title, string detail, string errorCode)
    {
        context.Response.ContentType = "application/problem+json";
        context.Response.StatusCode = statusCode;

        var problem = new ProblemDetails
        {
            Status = statusCode,
            Title = title,
            Detail = detail,
            Instance = context.Request.Path
        };
        problem.Extensions["errorCode"] = errorCode;
        problem.Extensions["traceId"] = context.TraceIdentifier;

        return context.Response.WriteAsync(
            JsonSerializer.Serialize(problem, _jsonOptions));
    }
}
