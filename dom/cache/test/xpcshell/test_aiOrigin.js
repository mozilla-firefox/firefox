/**
 * Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

add_task(async function test_aiOrigin() {
  const principal = getPrincipal("ai://cookie-recipes");
  const url = "ai://cookie-recipes/index.aitab";

  let cache = await new CacheStorage("chrome", principal).open("pages");
  await cache.put(new Request(url), new Response("hello"));

  let request = reset();
  await requestFinished(request);

  cache = await new CacheStorage("chrome", principal).open("pages");
  const response = await cache.match(url);
  Assert.equal(await response.text(), "hello");

  request = clearOrigin(principal, defaultPersistence);
  await requestFinished(request);

  Assert.ok(!(await new CacheStorage("chrome", principal).has("pages")));
});
