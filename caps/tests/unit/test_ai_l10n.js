/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

function isL10nAllowed(spec) {
  const uri = Services.io.newURI(spec);
  return Services.scriptSecurityManager
    .createContentPrincipal(uri, {})
    .isL10nAllowed(uri);
}

add_task(function test_ai_documents_can_use_fluent() {
  Assert.ok(isL10nAllowed("ai://cookie-recipes/"));
  Assert.ok(!isL10nAllowed("https://example.com/"));
});
