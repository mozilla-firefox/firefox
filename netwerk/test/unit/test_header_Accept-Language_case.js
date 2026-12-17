"use strict";

var testpath = "/bug1054739";

function run_test() {
  let intlPrefs = Services.prefs.getBranch("intl.");

  let oldAcceptLangPref = intlPrefs.getCharPref("accept_languages");

  intlPrefs.setCharPref("accept_languages", "");
  let defaultValue = setupChannel(testpath).getRequestHeader("Accept-Language");

  let testData = [
    ["en", "en"],
    ["ast", "ast"],
    ["fr-ca", "fr-CA"],
    ["zh-yue", defaultValue],
    ["az-latn", "az-Latn"],
    ["sl-nedis", "sl-nedis"],
    ["zh-hant-hk", "zh-Hant-HK"],
    ["ZH-HANT-HK", "zh-Hant-HK"],
    ["en-us-x-priv", defaultValue],
    ["en-us-x-twain", defaultValue],
    ["de, en-US, en", "de,en-US;q=0.9,en;q=0.8"],
    ["de,en-us,en", "de,en-US;q=0.9,en;q=0.8"],
    ["en-US, en", "en-US,en;q=0.9"],
    ["EN-US;q=0.2, EN", "en-US,en;q=0.9"],
    ["en ;q=0.8, de  ", "en,de;q=0.9"],
    [",en,", "en"],
  ];

  for (let i = 0; i < testData.length; i++) {
    let acceptLangPref = testData[i][0];
    let expectedHeader = testData[i][1];

    intlPrefs.setCharPref("accept_languages", acceptLangPref);
    let acceptLangHeader =
      setupChannel(testpath).getRequestHeader("Accept-Language");
    equal(acceptLangHeader, expectedHeader, JSON.stringify(acceptLangPref));
  }

  intlPrefs.setCharPref("accept_languages", oldAcceptLangPref);
}

function setupChannel(path) {
  let uri = NetUtil.newURI("http://localhost:4444" + path);
  let chan = NetUtil.newChannel({
    uri,
    loadUsingSystemPrincipal: true,
  });
  chan.QueryInterface(Ci.nsIHttpChannel);
  return chan;
}
