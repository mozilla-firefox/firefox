/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

// Queued entries that need many OnDataAvailable calls, so that their data is
// checksummed, compressed and written off the main thread.

const { NetUtil } = ChromeUtils.importESModule(
  "resource://gre/modules/NetUtil.sys.mjs"
);

const SIZE = 3 * 1024 * 1024 + 17;

function makeData() {
  let data = new Uint8Array(SIZE);
  let seed = 1;
  for (let i = 0; i < SIZE; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    // Mix runs of repeated bytes with random ones to give deflate some work.
    data[i] = seed & 0x100 ? data[i - 1] || 0 : seed >> 16;
  }
  return data;
}

function readEntry(zipR, name) {
  let stream = Cc["@mozilla.org/binaryinputstream;1"].createInstance(
    Ci.nsIBinaryInputStream
  );
  stream.setInputStream(zipR.getInputStream(name));
  let buffer = new ArrayBuffer(SIZE);
  let read = stream.readArrayBuffer(SIZE, buffer);
  stream.close();
  return new Uint8Array(buffer, 0, read);
}

function equalBytes(a, b) {
  if (a.length != b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] != b[i]) {
      return false;
    }
  }
  return true;
}

function processQueue() {
  return new Promise(resolve => {
    zipW.processQueue(
      {
        onStartRequest() {},
        onStopRequest(_request, status) {
          resolve(status);
        },
      },
      null
    );
  });
}

add_task(async function test_large_queued_entries() {
  let data = makeData();
  let source = tmpDir.clone();
  source.append("large.bin");
  await IOUtils.write(source.path, data);

  let methods = {
    file(name, compression) {
      zipW.addEntryFile(name, compression, source, true);
    },
    stream(name, compression) {
      let stream = Cc[
        "@mozilla.org/io/arraybuffer-input-stream;1"
      ].createInstance(Ci.nsIArrayBufferInputStream);
      stream.setData(data.buffer, 0, data.byteLength);
      zipW.addEntryStream(
        name,
        source.lastModifiedTime * PR_USEC_PER_MSEC,
        compression,
        stream,
        true
      );
    },
    channel(name, compression) {
      zipW.addEntryChannel(
        name,
        source.lastModifiedTime * PR_USEC_PER_MSEC,
        compression,
        NetUtil.newChannel({
          uri: ioSvc.newFileURI(source),
          loadUsingSystemPrincipal: true,
        }),
        true
      );
    },
  };
  let compressions = {
    none: Ci.nsIZipWriter.COMPRESSION_NONE,
    best: Ci.nsIZipWriter.COMPRESSION_BEST,
  };

  zipW.open(tmpFile, PR_RDWR | PR_CREATE_FILE | PR_TRUNCATE);
  let names = [];
  for (let [method, addEntry] of Object.entries(methods)) {
    for (let [level, compression] of Object.entries(compressions)) {
      let name = `${method}/${level}.bin`;
      addEntry(name, compression);
      names.push(name);
    }
  }
  Assert.equal(await processQueue(), Cr.NS_OK);
  zipW.close();

  let zipR = new ZipReader(tmpFile);
  for (let name of names) {
    let entry = zipR.getEntry(name);
    Assert.equal(entry.realSize, SIZE, name);
    if (name.endsWith("/best.bin")) {
      Assert.equal(entry.compression, ZIP_METHOD_DEFLATE, name);
      Assert.less(entry.size, SIZE, name);
    } else {
      Assert.equal(entry.compression, ZIP_METHOD_STORE, name);
      Assert.equal(entry.size, SIZE, name);
    }
    zipR.test(name);
    Assert.ok(equalBytes(readEntry(zipR, name), data), name);
  }
  zipR.close();
  source.remove(false);
});
