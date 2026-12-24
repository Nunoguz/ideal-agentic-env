# Module boundaries in one .NET project

In one project the compiler does not separate features: `internal` means the whole assembly. This test does. It reads the compiled code,
method bodies included, and needs no package. This plugin's CI compiles it and proves that it finds every kind of use.

## The convention

- A module is a namespace directly under the root: `<Name>.Api.Features.Loans`.
- Types directly in that namespace are its public API: the service, DTOs, events. Other modules use only these.
- `<Name>.Api.Features.Loans.Internal` is private: entities, repositories, helpers. Endpoints can be there too.
- Modules do not use each other in a circle. Break one with an event, or move the shared part into a third module.
- `Infrastructure` (the `DbContext`, clients) is not a module and may see everything. Through it a module can still reach another module's
  tables; the entity is internal, so the test finds that too.

## The test

```csharp file=dotnet-sqlserver/tests/Fixture.Api.Tests/ModuleBoundaryTests.cs
namespace Fixture.Api.Tests;

public sealed class ModuleBoundaryTests
{
    [Fact]
    public void Modules_use_only_the_public_types_of_other_modules()
    {
        var problems = ModuleBoundaries.Check(typeof(Program).Assembly, "Fixture.Api", shared: ["Infrastructure", "Migrations"]);
        Assert.True(problems.Count == 0, string.Join(Environment.NewLine, problems));
    }
}
```

With the layout of `aspnetcore-service.md` the root is `"<Name>.Api.Features"` and `shared` is not needed.

## The check

```csharp file=dotnet-sqlserver/tests/Fixture.Api.Tests/ModuleBoundaries.cs
using System.Reflection;
using System.Reflection.Emit;

namespace Fixture.Api.Tests;

/// <summary>
/// Checks the modules of a modular monolith in the compiled code, method bodies included. A module is a namespace directly under
/// the root. Its own types are its public API; `Internal` and everything below belongs to the module alone.
/// </summary>
public static class ModuleBoundaries
{
    private const BindingFlags Declared = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static | BindingFlags.DeclaredOnly;

    private static readonly Dictionary<short, OpCode> Codes =
        typeof(OpCodes).GetFields(BindingFlags.Public | BindingFlags.Static).Select(f => (OpCode)f.GetValue(null)!).ToDictionary(c => c.Value);

    /// <summary>What is wrong, or an empty list. `shared` names the namespaces that are not modules, such as Infrastructure.</summary>
    public static IReadOnlyList<string> Check(Assembly assembly, string root, params string[] shared)
    {
        string[] PathOf(Type type) => type.Namespace is { } ns && ns.StartsWith(root + ".", StringComparison.Ordinal) ? ns[(root.Length + 1)..].Split('.') : [];
        string? ModuleOf(Type type) => PathOf(type) is [var module, ..] && !shared.Contains(module) ? module : null;

        var problems = new SortedSet<string>(StringComparer.Ordinal);
        var uses = new SortedDictionary<string, SortedSet<string>>(StringComparer.Ordinal);
        foreach (var type in assembly.GetTypes())
        {
            if (ModuleOf(type) is not { } from) continue;
            foreach (var used in UsedBy(type).SelectMany(Parts).Where(u => u.Assembly == assembly))
            {
                if (ModuleOf(used) is not { } to || to == from) continue;
                if (!uses.TryGetValue(from, out var targets)) uses[from] = targets = new SortedSet<string>(StringComparer.Ordinal);
                targets.Add(to);
                if (PathOf(used) is [_, "Internal", ..]) problems.Add($"{Outermost(type)} uses {Outermost(used)}, which is internal to {to}");
            }
        }
        foreach (var module in uses.Keys)
            if (WayBack(module, module, uses, []) is { } way && way.Min(StringComparer.Ordinal) == module)
                problems.Add($"cycle: {string.Join(" -> ", way)}");
        return [.. problems];
    }

    private static List<string>? WayBack(string at, string start, SortedDictionary<string, SortedSet<string>> uses, HashSet<string> seen)
    {
        foreach (var next in uses.TryGetValue(at, out var targets) ? targets : [])
        {
            if (next == start) return [at, start];
            if (seen.Add(next) && WayBack(next, start, uses, seen) is { } rest) return [at, .. rest];
        }
        return null;
    }

    private static string? Outermost(Type type)
    {
        while (type.DeclaringType is { } outer) type = outer;
        return type.FullName;
    }

    /// <summary>`List&lt;Order[]&gt;` is List and Order.</summary>
    private static IEnumerable<Type> Parts(Type? type) => type switch
    {
        null => [],
        { HasElementType: true } => Parts(type.GetElementType()),
        { IsGenericParameter: true } => [],
        { IsGenericType: true, IsGenericTypeDefinition: false } => type.GetGenericArguments().SelectMany(Parts).Append(type.GetGenericTypeDefinition()),
        _ => [type],
    };

    private static IEnumerable<Type?> UsedBy(Type type)
    {
        IEnumerable<Type?> found = [type.BaseType, .. type.GetInterfaces(), .. AttributeTypes(type)];
        foreach (var argument in type.GetGenericArguments().Where(a => a.IsGenericParameter)) found = found.Concat(argument.GetGenericParameterConstraints());
        foreach (var field in type.GetFields(Declared)) found = found.Append(field.FieldType).Concat(AttributeTypes(field));
        foreach (var method in type.GetMethods(Declared).Cast<MethodBase>().Concat(type.GetConstructors(Declared)))
            found = found.Concat(AttributeTypes(method)).Concat(Signature(method)).Concat(Body(type, method));
        return found;
    }

    private static IEnumerable<Type?> AttributeTypes(MemberInfo member) =>
        member.GetCustomAttributesData().SelectMany(a => a.ConstructorArguments.Concat(a.NamedArguments.Select(n => n.TypedValue)).Select(v => v.Value as Type).Append(a.AttributeType));

    private static IEnumerable<Type?> Signature(MethodBase method) =>
        method.GetParameters().Select(p => p.ParameterType).Append((method as MethodInfo)?.ReturnType);

    private static IEnumerable<Type?> Body(Type type, MethodBase method)
    {
        if (method.GetMethodBody() is not { } body || body.GetILAsByteArray() is not { } il) yield break;
        foreach (var local in body.LocalVariables) yield return local.LocalType;
        for (var at = 0; at < il.Length;)
        {
            var code = Codes[il[at] == 0xFE ? (short)(0xFE00 | il[++at]) : il[at]];
            at++;
            if (code.OperandType is OperandType.InlineType or OperandType.InlineMethod or OperandType.InlineField or OperandType.InlineTok)
            {
                var member = type.Module.ResolveMember(BitConverter.ToInt32(il, at), type.GetGenericArguments(), method.IsGenericMethod ? method.GetGenericArguments() : null);
                yield return member as Type ?? member?.DeclaringType;
                if (member is FieldInfo field) yield return field.FieldType;
                if (member is MethodBase called)
                {
                    foreach (var used in Signature(called)) yield return used;
                    foreach (var argument in called.IsGenericMethod ? called.GetGenericArguments() : []) yield return argument;
                }
            }
            at += code.OperandType switch
            {
                OperandType.InlineNone => 0,
                OperandType.ShortInlineBrTarget or OperandType.ShortInlineI or OperandType.ShortInlineVar => 1,
                OperandType.InlineVar => 2,
                OperandType.InlineI8 or OperandType.InlineR => 8,
                OperandType.InlineSwitch => 4 + (4 * BitConverter.ToInt32(il, at)),
                _ => 4,
            };
        }
    }
}
```

- It does not see constants (`const`) and `nameof`: the compiler replaces them with their value.
- An existing project with many findings: fix them module by module. Until then compare with a committed list that may only get shorter.
- Several projects with `Loans` and `Loans.Contracts` let the compiler do the same. Choose that when teams release modules separately.
