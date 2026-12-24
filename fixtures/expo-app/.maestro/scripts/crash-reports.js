// The debug screen puts an address, a reset link and a token into its errors. None of them may be in a report.
// Reports leave in the background, so wait for them. On Android they also wait until the phone says it has a network,
// and an emulator loses its network with the computer's, even while this server still answers.
const wanted = [/button failed for/, /render failed for/, /SIGABRT|SIGSEGV|SIGILL|SIGTRAP|EXC_|NativeCrash|RuntimeException/];
const read = () => json(http.get("http://localhost:4010/test/state").body).reports.filter((r) => /"type":"event"/.test(r));
const has = (re) => all.some((r) => re.test(r));
const end = Date.now() + 15000;
let all = read();
while (!wanted.every(has) && Date.now() < end) all = read();
output.reports = {
  js: has(wanted[0]),
  render: has(wanted[1]),
  native: has(wanted[2]),
  personal: ["ada@example", "abc123", "abc.def.ghi", "Water the plants"].filter((w) => all.some((r) => r.includes(w))).join(","),
};
