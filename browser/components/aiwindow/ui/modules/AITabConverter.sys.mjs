/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  NetUtil: "resource://gre/modules/NetUtil.sys.mjs",
});

const SHELL = `<!doctype html>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<link rel="icon" type="image/svg+xml" href="chrome://browser/content/aiwindow/assets/smart-page-16.svg">
<script type="module" src="chrome://browser/content/aiwindow/components/aitab.mjs"></script>
<body></body>
`;

function isAIChannel(channel) {
  return channel.URI.schemeIs("ai");
}

/**
 * Renders application/vnd.mozilla.aitab+json documents of ai: origins.
 * The document is replaced by an HTML shell that loads the AITab engine, and
 * the engine fetches the AITab document itself.
 */
export class AITabConverter {
  QueryInterface = ChromeUtils.generateQI([
    "nsIStreamConverter",
    "nsIStreamListener",
    "nsIRequestObserver",
  ]);

  #listener = null;

  convert() {
    throw Components.Exception("", Cr.NS_ERROR_NOT_IMPLEMENTED);
  }

  asyncConvertData(fromType, toType, listener) {
    this.#listener = listener;
  }

  getConvertedType(fromType, channel) {
    if (!isAIChannel(channel)) {
      throw Components.Exception(
        "AITab documents are only rendered for ai: origins",
        Cr.NS_ERROR_NOT_AVAILABLE
      );
    }
    return "text/html";
  }

  onStartRequest(request) {
    request.QueryInterface(Ci.nsIChannel);
    if (!isAIChannel(request)) {
      request.cancel(Cr.NS_BINDING_ABORTED);
      this.#listener.onStartRequest(request);
      return;
    }

    request.contentType = "text/html";
    request.contentCharset = "UTF-8";
    this.#listener.onStartRequest(request);

    const stream = Cc["@mozilla.org/io/string-input-stream;1"].createInstance(
      Ci.nsIStringInputStream
    );
    stream.setUTF8Data(SHELL);
    this.#listener.onDataAvailable(request, stream, 0, stream.available());
  }

  onDataAvailable(request, inputStream, offset, count) {
    // The AITab document is not part of the shell: the engine fetches it.
    lazy.NetUtil.readInputStream(inputStream, count);
  }

  onStopRequest(request, status) {
    this.#listener.onStopRequest(request, status);
    this.#listener = null;
  }
}
