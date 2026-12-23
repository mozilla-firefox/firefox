/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AboutPage } = ChromeUtils.importESModule(
  "resource://testing-common/AboutPages.sys.mjs"
);

const ABOUT_HOST = "mock-page";
const REDIRECT_URL = "resource://gre-resources/broken-image.png";
const CONTRACT_ID = `@mozilla.org/network/protocol/about;1?what=${ABOUT_HOST}`;

add_task(function test_registerAboutPage_registers_factory() {
  const flags = Ci.nsIAboutModule.URI_SAFE_FOR_UNTRUSTED_CONTENT;

  Assert.ok(
    !Components.manager.isContractIDRegistered(CONTRACT_ID),
    "About module not registered before registerAboutPage"
  );

  const page = new AboutPage(ABOUT_HOST, REDIRECT_URL, flags);
  page.register();

  Assert.ok(
    Components.manager.isContractIDRegistered(CONTRACT_ID),
    "About module is registered after registerAboutPage"
  );

  const module = Cc[CONTRACT_ID].getService(Ci.nsIAboutModule);
  Assert.equal(
    module.getURIFlags(Services.io.newURI(`about:${ABOUT_HOST}`)),
    flags,
    "About module returns the correct URI flags"
  );
});
