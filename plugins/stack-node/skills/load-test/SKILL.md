---
name: load-test
description: Measure how much traffic a backend carries, with k6 - a scenario from the real use of the API, thresholds for latency and errors, a run against this machine or a listed staging host, and the search for the first bottleneck. Never against production. Use when asked for a load, stress or performance test of an API, how many users or requests it can take, or whether it survives a campaign.
---

# Load test

Run it with `scripts/load-test.mjs` of this skill, never with `k6 run` directly: the script refuses every target that is not this machine or a staging host the
project has listed.

1. **Ask what must hold.** Requests per second at the busiest minute (from the access log or analytics; otherwise users per day and requests per visit), the
   growth or the campaign to plan for, and how slow is too slow. No number, no test: "fast" has no result.
2. **Choose the target.**
   - *This machine:* a production build, a database with as many rows as production (`data-sql` `seed-data`, synthetic). Good for comparing before and after.
     The absolute numbers are this laptop's.
   - *Staging:* add the exact name to `.claude/ideal-agentic-env.json`, `"loadTest": { "stagingHosts": ["api.staging.example.com"] }`. Ask first: who else uses
     it, does it share a database with production, and which real services does it call? Mail, payment and SMS are switched off or replaced. A yes for one run
     is a yes for that run.
   - A port on this machine can be a tunnel to production (`ssh -L`, `kubectl port-forward`). Check what listens there.
3. **Write the scenario.** Copy `templates/scenario.js.tmpl` to `load/scenario.js` and replace the requests: the three to five that make up most of the traffic, in
   their real proportion, with different ids. One id again and again measures the cache. Rate limits count one address here: raise them for the test account in
   the test configuration, never in the code.
4. **Run,** from small to large:

   ```bash
   node "<skill>/scripts/load-test.mjs" --url http://127.0.0.1:3000 --profile smoke
   node "<skill>/scripts/load-test.mjs" --url http://127.0.0.1:3000 --profile load --rate 50 --duration 3m
   node "<skill>/scripts/load-test.mjs" --url http://127.0.0.1:3000 --profile stress --rate 400 --duration 5m
   ```

   `smoke` proves the scenario, `load` the expected peak, `stress` climbs to the rate and shows where it breaks. Staging also needs
   `--confirm-staging <host>`: add it only after the user's yes for this run.
5. **Read the result.** Exit 0: the thresholds held. Exit 1: they did not. Look at the 95th and 99th percentile, never at the average. `dropped` requests mean the
   service or this machine could not keep up, and the real latency is worse than shown. Run it twice; a difference below a tenth is noise.
6. **Find the first bottleneck,** while the test runs: CPU of the service and of the database, waiting connections in the pool, the slowest queries (`data-sql`
   `query-review`), event loop or thread pool, memory. Change one thing, run again, keep it only when the number moves.
7. **Write it down** in `docs/load/<date>.md`: the target, the machine, the rate, the percentiles, the limit and what set it. Commit the scenario.

k6 is one binary (`brew install k6`, `winget install k6`, or the package for Linux). Ask before installing. Nothing is sent to k6's paid cloud.
