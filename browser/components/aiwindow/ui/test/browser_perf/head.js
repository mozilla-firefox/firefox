/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* Unlike the functional suite's head.js, this installs no stub: only the MLPA
 * network boundary is mocked, through MockOpenAIServer.withServer. */

const { AIWINDOW_EVENT } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AIWindowConstants.sys.mjs"
);
const { AIWindowUI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs"
);
const { AIWindowTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { MockOpenAIServer } = ChromeUtils.importESModule(
  "resource://testing-common/MockOpenAIServer.sys.mjs"
);

AIWindowTestUtils.init(this, window);
