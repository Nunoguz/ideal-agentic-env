// The debug screen puts an address, a reset link and a token into its errors. None of them may be in a report.
const all = json(http.get("http://localhost:4010/test/state").body).reports.filter((r) => /"type":"event"/.test(r));
const has = (re) => all.some((r) => re.test(r));
output.reports = {
  js: has(/button failed for/),
  render: has(/render failed for/),
  native: has(/SIGABRT|SIGSEGV|SIGILL|SIGTRAP|EXC_|NativeCrash|RuntimeException/),
  personal: ["ada@example", "abc123", "abc.def.ghi", "Water the plants"].filter((w) => all.some((r) => r.includes(w))).join(","),
};
