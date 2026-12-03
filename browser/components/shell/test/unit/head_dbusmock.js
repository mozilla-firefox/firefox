/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */
"use strict";

// Helpers for running tests against a mock of an XDG desktop portal, using
// dbusmock on a D-Bus session of the test's own.

/* exported portalBusName, portalObjectPath, addObjectMethod, addMethodMethod,
            emitSignalDetailedMethod, getCallsMethod, clearCallsMethod,
            resetMethod, gdbusCmd, callDbusMethod, startPortalMock */

ChromeUtils.defineESModuleGetters(this, {
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
  TestUtils: "resource://testing-common/TestUtils.sys.mjs",
});

const portalBusName = "org.freedesktop.portal.Desktop";
const portalObjectPath = "/org/freedesktop/portal/desktop";
const dbusMockInterface = "org.freedesktop.DBus.Mock";
const addObjectMethod = `${dbusMockInterface}.AddObject`;
const addMethodMethod = `${dbusMockInterface}.AddMethod`;
const emitSignalDetailedMethod = `${dbusMockInterface}.EmitSignalDetailed`;
const getCallsMethod = `${dbusMockInterface}.GetCalls`;
const clearCallsMethod = `${dbusMockInterface}.ClearCalls`;
const resetMethod = `${dbusMockInterface}.Reset`;

var DBUS_SESSION_BUS_ADDRESS = "";
var DBUS_SESSION_BUS_PID = 0; // eslint-disable-line no-unused-vars
var DBUS_MOCK = null;
var gdbusCmd = null;

// Returns the exit code and the output of gdbus.
async function callDbusMethod(objectPath, methodName, args) {
  let mockProcess = await Subprocess.call({
    command: gdbusCmd,
    arguments: [
      "call",
      "--session",
      "-d",
      portalBusName,
      "-o",
      objectPath,
      "-m",
      methodName,
      ...args,
    ],
  });
  let stdout = "";
  let string;
  while ((string = await mockProcess.stdout.readString())) {
    stdout += string;
  }
  let { exitCode } = await mockProcess.wait();
  return { exitCode, stdout };
}

// Launches a D-Bus daemon that the tests will run under, and sets it (via
// environment variables) to be used as the D-Bus connection. Additionally, sets
// up dbusmock to allow the test to create fake D-Bus objects for the portal
// interface aInterfaceName; this avoids needing to display UI to the user, or
// depending on the details of the specific portal they have installed.
async function startPortalMock(aInterfaceName) {
  // Start and use a separate message bus for the tests, to not interfere with
  // the current's session message bus. Without DISPLAY, dbus-launch doesn't
  // store the bus address on the X display, which can fail with an X error
  // when another test does the same in parallel, and leave us without a bus.
  let dbus = await Subprocess.call({
    command: await Subprocess.pathSearch("dbus-launch"),
    environment: { DISPLAY: null },
    environmentAppend: true,
  });
  await dbus.wait();
  let stdout = await dbus.stdout.readString();
  let lines = stdout.split("\n");
  for (let i in lines) {
    let tokens = lines[i].split("=");
    switch (tokens.shift()) {
      case "DBUS_SESSION_BUS_ADDRESS":
        DBUS_SESSION_BUS_ADDRESS = tokens.join("=");
        break;
      case "DBUS_SESSION_BUS_PID":
        DBUS_SESSION_BUS_PID = tokens.join();
        break;
      default:
    }
  }

  Assert.ok(DBUS_SESSION_BUS_ADDRESS, "dbus-launch started a bus");

  gdbusCmd = await Subprocess.pathSearch("gdbus");

  Services.env.set("DBUS_SESSION_BUS_ADDRESS", DBUS_SESSION_BUS_ADDRESS);
  Services.env.set("GTK_USE_PORTAL", "1");

  // dbusmock is used to mock the portal's D-Bus API.
  DBUS_MOCK = await Subprocess.call({
    command: await Subprocess.pathSearch("python3"),
    arguments: [
      "-m",
      "dbusmock",
      portalBusName,
      portalObjectPath,
      aInterfaceName,
      // vvvvvvvvvvvvv why is this needed?!
      "-l",
      "/dev/null",
    ],
  });

  // Wait until dbusmock is ready
  await TestUtils.waitForCondition(async () => {
    let res = await callDbusMethod(portalObjectPath, getCallsMethod, []);
    return res.exitCode == 0;
  }, "waiting for dbusmock");

  registerCleanupFunction(async function () {
    // Kill it right away: with a grace period, kill() kills it again if it
    // hasn't seen it exit by then, which fails if it has exited meanwhile.
    await DBUS_MOCK.kill(0);
    // XXX: While this works locally, it consistently fails when tests are run
    // in CI, with "xpcshell return code: -15". This needs to be investigated
    // further. This leaves a stray dbus-daemon process behind,
    // which isn't ideal, but is harmless.
    /*await lazy.Subprocess.call({
      command: await lazy.Subprocess.pathSearch("kill"),
      arguments: ["-SIGQUIT", DBUS_SESSION_BUS_PID],
    });*/
  });
}
