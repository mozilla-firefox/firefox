/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const { logTest } = require("./utils/profiling");

const OPERATIONS = ["arrayBuffer", "stream", "slice", "size"];

module.exports = logTest("OPFS test", async function (context, commands) {
  context.log.info("Starting an OPFS test");

  const post_startup_delay = context.options.browsertime.post_startup_delay;
  const test_url = context.options.browsertime.url;
  const operation = context.options.browsertime.operation;

  if (!OPERATIONS.includes(operation)) {
    throw Error("Operation " + operation + " is unknown.");
  }

  context.log.info("OPFS URL = " + test_url);
  context.log.info("OPFS operation = " + operation);

  await commands.navigate(test_url);

  const seleniumDriver = context.selenium.driver;

  context.log.info(
    "Waiting for %d ms (post_startup_delay)",
    post_startup_delay
  );
  await commands.wait.byTime(post_startup_delay);

  // Create the files outside of the measured window: this test is only
  // interested in the cost of the operation.
  const setup_error = await seleniumDriver.executeAsyncScript(`
        const notifyDone = arguments[arguments.length - 1];

        const DIR_NAME = "opfs-perf";
        const KB = 1024;
        const MB = 1024 * KB;

        const FILES = [
          { name: "4k", size: 4 * KB, reps: 1000 },
          { name: "1m", size: 1 * MB, reps: 100 },
          { name: "64m", size: 64 * MB, reps: 5 },
        ];
        const BIG_FILE = FILES[FILES.length - 1];

        const BLOCK_SIZE = 4 * KB;
        const BLOCK_READS = 1000;
        const SIZE_READS = 1000;

        async function getFileHandle(name, create = false) {
          const root = await navigator.storage.getDirectory();
          const dir = await root.getDirectoryHandle(DIR_NAME, { create: true });
          return dir.getFileHandle(name, { create });
        }

        function expectLength(actual, expected) {
          if (actual !== expected) {
            throw new Error("Read " + actual + " bytes, expected " + expected);
          }
        }

        // Visits the blocks of BIG_FILE in a fixed, non-sequential order
        function blockOffset(i) {
          return ((i * 7919) % (BIG_FILE.size / BLOCK_SIZE)) * BLOCK_SIZE;
        }

        async function timeLoop(reps, body) {
          const start = performance.now();
          for (let i = 0; i < reps; ++i) {
            await body(i);
          }
          return performance.now() - start;
        }

        async function setUp() {
          // Create files of different sizes in OPFS

          const root = await navigator.storage.getDirectory();
          // Cleanup: remove previously existing dir if any
          await root.removeEntry(DIR_NAME, { recursive: true }).catch(() => {});
          // Create all the files
          for (const { name, size } of FILES) {
            const writable = await (await getFileHandle(name, true)).createWritable();
            await writable.write(new Uint8Array(size));
            await writable.close();
          }
        }

        async function tearDown() {
          const root = await navigator.storage.getDirectory();
          await root.removeEntry(DIR_NAME, { recursive: true });
        }

        async function readStream(file) {
          const reader = file.stream().getReader();
          let length = 0;
          let done = false;
          let value;
          while (!done) {
            ({ done, value } = await reader.read());
            if (!done) {
              length += value.byteLength;
            }
          }
          return length;
        }

        // Times getFile() followed by read(file), which resolves to the number of
        // bytes read, on each of FILES.
        async function readFiles(read) {
          const results = {};
          for (const { name, size, reps } of FILES) {
            const handle = await getFileHandle(name);
            results["read_" + name] = await timeLoop(reps, async () => {
              expectLength(await read(await handle.getFile()), size);
            });
          }
          return results;
        }

        const OPERATIONS = {
          arrayBuffer() {
            return readFiles(async file => (await file.arrayBuffer()).byteLength);
          },

          stream() {
            return readFiles(readStream);
          },

          async slice() {
            const handle = await getFileHandle(BIG_FILE.name);
            const start = performance.now();
            const file = await handle.getFile();
            for (let i = 0; i < BLOCK_READS; ++i) {
              const offset = blockOffset(i);
              const buffer = await file.slice(offset, offset + BLOCK_SIZE).arrayBuffer();
              expectLength(buffer.byteLength, BLOCK_SIZE);
            }
            return { slice_4k: performance.now() - start };
          },

          async size() {
            const handle = await getFileHandle(BIG_FILE.name);
            return {
              size_64m: await timeLoop(SIZE_READS, async () => {
                expectLength((await handle.getFile()).size, BIG_FILE.size);
              }),
            };
          },
        };

        window.opfsBench = { OPERATIONS, tearDown };
        setUp()
          .then(() => { notifyDone(null); })
          .catch(e => { notifyDone("setUp failed: " + e); });
      `);
  if (setup_error) {
    throw Error(setup_error);
  }

  await commands.measure.start();
  const outcome = await seleniumDriver.executeAsyncScript(`
        const notifyDone = arguments[arguments.length - 1];

        window.opfsBench.OPERATIONS["${operation}"]()
          .then(results => { notifyDone({ results }); })
          .catch(e => { notifyDone({ error: String(e) }); });
      `);
  await commands.measure.stop();

  await seleniumDriver.executeAsyncScript(`
        const notifyDone = arguments[arguments.length - 1];

        window.opfsBench.tearDown().then(() => notifyDone(), () => notifyDone());
      `);

  if (outcome.error) {
    throw Error("OPFS " + operation + " failed: " + outcome.error);
  }

  context.log.info("Results were " + JSON.stringify(outcome.results));

  await commands.measure.addObject({
    custom_data: outcome.results,
  });

  context.log.info("OPFS test ended.");
  return true;
});
