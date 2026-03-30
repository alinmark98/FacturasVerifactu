namespace Facturas.Application.Interfaces;

public interface IUnitOfWork : IAsyncDisposable
{
    Task<int> SaveChangesAsync(CancellationToken ct = default);
    Task BeginTransactionAsync(CancellationToken ct = default);
    Task CommitTransactionAsync(CancellationToken ct = default);
    Task RollbackTransactionAsync(CancellationToken ct = default);

    /// <summary>
    /// Executes <paramref name="operation"/> inside a transaction that is compatible
    /// with the configured EF Core execution strategy (e.g. NpgsqlRetryingExecutionStrategy).
    /// Use this instead of BeginTransactionAsync/CommitTransactionAsync whenever
    /// EnableRetryOnFailure is active.
    /// </summary>
    Task<T> ExecuteInTransactionAsync<T>(Func<Task<T>> operation, CancellationToken ct = default);
}
