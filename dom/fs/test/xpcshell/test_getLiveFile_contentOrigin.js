/**
 * Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

add_task(async function contentHandleRejectsLiveFile() {
  const principal =
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(
      "https://example.com"
    );
  const sandbox = Cu.Sandbox(principal, { wantGlobalProperties: ["storage"] });

  const root = await sandbox.storage.getDirectory();
  const handle = await root.getFileHandle("live.txt", { create: true });

  await Assert.rejects(
    handle.getLiveFile(),
    e => e.name == "SecurityError",
    "A handle of a content origin can't give a live file"
  );

  Assert.ok(await handle.getFile(), "getFile() still works");

  await root.removeEntry("live.txt");
});
