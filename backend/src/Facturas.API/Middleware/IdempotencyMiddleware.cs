using System.Net;
using System.Text;
using Microsoft.Extensions.Caching.Memory;

namespace Facturas.API.Middleware;

/// <summary>
/// Enforces idempotency for POST requests that include an Idempotency-Key header.
/// If a key has been seen before and the original request succeeded (2xx), the cached
/// response body and status code are returned without executing the handler again.
///
/// Cache TTL: 24 hours — long enough to cover any realistic retry window.
/// Only POST requests are guarded; GET/PUT/PATCH/DELETE are naturally idempotent.
/// </summary>
public sealed class IdempotencyMiddleware
{
    private static readonly TimeSpan CacheTtl = TimeSpan.FromHours(24);
    private const string HeaderName = "Idempotency-Key";

    private readonly RequestDelegate _next;
    private readonly IMemoryCache    _cache;
    private readonly ILogger<IdempotencyMiddleware> _logger;

    public IdempotencyMiddleware(
        RequestDelegate next,
        IMemoryCache cache,
        ILogger<IdempotencyMiddleware> logger)
    {
        _next   = next;
        _cache  = cache;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext ctx)
    {
        // Only guard POST requests with the header present
        if (!HttpMethods.IsPost(ctx.Request.Method) ||
            !ctx.Request.Headers.TryGetValue(HeaderName, out var keyValues))
        {
            await _next(ctx);
            return;
        }

        var key = keyValues.ToString().Trim();
        if (string.IsNullOrEmpty(key) || key.Length > 128)
        {
            await _next(ctx);
            return;
        }

        var cacheKey = $"idempotency:{key}";

        if (_cache.TryGetValue(cacheKey, out CachedResponse? cached) && cached is not null)
        {
            _logger.LogInformation("Idempotency hit for key {Key}, returning cached {Status}", key, cached.StatusCode);
            ctx.Response.StatusCode  = cached.StatusCode;
            ctx.Response.ContentType = cached.ContentType;
            ctx.Response.Headers["X-Idempotency-Replayed"] = "true";
            await ctx.Response.Body.WriteAsync(cached.Body);
            return;
        }

        // Buffer the response so we can inspect and cache it
        var originalBody = ctx.Response.Body;
        using var buffer = new MemoryStream();
        ctx.Response.Body = buffer;

        try
        {
            await _next(ctx);
        }
        finally
        {
            ctx.Response.Body = originalBody;
        }

        var responseBytes = buffer.ToArray();
        await originalBody.WriteAsync(responseBytes);

        // Only cache successful responses (201 Created or 200 OK)
        var status = ctx.Response.StatusCode;
        if (status is >= 200 and < 300)
        {
            _cache.Set(cacheKey, new CachedResponse(status, ctx.Response.ContentType ?? "application/json", responseBytes),
                new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = CacheTtl, Size = responseBytes.Length + 256 });

            _logger.LogDebug("Idempotency key {Key} cached (status {Status}, {Bytes} bytes)", key, status, responseBytes.Length);
        }
    }

    private sealed record CachedResponse(int StatusCode, string ContentType, byte[] Body);
}
