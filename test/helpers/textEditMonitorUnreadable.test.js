const test = require("node:test");
const assert = require("node:assert/strict");

const TextEditMonitor = require("../../src/helpers/textEditMonitor");

function monitorOn(platform) {
  const monitor = new TextEditMonitor();
  monitor.platform = platform;
  const reasons = [];
  monitor.on("target-unreadable", ({ reason }) => reasons.push(reason));
  return {
    reasons,
    monitor,
    read(line) {
      monitor.currentOriginalText = "hello";
      monitor._handleProcessLine(line);
    },
  };
}

test("a Linux field that can't be read is reported with its reason", () => {
  const { monitor, reasons, read } = monitorOn("linux");
  read("ACCESSIBILITY_OFF");
  read("NO_ELEMENT");
  assert.deepEqual(reasons, ["accessibility-off", "no-field"]);
  assert.equal(monitor.currentOriginalText, null);
});

test("terminals, password fields and empty fields stop monitoring silently", () => {
  const { monitor, reasons, read } = monitorOn("linux");
  for (const line of ["UNSUPPORTED", "NO_VALUE"]) {
    read(line);
    assert.equal(monitor.currentOriginalText, null);
  }
  assert.deepEqual(reasons, []);
});

test("other platforms never report an unreadable field", () => {
  for (const platform of ["darwin", "win32"]) {
    const { reasons, read } = monitorOn(platform);
    read("NO_ELEMENT");
    assert.deepEqual(reasons, []);
  }
});

test("a verdict that arrives after monitoring stopped is not reported", () => {
  const { monitor, reasons } = monitorOn("linux");
  monitor._handleProcessLine("NO_ELEMENT");
  assert.deepEqual(reasons, []);
});

test("accessibility is only ever turned on from Linux", async () => {
  const { monitor } = monitorOn("win32");
  assert.equal(await monitor.enableAccessibility(), false);
});
