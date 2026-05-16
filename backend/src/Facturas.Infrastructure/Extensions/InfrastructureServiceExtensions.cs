using Facturas.Application.Interfaces;
using Facturas.Infrastructure.Persistence;
using Facturas.Infrastructure.Persistence.Repositories;
using Facturas.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Facturas.Infrastructure.Extensions;

public static class InfrastructureServiceExtensions
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        // ── EF Core / PostgreSQL ──────────────────────────────────────────────
        // AddDbContextFactory (Scoped) registers both IDbContextFactory<T> and T itself
        // as scoped services. Repositories that inject FacturasDbContext directly keep
        // working; AnalyticsRepository additionally injects the factory to fan-out
        // independent read queries across separate contexts in parallel.
        services.AddDbContextFactory<FacturasDbContext>(options =>
        {
            options.UseNpgsql(
                configuration.GetConnectionString("DefaultConnection"),
                npgsql =>
                {
                    npgsql.MigrationsAssembly(typeof(FacturasDbContext).Assembly.FullName);
                    npgsql.EnableRetryOnFailure(
                        maxRetryCount: 5,
                        maxRetryDelay: TimeSpan.FromSeconds(30),
                        errorCodesToAdd: null);
                });

            // In development, log all SQL
            if (configuration.GetValue<bool>("Logging:EnableDetailedSql"))
                options.EnableSensitiveDataLogging().EnableDetailedErrors();
        }, ServiceLifetime.Scoped);

        // ── Repositories ──────────────────────────────────────────────────────
        services.AddScoped<IInvoiceRepository, InvoiceRepository>();
        services.AddScoped<IInvoiceRecordRepository, InvoiceRecordRepository>();
        services.AddScoped<IInvoiceSeriesRepository, InvoiceSeriesRepository>();
        services.AddScoped<IIssuerRepository, IssuerRepository>();
        services.AddScoped<ITenantUserRepository, TenantUserRepository>();
        services.AddScoped<ICustomerRepository, CustomerRepository>();
        services.AddScoped<IAuditLogRepository, AuditLogRepository>();
        services.AddScoped<IQuoteRepository, QuoteRepository>();
        services.AddScoped<IProductRepository, ProductRepository>();
        services.AddScoped<IOAuthProviderRepository, OAuthProviderRepository>();
        services.AddScoped<IAnalyticsRepository, AnalyticsRepository>();
        services.AddScoped<IGdprExportRepository, GdprExportRepository>();
        services.AddScoped<IUnitOfWork, UnitOfWork>();

        // ── Guest document generation (stateless, no DB) ──────────────────────
        // IPdfService / PdfService kept for potential future server-side PDF use.
        // Guest PDF is currently generated client-side (pdfExport.ts) so this
        // registration is intentionally inactive — GuestDocumentService only returns XML.
        services.AddScoped<IGuestDocumentService, GuestDocumentService>();

        // ── Feature gating ────────────────────────────────────────────────────
        // Stateless — singleton is safe and avoids allocation per request.
        services.AddSingleton<IFeatureGateService, FeatureGateService>();

        // ── Domain services ───────────────────────────────────────────────────
        services.AddSingleton<IHashService, HashService>();
        // CertificateProtector must be registered before CertificateStore (it is a dependency)
        services.AddSingleton<ICertificateProtector, CertificateProtector>();
        services.AddSingleton<ICertificateStore, CertificateStore>();
        services.AddScoped<IFacturaeXmlService, FacturaeXmlService>();
        services.AddSingleton<IQrCodeService, QrCodeService>();
        services.AddTransient<IEmailService, SmtpEmailService>();
        services.AddHostedService<RetentionComplianceService>();

        // AEATService is singleton because it owns cached HttpClient instances
        // (one per issuer certificate thumbprint). Scoped services (repositories)
        // must NOT be injected into it — it only depends on ICertificateStore and IConfiguration.
        services.AddSingleton<IAEATService, AEATService>();

        // Worker outbox: procesa registros Pending cada 5 minutos (RD 1007/2023 Art. 12)
        services.AddHostedService<VeriFactuSubmissionWorker>();

        return services;
    }
}
