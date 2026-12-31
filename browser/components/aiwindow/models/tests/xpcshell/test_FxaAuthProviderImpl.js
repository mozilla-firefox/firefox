/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { FxaAuthProviderImpl } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/auth/FxaAuthProviderImpl.sys.mjs"
);
const { getFxAccountsSingleton } = ChromeUtils.importESModule(
  "resource://gre/modules/FxAccounts.sys.mjs"
);
const { UIState } = ChromeUtils.importESModule(
  "resource://services-sync/UIState.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

add_task(async function test_isSignedIn_follows_watcher() {
  const sb = sinon.createSandbox();
  const fxAccounts = getFxAccountsSingleton();
  sb.stub(fxAccounts, "getSignedInUser").resolves({
    uid: "uid",
    verified: true,
  });
  sb.stub(fxAccounts, "hasLocalSession").resolves(false);
  const uiState = sb.stub(UIState, "get");
  const impl = new FxaAuthProviderImpl();

  try {
    Assert.ok(
      !(await impl.isSignedIn()),
      "A verified account without a local session is not signed in"
    );

    uiState.returns({ status: UIState.STATUS_SIGNED_IN });
    Services.obs.notifyObservers(null, UIState.ON_UPDATE);
    Assert.ok(await impl.isSignedIn(), "Signed in after a UIState update");

    uiState.returns({ status: UIState.STATUS_LOGIN_FAILED });
    Services.obs.notifyObservers(null, UIState.ON_UPDATE);
    Assert.ok(
      !(await impl.isSignedIn()),
      "Not signed in once reauthentication is needed"
    );
  } finally {
    impl.uninit();
    sb.restore();
  }
});
