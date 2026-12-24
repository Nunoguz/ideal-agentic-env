# Background jobs and the outbox

The parts that are the same in every backend. The stack's own file, `jobs-stack.md`, has the code.

A job is work that a request starts and does not wait for: a message, a report, a call to another system. The jobs table **is** the
outbox: the job is a row in the same database, written in the same transaction as the data. No order without its confirmation, and no
confirmation for an order that was rolled back.

## 1. Decide first

| Question | Default |
| --- | --- |
| Where do jobs live? | A table in the application's database. No broker to run, and the outbox is free. It carries hundreds of jobs per second |
| When is a broker right? | Several services consume the same events, or the table becomes the busiest one. Then the outbox stays, and its worker publishes to the broker |
| A library instead of this code? | Yes when the project has one, or needs a dashboard and cron expressions. Its enqueue must join your transaction; if it cannot, keep this table as the outbox in front of it |
| Where does the worker run? | In every instance of the service. A process of its own when jobs are heavy or need other limits |
| How long is a job tried? | 10 attempts, about an hour. Raise it for a partner that can be away for a day |
| Who hears about a job that was given up? | A named person, through an alert. Nobody reads a table |

## 2. Rules

- **At least once.** A worker can die after the effect and before it writes "finished". Every handler must survive a second run: the
  job's id is the key for the payment provider, a unique constraint stops the second row (`webhooks.md`, section 2).
- **Enqueue in the transaction of the data.** Before the commit another worker cannot see it; after a rollback it does not exist. A queue
  outside the database (Redis, a broker, memory) has neither property: that is what the outbox is for.
- **The payload holds ids, not the data.** The handler loads the current state. Personal data in payloads would need its own deletion.
- **A lease, not a flag.** "Running" as a status stays forever when the process is killed. Here a job that is taken is due again after its lease.
- **Every write names the attempt.** A worker that was paused for a minute must not close a job that another one has taken over.
- **A time limit for every attempt,** shorter than the lease, and passed on to every outgoing call.
- **Retries wait longer each time, with randomness.** Otherwise everything that failed together returns together, at the system that just came back.
- **Do not repeat what cannot succeed:** the record is gone, the address is invalid. End the job at once.
- **An attempt that kills the process counts too.** Attempts are counted when the job is taken, not when it fails.
- **During a deployment the old version runs too.** It takes only the kinds it knows. Change a payload in two steps: first the version that reads both.
- **The order is not guaranteed.** When it matters, the handler checks the current state, or one job plans the next.

## 3. Jobs at a time

Every instance may plan the same job: a unique key that contains the period (`daily-report:2026-12-23`) leaves one. For a time of day use the
time zone of the people it is for, and remember that on two days of the year an hour is missing or doubled. After a longer outage: decide
whether the missed runs are made up or skipped.

## 4. Operate

- **Alert on the age of the oldest job that is due,** not on the length of the queue. And on every job that is given up.
- Delete finished jobs after 30 days, with a job. Given-up jobs stay until somebody has decided.
- To run one again after the repair: set the attempts to 0, `run_at` to now, and clear the given-up time.
- Shut down in this order: take no new jobs, finish the running ones, close the database. The platform's grace period is longer than a job's time limit.

## 5. Tests the project keeps

- [ ] A transaction that is rolled back leaves no job.
- [ ] Several workers share the jobs, and each runs once (in parallel, against the real database).
- [ ] A failed job is not run at once, is tried again later, and is given up after the last attempt with an alert.
- [ ] A job whose worker died is taken over after the lease. One that kills its worker every time is given up.
- [ ] A handler that hangs is cut off, and its late end changes nothing.
- [ ] The same job run twice has one effect (for every handler).
- [ ] Two instances that plan the same scheduled job leave one.
- [ ] A shutdown finishes the running job.
