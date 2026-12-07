/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PREF = "network.file.block_proc.enabled";

registerCleanupFunction(() => {
  Services.prefs.clearUserPref(PREF);
});

function assertBlocked(spec, error) {
  Assert.throws(
    () =>
      NetUtil.newChannel({
        uri: spec,
        loadUsingSystemPrincipal: true,
      }).asyncOpen(new ChannelListener(() => {}, null, CL_EXPECT_FAILURE)),
    error,
    `${spec} is blocked`
  );
}

function load(spec) {
  return new Promise((resolve, reject) => {
    NetUtil.asyncFetch(
      { uri: spec, loadUsingSystemPrincipal: true },
      (stream, status) => {
        if (!Components.isSuccessCode(status)) {
          reject(new Error(`Loading ${spec} failed: ${status}`));
          return;
        }
        resolve(NetUtil.readInputStreamToString(stream, stream.available()));
      }
    );
  });
}

function makeZip(file) {
  let writer = Cc["@mozilla.org/zipwriter;1"].createInstance(Ci.nsIZipWriter);
  writer.open(file, 0x04 | 0x08 | 0x20);
  let stream = Cc["@mozilla.org/io/string-input-stream;1"].createInstance(
    Ci.nsIStringInputStream
  );
  stream.setByteStringData("hello");
  writer.addEntryStream(
    "hello.txt",
    Date.now() * 1000,
    Ci.nsIZipWriter.COMPRESSION_NONE,
    stream,
    false
  );
  writer.close();
}

let tmpDir;
let zipFile;

add_setup(function () {
  tmpDir = do_get_tempdir();
  tmpDir.append("file_proc_test");
  tmpDir.createUnique(Ci.nsIFile.DIRECTORY_TYPE, 0o700);
  registerCleanupFunction(() => tmpDir.remove(true));

  zipFile = tmpDir.clone();
  zipFile.append("test.zip");
  makeZip(zipFile);
});

add_task(function test_file_proc_blocked() {
  for (let spec of [
    "file:///proc/self/status",
    "file:///proc/",
    "file:///proc",
    "file:////proc/self/status",
    "file:///tmp/../proc/self/status",
  ]) {
    assertBlocked(spec, /NS_ERROR_FILE_ACCESS_DENIED/);
  }
});

add_task(function test_jar_proc_blocked() {
  assertBlocked(
    `jar:file:///proc/self/root${zipFile.path}!/hello.txt`,
    /NS_ERROR_UNSAFE_CONTENT_TYPE/
  );
});

add_task(async function test_non_proc_allowed() {
  let buffer = await load(
    `jar:${Services.io.newFileURI(zipFile).spec}!/hello.txt`
  );
  Assert.equal(buffer, "hello");
});

add_task(async function test_pref_disabled() {
  Services.prefs.setBoolPref(PREF, false);

  let buffer = await load("file:///proc/self/status");
  Assert.ok(buffer.includes("Pid:"));

  buffer = await load(`jar:file:///proc/self/root${zipFile.path}!/hello.txt`);
  Assert.equal(buffer, "hello");

  Services.prefs.clearUserPref(PREF);
});
