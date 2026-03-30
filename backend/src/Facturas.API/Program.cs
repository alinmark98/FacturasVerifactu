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

    builder.Services.AddAuthorization();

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

    app.UseHttpsRedirection();
    app.UseCors("AllowFrontend");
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

// ── Migration helper ──────────────────────────────────────────────────────────
static async Task ApplyMigrationsAsync(WebApplication app)
{
    using var scope = app.Services.CreateScope();
    var db     = scope.ServiceProvider.GetRequiredService<FacturasDbContext>();
    var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();

    try
    {
        logger.LogInformation("Applying EF Core migrations…");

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
