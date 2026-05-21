using System.Collections.Concurrent;
using Microsoft.Extensions.Caching.Memory;

namespace Facturas.API.Middleware;

/// <summary>
/// PG-005: Idempotency middleware — prevents duplicate state mutations on HTTP retry.
///
/// Usage: include an Idempotency-Key header on POST/PATCH requests.
/// The first successful 2xx response is cached for 24 hours.
/// Subsequent requests with the same key+path return the cached response immediately.
///
/// FIXES vs original implementation:
///   - Cache key now scoped to path (prevents cross-endpoint key collision).
///   - Per-key SemaphoreSlim prevents concurrent duplicate requests from both
///     reaching the handler (double-execution on simultaneous retries).
/// </summary>
public sealed class IdempotencyMiddleware
{
    // Per-key locks — not cleaned up (memory bounded by cache TTL + typical request volume).
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> _locks = new();

    private static readonly TimeSpan CacheTtl = TimeSpan.FromHours(24);
    private const string HeaderName   = "Idempotency-Key";
    private const string ReplayHeader = "X-Idempotency-Replayed";
    private const int    MaxKeyLength = 255;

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
        // Only guard non-idempotent methods that carry an Idempotency-Key header
        if ((!HttpMethods.IsPost(ctx.Request.Method) && !HttpMethods.IsPatch(ctx.Request.Method)) ||
            !ctx.Request.Headers.TryGetValue(HeaderName, out var keyValues))
        {
            await _next(ctx);
            return;
        }

        var key = keyValues.ToString().Trim();
        if (string.IsNullOrEmpty(key) || key.Length > MaxKeyLength)
        {
            await _next(ctx);
            return;
        }

        // Scope to path: same key on different endpoints must not collide
        var cacheKey = $"idp:{ctx.Request.Path}:{key}";

        // Fast path: cached response already available
        if (await TryReplayAsync(ctx, cacheKey))
            return;

        // Slow path: acquire per-key semaphore to prevent concurrent duplicate execution
        var semaphore = _locks.GetOrAdd(cacheKey, _ => new SemaphoreSlim(1, 1));
        await semaphore.WaitAsync(ctx.RequestAborted);
        try
        {
            // Double-check after acquiring the lock
            if (await TryReplayAsync(ctx, cacheKey))
                return;

            await ExecuteAndCacheAsync(ctx, cacheKey, key);
        }
        finally
        {
            semaphore.Release();
        }
    }

    private async Task<bool> TryReplayAsync(HttpContext ctx, string cacheKey)
    {
        if (!_cache.TryGetValue(cacheKey, out CachedResponse? cached) || cached is null)
            return false;

        ctx.Response.StatusCode  = cached.StatusCode;
        ctx.Response.ContentType = cached.ContentType;
        ctx.Response.Headers[ReplayHeader] = "true";
        await ctx.Response.Body.WriteAsync(cached.Body);

        _logger.LogInformation(
            "Idempotency replay: key={Key} → {Status}", cacheKey, cached.StatusCode);
        return true;
    }

    private async Task ExecuteAndCacheAsync(HttpContext ctx, string cacheKey, string key)
    {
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

        // Cache only successful responses — errors must not be replayed as successes
        var status = ctx.Response.StatusCode;
        if (status is >= 200 and < 300)
        {
            _cache.Set(
                cacheKey,
                new CachedResponse(status, ctx.Response.ContentType ?? "application/json", responseBytes),
                new MemoryCacheEntryOptions
                {
                    AbsoluteExpirationRelativeToNow = CacheTtl,
                    Size = responseBytes.Length + 256
                });

            _logger.LogDebug(
                "Idempotency cached: key={Key}, status={Status}, bytes={Bytes}",
                key, status, responseBytes.Length);
        }
    }

    private sealed record CachedResponse(int StatusCode, string ContentType, byte[] Body);
}
