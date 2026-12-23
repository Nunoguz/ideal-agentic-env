#pragma warning disable CA1812, CA1822, CA1852, IDE0130 // small types that exist only to break the rules
using System.Globalization;

namespace Fixture.Api.Tests
{
    /// <summary>The check itself, on the modules at the end of this file.</summary>
    public sealed class ModuleBoundariesOwnTests
    {
        [Fact]
        public void Every_way_to_use_an_internal_type_is_found()
        {
            var problems = ModuleBoundaries.Check(typeof(ModuleBoundariesOwnTests).Assembly, "Sample", shared: "Infrastructure");
            string[] users = ["Attributed", "CallsInAnAsyncLambda", "Derived", "FieldOfAGenericType", "OnlyInTheBody", "Queries"];
            Assert.Equal([.. users.Select(u => $"Sample.Billing.{u} uses Sample.Orders.Internal.OrderRow, which is internal to Orders"), "cycle: Billing -> Orders -> Billing"], problems);
        }
    }
}

namespace Sample.Orders
{
    public sealed record Order(Guid Id);

    public static class OrderService
    {
        public static Order Find(Guid id) => new(new Internal.OrderRow { Id = id }.Id);

        public static string Invoice() => new Billing.Good().ToString() ?? "";
    }
}

namespace Sample.Orders.Internal
{
    public class OrderRow
    {
        public Guid Id { get; set; }

        public static int Count() => 0;
    }
}

namespace Sample.Infrastructure
{
    public sealed class Database
    {
        public IQueryable<T> Set<T>() => Array.Empty<T>().AsQueryable();

        public Orders.Internal.OrderRow Row => new();
    }
}

namespace Sample.Billing
{
    public sealed class Good
    {
        public Orders.Order Order { get; } = Orders.OrderService.Find(Guid.Empty);
    }

    [AttributeUsage(AttributeTargets.Class)]
    public sealed class ForAttribute(Type type) : Attribute
    {
        public Type Type => type;
    }

    [For(typeof(Orders.Internal.OrderRow))]
    public sealed class Attributed;

    public sealed class Derived : Orders.Internal.OrderRow;

    public sealed class FieldOfAGenericType
    {
        public Dictionary<string, Orders.Internal.OrderRow[]> Rows { get; } = [];
    }

    public sealed class OnlyInTheBody
    {
        public string Count(int kind) => kind switch
        {
            0 => "a",
            1 => "b",
            2 => "c",
            3 => 5_000_000_000L.ToString(CultureInfo.InvariantCulture),
            4 => 0.5.ToString(CultureInfo.InvariantCulture),
            _ => Orders.Internal.OrderRow.Count().ToString(CultureInfo.InvariantCulture),
        };
    }

    public sealed class CallsInAnAsyncLambda
    {
        public Func<Task<int>> Work => async () =>
        {
            await Task.Yield();
            return Orders.Internal.OrderRow.Count();
        };
    }

    public sealed class Queries
    {
        public int Count(Infrastructure.Database database) => database.Set<Orders.Internal.OrderRow>().Count();
    }
}
