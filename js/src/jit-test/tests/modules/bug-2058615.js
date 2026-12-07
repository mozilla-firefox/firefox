// |jit-test| skip-if: getBuildConfiguration("simulator")

ignoreUnhandledRejections();

const CHUNK_LENGTH = 50;
const CHAIN_LENGTH = CHUNK_LENGTH * 20;

function classifyLoad(promise) {
  let state = "pending";
  let value;
  promise.then(v => { state = "fulfilled"; value = v; },
               e => { state = "rejected"; value = e; });
  drainJobQueue();

  if (state == "fulfilled") {
    return "loaded";
  }
  assertEq(state, "rejected");
  if (value instanceof InternalError) {
    assertEq(value.message.includes("too much recursion"), true);
    return "over-recursion";
  }
  assertEq(value.message.includes("Invalid module specifier"), true);
  return "end of chain";
}

// For a fresh module, it takes several native frames from the engine and the
// host layer to load.
// Once it's loaded, the next call of LoadRequestedModules will recursively
// load its dependencies, which costs much less stack per module.
// So build the chain a chunk at a time and load it after each chunk: only the
// new chunk needs the host, which keeps every load well within the stack.
let head = parseModule('import "";', "bug2058615_0");
registerModule("bug2058615_0", head);
for (let i = 1; i <= CHAIN_LENGTH; i++) {
  let specifier = `bug2058615_${i}`;
  head = parseModule(`import "bug2058615_${i - 1}";`, specifier);
  registerModule(specifier, head);

  if (i % CHUNK_LENGTH == 0) {
    assertEq(classifyLoad(loadRequestedModules(head)), "end of chain");
  }
}

let chainPromise = null;
function loadAfterOverRecursion() {
  try {
    loadAfterOverRecursion.call();
  } catch {}

  try {
    chainPromise ??= loadRequestedModules(head);
  } catch {}
}
loadAfterOverRecursion();
assertEq(chainPromise !== null, true);
assertEq(classifyLoad(chainPromise), "over-recursion");
