/* eslint-disable strict */
function run_test() {
  const { addDebuggerToGlobal } = ChromeUtils.importESModule(
    "moz-src:///devtools/platform/jsdebugger.sys.mjs"
  );
  addDebuggerToGlobal(globalThis);
  const g = createTestGlobal("test", {
    chrome: true,
  });
  const dbg = new Debugger();
  const gw = dbg.addDebuggee(g);

  // This is not a CCW.
  const completion = gw.executeInGlobal(`
    Object.defineProperty(this, "bar", {
      get: function() { return "bar"; },
      configurable: true,
      enumerable: true
    });
  `);
  assert(!("throw" in completion));

  const { XPCOMUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/XPCOMUtils.sys.mjs"
  );

  // This is a CCW.
  XPCOMUtils.defineLazyScriptGetter(
    g,
    "foo",
    "chrome://global/content/viewZoomOverlay.js"
  );

  // Neither scripted getter should be considered safe.
  assert(!DevToolsUtils.hasSafeGetter(gw.getOwnPropertyDescriptor("bar")));
  assert(!DevToolsUtils.hasSafeGetter(gw.getOwnPropertyDescriptor("foo")));

  // Create an object in a less privileged sandbox.
  const obj = gw.makeDebuggeeValue(
    Cu.waiveXrays(
      Cu.Sandbox(null).eval(`
    Object.defineProperty({}, "bar", {
      get: function() { return "bar"; },
      configurable: true,
      enumerable: true
    });
  `)
    )
  );

  // After waiving Xrays, the object has 2 wrappers. Both must be removed
  // in order to detect that the getter is not safe.
  assert(!DevToolsUtils.hasSafeGetter(obj.getOwnPropertyDescriptor("bar")));
}
