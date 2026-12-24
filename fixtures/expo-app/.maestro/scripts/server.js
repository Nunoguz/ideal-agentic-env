// `WHAT`: "away" (every request gets a 503), "back", or "ended" (the server ends every session).
const base = "http://localhost:4010/test";
if (WHAT === "away") http.post(`${base}/fail?status=503&times=100000`, { body: "" });
if (WHAT === "back") http.post(`${base}/fail?status=0&times=0`, { body: "" });
if (WHAT === "ended") http.post(`${base}/end-sessions`, { body: "" });
