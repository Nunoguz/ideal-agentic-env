using Fixture.Api.Caching;
using Fixture.Api.Infrastructure;
using Fixture.Api.Items;
using Fixture.Api.Jobs;
using Fixture.Api.Live;
using Fixture.Api.Webhooks;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddProblemDetails();
builder.Services.AddValidation();
builder.Services.AddDbContext<FixtureDbContext>(o => o.UseSqlServer(builder.Configuration.GetConnectionString("Default")));
builder.Services.AddHealthChecks();
builder.Services.AddOpenApi();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<Once>();
builder.Services.AddJobs();
builder.Services.AddSingleton<Changes>().AddHostedService<ChangePoller>();
builder.Services.AddAppCache(builder.Configuration.GetConnectionString("Redis"));

var app = builder.Build();

app.UseExceptionHandler();
app.MapHealthChecks("/health/live");
app.MapItemEndpoints();
if (app.Environment.IsDevelopment()) app.MapOpenApi();

app.Run();

/// <summary>The entry point, public for WebApplicationFactory.</summary>
public partial class Program;
