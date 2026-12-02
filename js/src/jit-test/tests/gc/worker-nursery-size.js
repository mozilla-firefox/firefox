// |jit-test| --nursery-size=4; --worker-nursery-size=8; skip-if: helperThreadCount() === 0

// Check that --nursery-size and --worker-nursery-size set the maximum nursery
// size independently for the main runtime and workers.

const MB = 1024 * 1024;

function getWorkerMaxNurseryBytes() {
  const sab = new SharedArrayBuffer(8);
  const state = new Int32Array(sab, 0, 1);
  const result = new Uint32Array(sab, 4, 1);
  setSharedObject(sab);

  evalInWorker(`
    const sab = getSharedObject();
    new Uint32Array(sab, 4, 1)[0] = gcparam("maxNurseryBytes");
    const state = new Int32Array(sab, 0, 1);
    Atomics.store(state, 0, 1);
    Atomics.notify(state, 0);
  `);

  const start = Date.now();
  while (Atomics.load(state, 0) === 0 && Date.now() - start < 60 * 1000) {
    Atomics.wait(state, 0, 0, 10);
  }
  assertEq(Atomics.load(state, 0), 1, "Worker failed or timed out");
  return result[0];
}

assertEq(gcparam("maxNurseryBytes"), 4 * MB);
assertEq(getWorkerMaxNurseryBytes(), 8 * MB);
