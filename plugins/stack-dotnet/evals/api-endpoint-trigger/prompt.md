---
description: The stack-dotnet:api-endpoint skill runs for a request it is meant for.
plugins: ["../..", "../../../core"]
max_turns: 4
allowed_tools: [Read, Glob, Grep, Skill]
---

Add a POST /api/orders endpoint to our ASP.NET Core API that creates an order.
