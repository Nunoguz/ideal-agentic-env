# Live updates

The page changes when something happens on the server. The stack's own file, `realtime-stack.md`, has the code.

## 1. Decide first

| Need | Use |
| --- | --- |
| The answer may be half a minute old | Polling. It needs nothing new; stop it while the page is hidden |
| The page should know that something changed | **Server-sent events with a hint** (below). The default |
| Text that arrives piece by piece | Server-sent events with the content |
| Many messages in both directions: a game, a shared document, typing | WebSocket |
| The person is not on the page | Push notification or e-mail |

## 2. A hint, not the data

The server sends only *what* changed ("orders"). The page then loads it with its normal request. That removes the hard parts:

- **Nothing can be lost.** The first event of every connection says "load everything". Whatever happened while the page was away is covered, with no
  list of events and no `Last-Event-ID`.
- **Rights are checked in one place,** in the normal request.
- **Order and repeats do not matter,** and ten changes become one hint. A slow page needs no growing buffer.

Send the content itself only when the hint is too slow. Then you need a stored list and `Last-Event-ID`, and one trap: numbers from a sequence are
given before the commit, so a lower number can appear after a higher one, and a reader that remembers "the last number" skips it.

## 3. Rules

- **The change is announced in its transaction,** and leaves the database at the commit. Announced earlier, the page loads the old data.
- **Several instances:** the page is connected to one, the change happens in another. A map in memory works on one developer's machine only.
- **The connection has a session check at its start, and then none.** End it after about 15 minutes; the browser connects again, and a sign-out,
  a changed role or a deleted account takes effect.
- **A heartbeat** every 20 seconds: proxies close silent connections, and the server notices pages that are gone.
- **Proxies must not collect the answer:** `X-Accel-Buffering: no` for nginx, no compression that buffers, `Cache-Control: no-store`.
- **A limit per user.** Every open page is a connection and memory.
- **End the streams when the service stops,** before it waits for its requests. Otherwise every deployment waits for the time limit.
- **After a restart everybody returns at the same moment.** The browser waits the time in `retry`; the loads behind it need a cache or enough database.
- **HTTP/2 in front.** With HTTP/1.1 a browser opens six connections per site, and six open pages stop the seventh completely.

In the browser: `new EventSource("/api/changes")`, on `changed` invalidate the queries of that topic (`stack-web` `feature`). It connects again by
itself after a lost connection, but **after any answer other than 200 it stops for ever**: on `error` with `readyState === EventSource.CLOSED`,
check the session and start a new one after a wait. It cannot send headers, so it needs a cookie session; a token never goes into the address.

## 4. WebSocket, when it is needed

- **CORS does not protect it.** Any site can open a WebSocket to you with the visitor's cookies: compare the `Origin` header with your own at the handshake.
- Validate every message with a schema, limit its size and the number per second, and check the rights **per message**, not only at the start.
- Ping and pong, a new connection with growing waits, and the same 15-minute rule for the session.
- Watch the outgoing buffer. A client that does not read fills the server's memory: close it.

## 5. Tests the project keeps

- [ ] A change reaches its user's page on another instance, after the commit. A rollback sends nothing.
- [ ] Another user's page gets nothing. Without a session there is no stream.
- [ ] After a lost connection, of the page or of the server to its database, the page loads everything.
- [ ] The stream ends after its age, and the server forgets the page.
- [ ] Open pages do not hold up a shutdown.
- [ ] A slow page gets each topic once.
- [ ] WebSocket: a foreign `Origin` is refused, and so is a message that is too large or not allowed.
