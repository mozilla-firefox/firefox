"use strict";

const ssm = Services.scriptSecurityManager;

function principal(spec) {
  return ssm.createContentPrincipal(Services.io.newURI(spec), {});
}

add_task(function test_isSameSite() {
  const p = principal("https://www.example.com");
  const cases = [
    ["https://www.example.com", true],
    ["https://example.com/path", true],
    ["https://test1.example.com:8443", true],
    ["http://www.example.com", false],
    ["https://example.org", false],
    ["https://example.com.evil.net", false],
    ["about:blank", false],
    ["data:text/html,hi", false],
  ];
  for (const [spec, expected] of cases) {
    Assert.equal(p.isSameSite(Services.io.newURI(spec)), expected, spec);
  }
  Assert.ok(!p.isSameSite(null));
});

add_task(function test_isSameSite_nullPrincipal() {
  const nullPrincipal = ssm.createNullPrincipal({});
  Assert.ok(
    !nullPrincipal.isSameSite(Services.io.newURI("https://example.com"))
  );
  Assert.ok(!nullPrincipal.isSameSite(nullPrincipal.URI));
});
