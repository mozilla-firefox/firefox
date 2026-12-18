// A classic <link rel="preload" as="script"> whose script is served from the
// in-memory navigation cache (SharedScriptCache) is fetched without opening a
// channel.  Such a preload must still fire a "load" event rather than a
// spurious "error".
const BASE_URL = "https://example.com/browser/dom/base/test/";
const SCRIPT_URL = BASE_URL + "file_js_cache_small.js";

add_task(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["dom.expose_test_interfaces", true],
      ["dom.script_loader.bytecode_cache.enabled", true],
      ["dom.script_loader.bytecode_cache.strategy", 0],
      ["dom.script_loader.experimental.navigation_cache", true],
      [
        "dom.script_loader.experimental.navigation_cache.check_memory_pressure",
        false,
      ],
      ["dom.script_loader.disk_cache_delay_ms", 0],
    ],
  });

  await BrowserTestUtils.withNewTab(BASE_URL + "empty.html", async browser => {
    const tab = gBrowser.getTabForBrowser(browser);

    ChromeUtils.clearResourceCache();
    Services.cache2.clear();

    await SpecialPowers.spawn(browser, [SCRIPT_URL], async url => {
      const saved = new Promise(resolve => {
        const obs = (subject, topic, data) => {
          const params = {};
          for (const line of data.split("\n")) {
            const i = line.indexOf(":");
            params[line.slice(0, i)] = line.slice(i + 1);
          }
          if (params.event === "memorycache:saved" && params.url === url) {
            Services.obs.removeObserver(obs, "ScriptLoaderTest");
            resolve();
          }
        };
        Services.obs.addObserver(obs, "ScriptLoaderTest");
      });

      const script = content.document.createElement("script");
      script.src = url;
      content.document.body.appendChild(script);

      await saved;
    });

    await BrowserTestUtils.reloadTab(tab);

    const result = await SpecialPowers.spawn(
      browser,
      [SCRIPT_URL],
      async url => {
        let memoryCacheLoads = 0;
        const obs = (subject, topic, data) => {
          const params = {};
          for (const line of data.split("\n")) {
            const i = line.indexOf(":");
            params[line.slice(0, i)] = line.slice(i + 1);
          }
          if (params.event === "load:memorycache" && params.url === url) {
            memoryCacheLoads++;
          }
        };
        Services.obs.addObserver(obs, "ScriptLoaderTest");

        const preload = () => {
          const link = content.document.createElement("link");
          link.rel = "preload";
          link.as = "script";
          link.href = url;
          return new Promise(resolve => {
            link.addEventListener("load", () => resolve("load"), {
              once: true,
            });
            link.addEventListener("error", () => resolve("error"), {
              once: true,
            });
            content.document.head.appendChild(link);
          });
        };

        const events = [await preload(), await preload()];

        Services.obs.removeObserver(obs, "ScriptLoaderTest");
        return { events, memoryCacheLoads };
      }
    );

    is(result.events[0], "load", "preload served from memory cache fires load");
    is(
      result.events[1],
      "load",
      "second preload of the same script coalesces and fires load"
    );
    is(
      result.memoryCacheLoads,
      1,
      "the preload was served once from the in-memory navigation cache"
    );
  });

  await SpecialPowers.popPrefEnv();
});
