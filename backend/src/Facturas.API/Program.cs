using System.Text;
using System.Threading.RateLimiting;
using Facturas.API.Middleware;
using Facturas.Infrastructure.Extensions;
using Facturas.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Serilog;
using Serilog.Events;

// ── Bootstrap logger (pre-DI) ─────────────────────────────────────────────────
Log.Logger = new LoggerConfiguration()
    .MinimumLevel.Override("Microsoft", LogEventLevel.Information)
    .Enrich.FromLogContext()
    .WriteTo.Console()
    .CreateBootstrapLogger();

try
{
    Log.Information("Starting Facturas API host");
    var builder = WebApplication.CreateBuilder(args);

    // ── Serilog ───────────────────────────────────────────────────────────────
    builder.Host.UseSerilog((context, services, configuration) =>
    {
        configuration
            .ReadFrom.Configuration(context.Configuration)
            .ReadFrom.Services(services)
            .Enrich.FromLogContext()
            .Enrich.WithMachineName()
            .Enrich.WithEnvironmentName()
            .WriteTo.Console(outputTemplate:
                "[{Timestamp:HH:mm:ss} {Level:u3}] {SourceContext}: {Message:lj}{NewLine}{Exception}")
            .WriteTo.File(
                path: "logs/facturas-.log",
                rollingInterval: RollingInterval.Day,
                retainedFileCountLimit: 30,
                outputTemplate:
                    "{Timestamp:yyyy-MM-dd HH:mm:ss.fff zzz} [{Level:u3}] {SourceContext}: {Message:lj}{NewLine}{Exception}");
    });

    // ── Validación de secretos críticos al arrancar ───────────────────────────
    // Bloquea el inicio si se detectan valores placeholder en producción.
    ValidateRequiredSecrets(builder.Configuration, builder.Environment);

    // ── Infrastructure (EF Core, repositories, services) ─────────────────────
    builder.Services.AddInfrastructure(builder.Configuration);

    // ── MediatR (CQRS handlers) ───────────────────────────────────────────────
    builder.Services.AddMediatR(cfg =>
    {
        cfg.RegisterServicesFromAssembly(
            typeof(Facturas.Application.Commands.CreateInvoice.CreateInvoiceCommand).Assembly);
    });

    // ── JWT Authentication ────────────────────────────────────────────────────
    var jwtSection = builder.Configuration.GetSection("Jwt");
    var jwtKey = jwtSection["Key"]
        ?? throw new InvalidOperationException("JWT Key not configured. Set Jwt:Key in configuration.");

    builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
        .AddJwtBearer(options =>
        {
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer           = true,
                ValidateAudience         = true,
                ValidateLifetime         = true,
                ValidateIssuerSigningKey = true,
                ValidIssuer              = jwtSection["Issuer"],
                ValidAudience            = jwtSection["Audience"],
                IssuerSigningKey         = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
                ClockSkew                = TimeSpan.FromSeconds(30)
            };

            options.Events = new JwtBearerEvents
            {
                OnAuthenticationFailed = ctx =>
                {
                    Log.Warning("JWT authentication failed: {Error}", ctx.Exception.Message);
                    return Task.CompletedTask;
                }
            };
        });

    builder.Services.AddAuthorization(options =>
    {
        // Explicit policy so [Authorize(Policy = "SuperAdmin")] also works
        // in addition to [Authorize(Roles = "SuperAdmin")].
        options.AddPolicy("SuperAdmin", policy =>
            policy.RequireRole("SuperAdmin"));
    });

    // ── Controllers ───────────────────────────────────────────────────────────
    builder.Services.AddControllers()
        .AddJsonOptions(opts =>
        {
            opts.JsonSerializerOptions.PropertyNamingPolicy =
                System.Text.Json.JsonNamingPolicy.CamelCase;
            opts.JsonSerializerOptions.Converters.Add(
                new System.Text.Json.Serialization.JsonStringEnumConverter());
        });

    // ── Swagger / OpenAPI ─────────────────────────────────────────────────────
    builder.Services.AddEndpointsApiExplorer();
    builder.Services.AddSwaggerGen(c =>
    {
        c.SwaggerDoc("v1", new OpenApiInfo
        {
            Title       = "Facturas API — VeriFactu Compliant",
            Version     = "v1",
            Description = """
                Production-grade Spanish invoicing SaaS.

                **Compliance:**
                - VeriFactu (Real Decreto 1007/2023)
                - Ley Antifraude 11/2021
                - Facturae 3.2.x
                - GDPR / RGPD

                **Security:** JWT Bearer token required on all endpoints.
                """,
            Contact = new OpenApiContact
            {
                Name  = "Facturas API Support",
                Email = "soporte@facturas.app"
            }
        });

        // JWT in Swagger UI
        c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
        {
            Name         = "Authorization",
            Type         = SecuritySchemeType.Http,
            Scheme       = "bearer",
            BearerFormat = "JWT",
            In           = ParameterLocation.Header,
            Description  = "Enter your JWT token. Example: **eyJhbGci...**"
        });

        c.AddSecurityRequirement(new OpenApiSecurityRequirement
        {
            {
                new OpenApiSecurityScheme
                {
                    Reference = new OpenApiReference
                    {
                        Type = ReferenceType.SecurityScheme,
                        Id   = "Bearer"
                    }
                },
                Array.Empty<string>()
            }
        });

        c.EnableAnnotations();

        // Include XML comments if available
        var xmlFile = $"{System.Reflection.Assembly.GetExecutingAssembly().GetName().Name}.xml";
        var xmlPath = Path.Combine(AppContext.BaseDirectory, xmlFile);
        if (File.Exists(xmlPath))
            c.IncludeXmlComments(xmlPath);
    });

    // ── Rate limiting — OWASP A07 / protección fuerza bruta ──────────────────
    builder.Services.AddRateLimiter(options =>
    {
        options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

        // Endpoints de autenticación: max 5 intentos / 15 minutos por IP
        options.AddFixedWindowLimiter("auth", limiterOptions =>
        {
            limiterOptions.PermitLimit              = 5;
            limiterOptions.Window                   = TimeSpan.FromMinutes(15);
            limiterOptions.QueueProcessingOrder     = QueueProcessingOrder.OldestFirst;
            limiterOptions.QueueLimit               = 0;
        });

        // API general: max 200 peticiones / minuto por IP
        options.AddFixedWindowLimiter("api", limiterOptions =>
        {
            limiterOptions.PermitLimit              = 200;
            limiterOptions.Window                   = TimeSpan.FromMinutes(1);
            limiterOptions.QueueProcessingOrder     = QueueProcessingOrder.OldestFirst;
            limiterOptions.QueueLimit               = 10;
        });

        // Admin endpoints: max 30 peticiones / minuto por IP
        // Stricter than the general API to limit information exposure.
        options.AddFixedWindowLimiter("admin", limiterOptions =>
        {
            limiterOptions.PermitLimit          = 30;
            limiterOptions.Window               = TimeSpan.FromMinutes(1);
            limiterOptions.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
            limiterOptions.QueueLimit           = 0;
        });
    });

    // ── CORS (configure for your frontend origin in production) ───────────────
    builder.Services.AddCors(options =>
    {
        options.AddPolicy("AllowFrontend", policy =>
        {
            var origins = builder.Configuration
                .GetSection("Cors:AllowedOrigins")
                .Get<string[]>() ?? ["http://localhost:5173"];

            policy.WithOrigins(origins)
                  .AllowAnyHeader()
                  .AllowAnyMethod()
                  .AllowCredentials();
        });
    });

    // ── HTTPS ─────────────────────────────────────────────────────────────────
    builder.Services.AddHsts(options =>
    {
        options.Preload           = true;
        options.IncludeSubDomains = true;
        options.MaxAge            = TimeSpan.FromDays(365);
    });

    // ═════════════════════════════════════════════════════════════════════════
    var app = builder.Build();
    // ═════════════════════════════════════════════════════════════════════════

    // ── Auto-migrate database at startup ──────────────────────────────────────
    // Uses context.Database.Migrate() — NOT EnsureCreated.
    // Idempotent: safe to call on every startup. Creates DB if it does not exist.
    await ApplyMigrationsAsync(app);

    // ── SuperAdmin seed ───────────────────────────────────────────────────────
    // Only runs when SuperAdmin:Email and SuperAdmin:Password are set in config.
    // Idempotent: skipped if an account with that email already exists.
    // SECURITY: Remove or clear SuperAdmin:Password from config after first run.
    await SeedSuperAdminAsync(app);

    // ── Middleware pipeline ───────────────────────────────────────────────────
    app.UseSerilogRequestLogging(opts =>
    {
        opts.MessageTemplate =
            "HTTP {RequestMethod} {RequestPath} responded {StatusCode} in {Elapsed:0.0000}ms";
        opts.EnrichDiagnosticContext = (diagnosticContext, httpContext) =>
        {
            diagnosticContext.Set("RequestHost", httpContext.Request.Host.Value);
            diagnosticContext.Set("UserAgent", httpContext.Request.Headers.UserAgent.ToString());
        };
    });

    app.UseMiddleware<ExceptionHandlingMiddleware>();

    // ── Headers de seguridad HTTP — OWASP Secure Headers Project ─────────────
    app.Use(async (context, next) =>
    {
        var h = context.Response.Headers;

        // Previene ataques XSS y controla recursos cargables
        h["Content-Security-Policy"] =
            "default-src 'self'; " +
            "script-src 'self'; " +
            "style-src 'self' 'unsafe-inline'; " +
            "img-src 'self' data: blob:; " +
            "font-src 'self'; " +
            "connect-src 'self'; " +
            "frame-ancestors 'none'; " +
            "base-uri 'self'; " +
            "form-action 'self'";

        // Previene clickjacking
        h["X-Frame-Options"] = "DENY";

        // Previene MIME-sniffing
        h["X-Content-Type-Options"] = "nosniff";

        // Controla información enviada en Referer
        h["Referrer-Policy"] = "strict-origin-when-cross-origin";

        // Deshabilita funcionalidades innecesarias
        h["Permissions-Policy"] = "geolocation=(), microphone=(), camera=(), payment=()";

        // HSTS ya configurado por app.UseHsts() en producción ✅
        await next();
    });

    // Rate limiting middleware
    app.UseRateLimiter();

    if (app.Environment.IsDevelopment())
    {
        app.UseSwagger();
        app.UseSwaggerUI(c =>
        {
            c.SwaggerEndpoint("/swagger/v1/swagger.json", "Facturas API v1");
            c.RoutePrefix         = string.Empty; // Swagger at root
            c.DocumentTitle       = "Facturas API — VeriFactu";
            c.DisplayRequestDuration();
            c.EnableDeepLinking();
        });
    }
    else
    {
        app.UseHsts();
    }

    app.UseCors("AllowFrontend");
    if (!app.Environment.IsDevelopment())
        app.UseHttpsRedirection();
    app.UseAuthentication();
    app.UseAuthorization();
    app.MapControllers();

    // Health check endpoint (unauthenticated)
    app.MapGet("/health", () => Results.Ok(new
    {
        Status    = "Healthy",
        Timestamp = DateTimeOffset.UtcNow,
        Version   = "1.0.0"
    })).AllowAnonymous();

    await app.RunAsync();
}
catch (Exception ex) when (ex is not HostAbortedException)
{
    Log.Fatal(ex, "Host terminated unexpectedly");
}
finally
{
    await Log.CloseAndFlushAsync();
}

// ── Secret validation helper ──────────────────────────────────────────────────
static void ValidateRequiredSecrets(IConfiguration config, IWebHostEnvironment env)
{
    var errors = new List<string>();

    // En producción, bloquear completamente si hay placeholders
    var isProduction = env.IsProduction();

    var jwtKey = config["Jwt:Key"] ?? "";
    if (jwtKey.StartsWith("CHANGE_ME") || jwtKey.Length < 32)
    {
        var msg = "Jwt:Key no está configurada o es demasiado corta (mínimo 32 bytes). " +
                  "Generar con: openssl rand -base64 32";
        if (isProduction) errors.Add(msg);
        else Log.Warning("⚠️  CONFIGURACIÓN INSEGURA: {Msg}", msg);
    }

    var masterKey = config["CertificateProtection:MasterKey"] ?? "";
    if (string.IsNullOrWhiteSpace(masterKey))
    {
        var msg = "CertificateProtection:MasterKey está vacía. " +
                  "Generar con: openssl rand -base64 32";
        if (isProduction) errors.Add(msg);
        else Log.Warning("⚠️  CONFIGURACIÓN INSEGURA: {Msg}", msg);
    }

    var softwareNif = config["AEAT:SoftwareNif"] ?? "";
    if (softwareNif.Contains("PENDIENTE") || string.IsNullOrWhiteSpace(softwareNif))
    {
        var msg = "AEAT:SoftwareNif no está configurado. Registrar el SIF en AEAT " +
                  "(Orden HAC/1177/2024 Art. 8) y configurar el NIF del fabricante.";
        if (isProduction) errors.Add(msg);
        else Log.Warning("⚠️  VERIFACTU: {Msg}", msg);
    }

    var connStr = config.GetConnectionString("DefaultConnection") ?? "";
    if (connStr.Contains("CHANGE_ME"))
    {
        var msg = "ConnectionStrings:DefaultConnection contiene un placeholder. " +
                  "Configurar como variable de entorno en producción.";
        if (isProduction) errors.Add(msg);
        else Log.Warning("⚠️  CONFIGURACIÓN INSEGURA: {Msg}", msg);
    }

    if (errors.Count > 0)
    {
        Log.Fatal("❌ La aplicación no puede iniciarse en Production con configuración insegura:");
        foreach (var error in errors)
            Log.Fatal("   → {Error}", error);
        throw new InvalidOperationException(
            "Configuración de producción inválida. Revisar los logs para más detalles.");
    }
}

// ── SuperAdmin seed ───────────────────────────────────────────────────────────
static async Task SeedSuperAdminAsync(WebApplication app)
{
    var config = app.Services.GetRequiredService<IConfiguration>();
    var email    = config["SuperAdmin:Email"];
    var password = config["SuperAdmin:Password"];

    if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
        return; // Not configured — skip

    using var scope  = app.Services.CreateScope();
    var db     = scope.ServiceProvider.GetRequiredService<FacturasDbContext>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();

    var exists = await db.Issuers.AnyAsync(i => i.Email == email.ToLowerInvariant());
    if (exists)
    {
        logger.LogInformation("SuperAdmin account already exists — skipping seed");
        return;
    }

    var issuer = Facturas.Domain.Entities.Issuer.Create(
        taxId:       "ADMIN0000",
        name:        "Super Admin",
        address:     "Plataforma",
        postalCode:  "00000",
        city:        "Madrid",
        provinceCode:"M",
        email:       email);

    // Hash password using the same PBKDF2-SHA256 scheme as AuthController
    var salt = System.Security.Cryptography.RandomNumberGenerator.GetBytes(16);
    var hash = System.Security.Cryptography.Rfc2898DeriveBytes.Pbkdf2(
        password, salt, 100_000,
        System.Security.Cryptography.HashAlgorithmName.SHA256, 32);
    issuer.SetPasswordHash($"{Convert.ToBase64String(salt)}:{Convert.ToBase64String(hash)}");

    // Promote to SuperAdmin via direct EF Core update after insert
    db.Issuers.Add(issuer);
    await db.SaveChangesAsync();

    // Set is_super_admin = true directly (no domain method exposed intentionally)
    await db.Database.ExecuteSqlRawAsync(
        "UPDATE issuers SET is_super_admin = true WHERE id = {0}", issuer.Id);

    logger.LogWarning(
        "✅ SuperAdmin account created: {Email}. " +
        "IMPORTANT: Remove SuperAdmin:Password from appsettings after first run.",
        email);
}

// ── Migration helper ──────────────────────────────────────────────────────────
static async Task ApplyMigrationsAsync(WebApplication app)
{
    using var scope = app.Services.CreateScope();
    var db     = scope.ServiceProvider.GetRequiredService<FacturasDbContext>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();

    try
    {
        logger.LogInformation("Applying EF Core migrations…");

        // One-time fix: rename duplicate migration ID in history (20240110000000 → 20240110000001).
        // Two migrations were accidentally created with the same timestamp; this corrects the DB record.
        // Guard prevents duplicate-key error if the target ID already exists (fix already applied).
        await db.Database.ExecuteSqlRawAsync("""
            UPDATE "__EFMigrationsHistory"
            SET "MigrationId" = '20240110000001_AddSuperAdmin'
            WHERE "MigrationId" = '20240110000000_AddSuperAdmin'
              AND NOT EXISTS (
                SELECT 1 FROM "__EFMigrationsHistory"
                WHERE "MigrationId" = '20240110000001_AddSuperAdmin'
              );
            """);

        // Creates the database if it does not exist, then applies all pending migrations.
        // This is equivalent to running: dotnet ef database update
        await db.Database.MigrateAsync();

        logger.LogInformation("Migrations applied successfully");
    }
    catch (Exception ex)
    {
        logger.LogCritical(ex, "Failed to apply database migrations. Aborting startup.");
        throw;
    }
}
