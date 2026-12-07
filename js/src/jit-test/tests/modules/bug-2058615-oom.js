// |jit-test| allow-oom; skip-if: !hasFunction.oomAtAllocation
ignoreUnhandledRejections();

const CHAIN_LENGTH = 100;

let name = "bug2058615_oom_end";
registerModule(name, parseModule(`import "" with { bogus: "" };`, name));
for (let i = 0; i < CHAIN_LENGTH; i++) {
  let importee = name;
  name = `bug2058615_oom_${i}`;
  registerModule(name, parseModule(`import "${importee}";`, name));
}
let root = parseModule(`import "${name}";`, "bug2058615_oom_root");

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
  if (value === "out of memory") {
    return "out of memory";
  }
  assertEq(value.message.includes("Unsupported import attribute"), true);
  return "end of chain";
}

// Record the whole chain.
assertEq(classifyLoad(loadRequestedModules(root)), "end of chain");

const ITERATIONS = 32;

let oomRejections = 0;
for (let i = 1; i <= ITERATIONS; i++) {
  let promise = null;
  oomAtAllocation(i);
  try {
    promise = loadRequestedModules(root);
  } catch {
    // The allocation failed before there was a promise to settle.
  }
  resetOOMFailure();

  if (!promise) {
    continue;
  }

  if (classifyLoad(promise) == "out of memory") {
    oomRejections++;
  }
}

assertEq(oomRejections > 0, true);
