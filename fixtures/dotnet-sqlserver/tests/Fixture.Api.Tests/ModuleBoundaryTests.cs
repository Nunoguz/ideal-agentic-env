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
