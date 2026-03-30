using Facturas.Application.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Facturas.Infrastructure.Persistence;

public sealed class UnitOfWork : IUnitOfWork
{
    private readonly FacturasDbContext _context;
    private IDbContextTransaction? _transaction;

    public UnitOfWork(FacturasDbContext context)
        => _context = context;

    public Task<int> SaveChangesAsync(CancellationToken ct = default)
        => _context.SaveChangesAsync(ct);

    public async Task BeginTransactionAsync(CancellationToken ct = default)
        => _transaction = await _context.Database.BeginTransactionAsync(ct);

    public async Task CommitTransactionAsync(CancellationToken ct = default)
    {
        if (_transaction is null)
            throw new InvalidOperationException("No active transaction to commit.");
        await _transaction.CommitAsync(ct);
        await _transaction.DisposeAsync();
        _transaction = null;
    }

    public async Task RollbackTransactionAsync(CancellationToken ct = default)
    {
        if (_transaction is null) return;
        await _transaction.RollbackAsync(ct);
        await _transaction.DisposeAsync();
        _transaction = null;
    }

    public Task<T> ExecuteInTransactionAsync<T>(Func<Task<T>> operation, CancellationToken ct = default)
    {
        return _context.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            _transaction = await _context.Database.BeginTransactionAsync(ct);
            try
            {
                var result = await operation();
                await _transaction.CommitAsync(ct);
                await _transaction.DisposeAsync();
                _transaction = null;
                return result;
            }
            catch
            {
                await _transaction.RollbackAsync(ct);
                await _transaction.DisposeAsync();
                _transaction = null;
                throw;
            }
        });
    }

    public async ValueTask DisposeAsync()
    {
        if (_transaction is not null)
            await _transaction.DisposeAsync();
        await _context.DisposeAsync();
    }
}
