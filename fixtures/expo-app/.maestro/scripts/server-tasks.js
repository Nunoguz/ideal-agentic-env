// What the server holds, for an assertion: a green list on the phone does not prove that anything was sent.
output.tasks = json(http.get("http://localhost:4010/test/state").body).tasks.map((t) => `${t.title}:${t.done}`).join(",");
