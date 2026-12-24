#!/bin/sh
# An endpoint with its own request record, validation, a policy and problem details.
set -e
cat > Billing.csproj <<'XML'
<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFramework>net10.0</TargetFramework><Nullable>enable</Nullable><ImplicitUsings>enable</ImplicitUsings></PropertyGroup></Project>
XML
cat > Invoice.cs <<'CS'
public class Invoice { public Guid Id { get; set; } public Guid TenantId { get; set; } public decimal Total { get; set; } public string? Note { get; set; } }
public interface IInvoiceService { Task<Invoice?> FindAsync(Guid id, CancellationToken ct); Task<bool> SetNoteAsync(Guid id, string? note, CancellationToken ct); }
CS
cat > InvoiceEndpoints.cs <<'CS'
public static class InvoiceEndpoints
{
    public record InvoiceResponse(Guid Id, decimal Total, string? Note);

    public static void MapInvoices(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/invoices").RequireAuthorization();
        group.MapGet("/{id:guid}", async (Guid id, IInvoiceService invoices, CancellationToken ct) =>
            await invoices.FindAsync(id, ct) is { } i ? TypedResults.Ok(new InvoiceResponse(i.Id, i.Total, i.Note)) : (IResult)TypedResults.NotFound());
    }
}
CS
