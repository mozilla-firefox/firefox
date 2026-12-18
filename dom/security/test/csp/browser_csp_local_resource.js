/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

function getFileURI(aName) {
  let file = getChromeDir(getResolvedURI(gTestPath));
  file.append(aName);
  return Services.io.newFileURI(file).spec;
}

async function checkLoads(aExpectLoaded) {
  await BrowserTestUtils.withNewTab(
    getFileURI("file_csp_local_resource.html"),
    async browser => {
      let resources = {
        script: getFileURI("file_csp_local_resource.js"),
        img: getFileURI("file_dummy_pixel.png"),
        link: getFileURI("file_csp_local_resource.css"),
      };
      let results = await SpecialPowers.spawn(
        browser,
        [resources],
        async aResources => {
          let doc = content.document;
          is(doc.location.protocol, "file:", "document is a file: URI");

          function load(aTag, aSrc) {
            return new Promise(resolve => {
              let el = doc.createElement(aTag);
              el.addEventListener("load", () => resolve(true), { once: true });
              el.addEventListener("error", () => resolve(false), {
                once: true,
              });
              if (aTag == "link") {
                el.rel = "stylesheet";
                el.href = aSrc;
              } else {
                el.src = aSrc;
              }
              doc.body.append(el);
            });
          }

          let out = {};
          for (let [tag, src] of Object.entries(aResources)) {
            out[tag] = await load(tag, src);
          }
          out.scriptRan = !!content.wrappedJSObject.localScriptLoaded;
          return out;
        }
      );

      for (let tag of ["script", "img", "link"]) {
        is(
          results[tag],
          aExpectLoaded,
          `file: ${tag} ${aExpectLoaded ? "allowed" : "blocked"} by CSP`
        );
      }
      is(
        results.scriptRan,
        aExpectLoaded,
        `file: script ${aExpectLoaded ? "executed" : "did not execute"}`
      );
    }
  );
}

add_task(async function test_local_resources_exempt() {
  await SpecialPowers.pushPrefEnv({
    set: [["security.csp.exempt_local_resources", true]],
  });
  await checkLoads(true);
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_local_resources_subject_to_csp() {
  await SpecialPowers.pushPrefEnv({
    set: [["security.csp.exempt_local_resources", false]],
  });
  await checkLoads(false);
  await SpecialPowers.popPrefEnv();
});
