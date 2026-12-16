/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

exported_symbols.liveFileReadsCurrentContents = async function () {
  const root = await navigator.storage.getDirectory();
  const handle = await root.getFileHandle("live.txt", { create: true });

  const writable = await handle.createWritable();
  await writable.write("original");
  await writable.close();

  const snapshot = await handle.getFile();
  const live = await handle.getLiveFile();
  Assert.equal(await live.text(), "original");

  const accessHandle = await handle.createSyncAccessHandle();
  accessHandle.write(new TextEncoder().encode("ORIGINAL"), { at: 0 });
  accessHandle.flush();
  accessHandle.close();

  Assert.equal(await live.text(), "ORIGINAL");

  const error = await new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(null);
    reader.onerror = () => resolve(reader.error);
    reader.readAsText(snapshot);
  });
  Assert.equal(error?.name, "NotReadableError");

  await root.removeEntry("live.txt");
};

for (const [key, value] of Object.entries(exported_symbols)) {
  Object.defineProperty(value, "name", {
    value: key,
    writable: false,
  });
}
