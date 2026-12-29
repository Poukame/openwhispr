const test = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { createRoot } = require("react-dom/client");
const {
  createRendererServer,
  installBrowserGlobals,
  installHookDom,
} = require("../lib/rendererTestHarness");

async function mount(testContext, { enable = async () => ({ success: true }) } = {}) {
  // Last registered runs first, so the hook unmounts before the DOM goes away.
  const cleanup = [];
  const t = { after: (callback) => cleanup.push(callback) };
  testContext.after(async () => {
    for (const callback of cleanup.reverse()) await callback();
  });
  let report;
  const state = { toasts: [], dismissed: [] };
  installBrowserGlobals(t, {
    window: {
      electronAPI: {
        onAutoLearnUnreadable: (callback) => {
          report = callback;
          return () => {};
        },
        enableDesktopAccessibility: enable,
      },
    },
  });
  const container = installHookDom(t);
  const vite = await createRendererServer(t);
  const { useMainProcessNotifications } = await vite.ssrLoadModule(
    "/hooks/useMainProcessNotifications.tsx"
  );
  const toast = (options) => {
    state.toasts.push(options);
    return `toast-${state.toasts.length}`;
  };
  const dismiss = (id) => state.dismissed.push(id);
  const translate = (key) => key.replace("app.toasts.autoLearnUnreadable.", "");
  function Harness() {
    useMainProcessNotifications({ toast, dismiss, t: translate });
    return null;
  }
  const root = createRoot(container);
  await React.act(async () => root.render(React.createElement(Harness)));
  t.after(() => React.act(async () => root.unmount()));
  return { ...state, report: (reason) => report({ reason }) };
}

test("accessibility off offers to turn it on, then asks to restart the app", async (t) => {
  let calls = 0;
  const view = await mount(t, {
    enable: async () => {
      calls += 1;
      return { success: true };
    },
  });
  view.report("accessibility-off");
  const [notice] = view.toasts;
  assert.equal(notice.description, "accessibilityOff");
  assert.deepEqual(
    notice.actions.map((action) => action.label),
    ["turnOn", "dontShowAgain"]
  );
  assert.equal(calls, 0);

  await notice.actions[0].onClick();
  assert.equal(calls, 1);
  assert.deepEqual(view.dismissed, ["toast-1"]);
  assert.equal(view.toasts[1].title, "turnedOn");
});

test("a failed switch says so", async (t) => {
  const view = await mount(t, {
    enable: async () => {
      throw new Error("no bus");
    },
  });
  view.report("accessibility-off");
  await view.toasts[0].actions[0].onClick();
  assert.equal(view.toasts[1].title, "turnOnFailed");
});

test("an unreadable field only explains, and Don't show again is kept", async (t) => {
  const view = await mount(t);
  view.report("no-field");
  assert.equal(view.toasts[0].description, "noField");
  assert.deepEqual(
    view.toasts[0].actions.map((action) => action.label),
    ["dontShowAgain"]
  );
  view.toasts[0].actions[0].onClick();
  view.report("accessibility-off");
  assert.equal(view.toasts.length, 1);
});
