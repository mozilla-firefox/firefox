/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The manifest forces the MIME handler portal on, as in Flatpak. Handlers are
// then resolved outside of the sandbox and we never report being the default,
// even though the local configuration says we are.

const kOpenURIInterface = "org.freedesktop.portal.OpenURI";

add_setup(async function () {
  await setUpDefaultHandlers({ http: "us", https: "us" });
  await startPortalMock(kOpenURIInterface);

  // Say that every scheme is supported. dbusmock only records calls to the
  // methods it was given.
  const { exitCode } = await callDbusMethod(portalObjectPath, addMethodMethod, [
    kOpenURIInterface,
    "SchemeSupported",
    "sa{sv}",
    "b",
    "ret = True",
  ]);
  Assert.equal(exitCode, 0, "Added SchemeSupported to the portal mock");
});

async function countSchemeSupportedCalls() {
  const { stdout } = await callDbusMethod(portalObjectPath, getCallsMethod, []);
  return stdout.split("'SchemeSupported'").length - 1;
}

// The default-handler checks rely on this: the portal only tells whether a
// scheme is handled, not by which application, so there's nothing to compare
// with ourselves.
add_task(function test_portalHandlerIsNotAGIOMimeApp() {
  const gio = Cc["@mozilla.org/gio-service;1"].getService(Ci.nsIGIOService);
  const app = gio.getAppForURIScheme("http");
  Assert.ok(app, "The portal says http is handled");
  Assert.ok(
    !(app instanceof Ci.nsIGIOMimeApp),
    "The handler doesn't tell which application it is"
  );
});

add_task(async function test_isDefaultBrowser() {
  const callsBefore = await countSchemeSupportedCalls();
  Assert.ok(
    !gnomeShellService().isDefaultBrowser(),
    "We're not the default browser when the portal is used"
  );
  Assert.greater(
    await countSchemeSupportedCalls(),
    callsBefore,
    "The portal was asked whether the scheme is supported"
  );
});

add_task(async function test_isDefaultForScheme() {
  const callsBefore = await countSchemeSupportedCalls();
  Assert.ok(
    !gnomeShellService().isDefaultForScheme("http"),
    "Not the default for http when the portal is used"
  );
  Assert.greater(
    await countSchemeSupportedCalls(),
    callsBefore,
    "The portal was asked whether the scheme is supported"
  );
});
