# Cache

The parts that are the same in every backend. The stack's own file, `cache-stack.md`, has the code.

## 1. First, no cache

A cache adds a second truth. Look at the query (`data-sql` `query-review`), an index, the number of queries per request, and HTTP caching
(`Cache-Control`, `ETag`) before. Measure: which endpoint, how slow, how often the same answer.

## 2. Decide first

| Question | Default |
| --- | --- |
| How old may the answer be? | Ask the owner, per value. That is the lifetime. "Never" means no cache |
| Where? | In memory for values that rarely change and may differ between instances for the lifetime; Redis or Valkey when instances must share |
| What is never cached? | Prices and stock at the moment of buying, balances, permissions, anything an error in costs money |
| What happens when the cache is away? | The database answers. Check that it can carry the whole load; otherwise it is not a cache but a second database |

## 3. Rules

- **Cache-aside:** read the cache, otherwise load and store. Every value has a lifetime, also those that are removed on a change: a removal can be lost.
- **The key names everything the value depends on:** user or tenant, language, filters, page. A missing user in the key shows one customer
  another's data. That is the worst mistake here, and no test with one user finds it.
- **The key has a version.** Raise it when the shape of the value changes; during a deployment both versions read the cache.
- **Remove after the commit, never inside the transaction.** Between the two another request loads the old value and stores it again.
- **Remove, do not write the new value.** Two changes at the same time can arrive in the wrong order.
- **One load per key at a time.** When a popular value expires, a hundred requests would otherwise run the same slow query.
- **Lifetimes differ a little,** so that values stored together do not expire together.
- **A cache that is away or slow is an empty cache.** Short time limits (200 ms), and no request fails. The defaults of client libraries are
  seconds, a minute, or for ever.
- **Errors are not stored.** "Not found" may be, for a short time, when somebody asks for ids that do not exist.
- **Personal data in the cache is personal data:** lifetime, access, encryption on the way, and deletion of an account all apply. Put it in the
  data inventory.
- Sessions, locks and counters in Redis are not a cache: losing them has consequences. Give them another instance, or a memory policy that
  does not evict them (`noeviction`; a cache uses `allkeys-lru`).

## 4. Tests the project keeps

- [ ] Two users with the same request get their own answers.
- [ ] A change is visible to the next request.
- [ ] A change that is rolled back removes nothing too early, and one during a load does not leave the old value.
- [ ] A hundred parallel requests are one load.
- [ ] With the cache stopped, and with one that accepts connections and never answers, requests still succeed soon.
- [ ] A failed load is not stored.
