# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
"""HTTP server for the storage applink startup test.

It serves two things on a single port:

/populate?start=S&count=N
                   A page that fills the profile with site data for N origins
                   (o<S>.localhost ... o<S+N-1>.localhost), each written by an
                   iframe. Every origin gets localStorage data; some also get
                   IndexedDB data (with blobs) and a Cache API entry, roughly
                   matching the mix of a real profile.
/status            Plain-text number of origins populated so far, or "all".
/reset             Resets the status to 0 before a new /populate run.
/storage-test.html The page loaded by the applink. Like many real sites, it
                   reads localStorage from a script in <head>, so its first
                   paint waits for QuotaManager storage initialization.
                   It reports how long that access blocked (localstorage_block)
                   and when it finished, relative to the navigation start
                   (localstorage_ready), and when it could open an IndexedDB
                   database (indexeddb_ready).
/result            The last report as JSON, which is then cleared.

*.localhost resolves to the loopback address in Gecko, so with
`adb reverse tcp:PORT tcp:PORT` every origin reaches this server.
"""

import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

POPULATE_PAGE = """<!DOCTYPE html>
<html><head><meta name="viewport" content="width=device-width">
<title>Populating storage</title></head>
<body><h1>Populating storage</h1><p id="progress">0</p>
<script>
const PORT = location.port;
const START = %(start)d;
const COUNT = %(count)d;
const BATCH = 25;
let done = 0;

function writeOrigin(i) {
  return new Promise(resolve => {
    const iframe = document.createElement("iframe");
    const timeout = setTimeout(finish, 30000);
    function onMessage(e) {
      if (e.data === `done${i}`) {
        finish();
      }
    }
    function finish() {
      clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
      iframe.remove();
      resolve();
    }
    window.addEventListener("message", onMessage);
    iframe.src = `http://o${i}.localhost:${PORT}/write?i=${i}`;
    document.body.appendChild(iframe);
  });
}

(async () => {
  for (let start = START; start < START + COUNT; start += BATCH) {
    const batch = [];
    for (let i = start; i < Math.min(start + BATCH, START + COUNT); i++) {
      batch.push(writeOrigin(i));
    }
    await Promise.all(batch);
    done = Math.min(start + BATCH, START + COUNT) - START;
    document.getElementById("progress").textContent = done;
    await fetch(`/progress?done=${done}`);
  }
  await fetch("/progress?done=all");
})();
</script></body></html>
"""

WRITE_PAGE = """<!DOCTYPE html>
<html><body><script>
const i = %(index)d;

function randomString(length) {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let s = "";
  for (let k = 0; k < length; k++) {
    s += chars[(Math.random() * chars.length) | 0];
  }
  return s;
}

function writeLocalStorage() {
  const items = 5 + (i %% 20);
  for (let k = 0; k < items; k++) {
    localStorage.setItem(`key${k}`, randomString(100 + ((i * 37 + k) %% 900)));
  }
}

function writeIndexedDB() {
  return new Promise(resolve => {
    const req = indexedDB.open("db", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("store");
    req.onerror = () => resolve();
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction("store", "readwrite");
      const store = tx.objectStore("store");
      for (let k = 0; k < 20; k++) {
        store.put({ k, value: randomString(200) }, `record${k}`);
      }
      // Blobs are stored as separate files, which storage initialization
      // has to account for.
      for (let k = 0; k < 2; k++) {
        store.put(new Blob([randomString(4096)]), `blob${k}`);
      }
      tx.oncomplete = tx.onerror = tx.onabort = () => {
        db.close();
        resolve();
      };
    };
  });
}

async function writeCache() {
  const cache = await caches.open("cache");
  await cache.put(`/cached-${i}`, new Response(randomString(8192)));
}

(async () => {
  try {
    writeLocalStorage();
    if (i %% 3 == 0) {
      await writeIndexedDB();
    }
    if (i %% 4 == 0) {
      await writeCache();
    }
  } catch (e) {
    console.error(e);
  }
  parent.postMessage(`done${i}`, "*");
})();
</script></body></html>
"""

TEST_PAGE = """<!DOCTYPE html>
<html><head><meta name="viewport" content="width=device-width">
<title>Storage startup test</title>
<script>
  // A synchronous localStorage access blocks until QuotaManager has
  // initialized temporary storage, like on google.com.
  const start = performance.now();
  const visits = Number(localStorage.getItem("visits") || 0) + 1;
  const end = performance.now();
  localStorage.setItem("visits", visits);
  // Opening a database also waits for storage initialization, but
  // asynchronously, so this is comparable between browsers that load
  // localStorage differently.
  const request = indexedDB.open("startup-test", 1);
  request.onsuccess = request.onerror = () => {
    const idbReady = performance.now();
    fetch(`/report?block=${end - start}&ready=${end}&idb=${idbReady}`);
  };
</script>
<style>
  body { margin: 0; font-family: sans-serif; }
  header { background: #20123a; color: white; padding: 24px; font-size: 32px; }
  .row { display: flex; gap: 12px; padding: 12px; }
  .card { flex: 1; height: 160px; border-radius: 8px; }
</style></head>
<body>
<header>Storage startup test</header>
<div class="row"><div class="card" style="background:#ff7139"></div>
<div class="card" style="background:#0060df"></div></div>
<div class="row"><div class="card" style="background:#2ac3a2"></div>
<div class="card" style="background:#9059ff"></div></div>
<div class="row"><div class="card" style="background:#ffbd4f"></div>
<div class="card" style="background:#e31587"></div></div>
</body></html>
"""


class Handler(BaseHTTPRequestHandler):
    progress = "0"
    report = "{}"

    def send_text(self, body, content_type="text/html"):
        data = body.encode()
        self.send_response(200)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urlparse(self.path)
        query = parse_qs(url.query)
        if url.path == "/reset":
            Handler.progress = "0"
            self.send_text("ok", "text/plain")
        elif url.path == "/populate":
            start = int(query.get("start", ["0"])[0])
            count = int(query.get("count", ["1500"])[0])
            self.send_text(POPULATE_PAGE % {"start": start, "count": count})
        elif url.path == "/write":
            self.send_text(WRITE_PAGE % {"index": int(query["i"][0])})
        elif url.path == "/progress":
            Handler.progress = query["done"][0]
            self.send_text("ok", "text/plain")
        elif url.path == "/report":
            Handler.report = json.dumps({
                "localstorage_block": float(query["block"][0]),
                "localstorage_ready": float(query["ready"][0]),
                "indexeddb_ready": float(query["idb"][0]),
            })
            self.send_text("ok", "text/plain")
        elif url.path == "/result":
            self.send_text(Handler.report, "application/json")
            Handler.report = "{}"
        elif url.path == "/status":
            self.send_text(Handler.progress, "text/plain")
        elif url.path == "/storage-test.html":
            self.send_text(TEST_PAGE)
        else:
            self.send_error(404)

    def log_message(self, format, *args):
        if not self.path.startswith("/write"):
            super().log_message(format, *args)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8001
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
