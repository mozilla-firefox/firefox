/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const { require } = ChromeUtils.importESModule(
  "resource://devtools/shared/loader/Loader.sys.mjs"
);

// URL constructor doesn't support about: scheme
const href = window.location.href.replace("about:", "http://");
const url = new window.URL(href);

// `host` is the frame element loading the toolbox.
let host = window.browsingContext.embedderElement;

// If there's no containerElement (which happens when loading about:devtools-toolbox as
// a top level document), use the current window.
if (!host) {
  host = {
    contentWindow: window,
    contentDocument: document,
    // toolbox-host-manager.js wants to set attributes on the frame that contains it,
    // but that is fine to skip and doesn't make sense when using the current window.
    setAttribute() {},
    ownerDocument: document,
    // toolbox-host-manager.js wants to listen for unload events from outside the frame,
    // but this is fine to skip since the toolbox code listens inside the frame as well,
    // and there is no outer document in this case.
    addEventListener() {},
  };
}

const onLoad = new Promise(r => {
  host.contentWindow.addEventListener("DOMContentLoaded", r, { once: true });
});

async function showErrorPage(doc, errorMessage) {
  const win = doc.defaultView;
  const { BrowserLoader } = ChromeUtils.importESModule(
    "resource://devtools/shared/loader/browser-loader.sys.mjs"
  );
  const browserRequire = BrowserLoader({
    window: win,
    useOnlyShared: true,
  }).require;

  const React = browserRequire("devtools/client/shared/vendor/react");
  const ReactDOM = browserRequire("devtools/client/shared/vendor/react-dom");
  const DebugTargetErrorPage = React.createFactory(
    require("resource://devtools/client/framework/components/DebugTargetErrorPage.js")
  );
  const { LocalizationHelper } = browserRequire("devtools/shared/l10n");
  const L10N = new LocalizationHelper(
    "devtools/client/locales/toolbox.properties"
  );

  // mount the React component into our XUL container once the DOM is ready
  await onLoad;

  // Update the tab title.
  document.title = L10N.getStr("toolbox.debugTargetInfo.tabTitleError");

  const mountEl = doc.querySelector("#toolbox-init-mount");
  const element = DebugTargetErrorPage({
    errorMessage,
    L10N,
  });
  ReactDOM.render(element, mountEl);

  // make sure we unmount the component when the page is destroyed
  win.addEventListener(
    "unload",
    () => {
      ReactDOM.unmountComponentAtNode(mountEl);
    },
    { once: true }
  );
}

/**
 * Display an "onboarding" screen, prompting the user
 * to confirms his willingness to open DevTools.
 *
 * @param {Document} doc
 *        The document into which we should insert the screen.
 */
async function showOnboardingPage(doc) {
  const win = doc.defaultView;
  const { BrowserLoader } = ChromeUtils.importESModule(
    "resource://devtools/shared/loader/browser-loader.sys.mjs"
  );
  const browserRequire = BrowserLoader({
    window: win,
    useOnlyShared: true,
  }).require;

  const React = browserRequire("devtools/client/shared/vendor/react");
  const ReactDOM = browserRequire("devtools/client/shared/vendor/react-dom");
  const OnboardingPage = React.createFactory(
    require("resource://devtools/client/framework/components/OnboardingPage.js")
  );

  // mount the React component into our XUL container once the DOM is ready
  await onLoad;

  doc.l10n.addResourceIds(["devtools/client/toolbox.ftl"]);

  const mountEl = doc.querySelector("#toolbox-init-mount");
  const element = OnboardingPage({
    onAcceptButtonClick() {
      // Remove the OnboardingPage React from the DOM...
      ReactDOM.unmountComponentAtNode(mountEl);
      // ...before loading the toolbox which will mount another React element.
      initToolbox(url, host, true);
    },
  });
  ReactDOM.render(element, mountEl);

  // make sure we unmount the component when the page is destroyed
  win.addEventListener(
    "unload",
    () => {
      ReactDOM.unmountComponentAtNode(mountEl);
    },
    { once: true }
  );
}

/**
 * Actually load and display the toolbox in this document.
 *
 * @param {URL} url
 *        The URL used to load this toolbox, with query parameters to define the context to debug.
 * @param {DOMElement} host
 *        Typically, the <browser> element into which this document is loaded.
 *        i.e. the <browser> element for the tab where the toolbox is opened.
 * @param {boolean} bypassPrefCheck
 *        Optional boolean, set to true in order to force bypassing the OnboardingPage.
 *        This page is shown when the toolbox is loaded via about:devtools-toolbox?type=...
 *        URL manually typed by the user.
 */
async function initToolbox(url, host, bypassPrefCheck = false) {
  const {
    gDevTools,
  } = require("resource://devtools/client/framework/devtools.js");

  const {
    commandsFromURL,
  } = require("resource://devtools/client/framework/commands-from-url.js");
  const {
    Toolbox,
  } = require("resource://devtools/client/framework/toolbox.js");

  // Specify the default tool to open
  const tool = url.searchParams.get("tool");
  const type = url.searchParams.get("type");
  const remoteId = url.searchParams.get("remoteId");

  try {
    // Prevent opening "Browser toolbox"-like toolboxes when devtools.chrome.enabled is false,
    // which is the default value, unless you are on local builds.
    // But still accept opening multiprocess browser toolbox from about:debugging when remote debugging
    // Fenix without having to toggle that pref.
    if (
      type === "process" &&
      !remoteId &&
      !Services.prefs.getBoolPref("devtools.chrome.enabled")
    ) {
      showErrorPage(
        host.contentDocument,
        `Can't open multiprocess browser toolbox without chrome.devtools.enabled pref set to true.`
      );
      return;
    }

    if (!type) {
      showErrorPage(host.contentDocument, `Missing a type argument`);
      return;
    }

    // Confirm user intent to debug something when the about:devtools-toolbox URL
    // doesn't seem to be opened from about:debugging.
    //
    // Either we are debugging a remote runtime and `remoteId` will always be set,
    // or it isn't and it means we are debugging "This Firefox" context.
    //
    // By default, "This Firefox" only exposes:
    //  * extensions, which are debugged via a Toolbox opened in a distinct window (not a tab).
    //  * workers, which is the typically thing we allow without any pref/confirmation.
    //  * tabs are not displayed by default, unless devtools.aboutdebugging.local-tab-debugging
    //    is set to true (only set to true for local builds). Avoid showing the confirmation
    //    prompt when this preference is set.
    //  * some for processes, they are not displayed unless devtools.aboutdebugging.process-debugging
    //    is set to true. Also avoid showing the confirmation when that other pref is manually set.
    //
    // Ignore these checks when bypassPrefCheck is set to true by the OnboardingPage
    // and the user explicitely allowed to open the toolbox.
    if (
      type != "worker" &&
      !remoteId &&
      !Services.prefs.getBoolPref("devtools.allow-about-toolbox-url", false) &&
      !(
        type == "tab" &&
        Services.prefs.getBoolPref(
          "devtools.aboutdebugging.local-tab-debugging",
          false
        )
      ) &&
      !(
        type == "process" &&
        Services.prefs.getBoolPref(
          "devtools.aboutdebugging.process-debugging",
          false
        )
      ) &&
      !bypassPrefCheck
    ) {
      showOnboardingPage(host.contentDocument);
      return;
    }

    const commands = await commandsFromURL(url);
    const toolbox = gDevTools.getToolboxForCommands(commands);
    if (toolbox && toolbox.isDestroying()) {
      // If a toolbox already exists for the commands, wait for current
      // toolbox destroy to be finished.
      await toolbox.destroy();
    }

    // Display an error page if we are connected to a remote target and we lose it
    commands.descriptorFront.once("descriptor-destroyed", function () {
      // Prevent trying to display the error page if the toolbox tab is being destroyed
      if (host.contentDocument) {
        const error = new Error("Debug target was disconnected");
        showErrorPage(host.contentDocument, `${error}`);
      }
    });

    const options = { customIframe: host };
    await gDevTools.showToolbox(commands, {
      toolId: tool,
      hostType: Toolbox.HostType.PAGE,
      hostOptions: options,
    });
  } catch (error) {
    // When an error occurs, show error page with message.
    console.error("Exception while loading the toolbox", error);
    showErrorPage(host.contentDocument, `${error}`);
  }
}

// Only use this method to attach the toolbox if some query parameters are given
if (url.search.length > 1) {
  initToolbox(url, host);
}
// TODO: handle no params in about:devtool-toolbox
// https://bugzilla.mozilla.org/show_bug.cgi?id=1526996
