// |jit-test| skip-if: !getJitCompilerOptions()['baseline.enable']
// Test that a Baseline JIT frame at the first op of a statement reports that
// statement's position, not the previous one's. The array literal is long
// enough that the return statement's position note comes after an xdelta note
// at the same pc.

setJitCompilerOption("baseline.warmup.trigger", 0);
setJitCompilerOption("ion.warmup.trigger", 1000);

const ITERATION_COUNT = 50;

const results = [];
Object.defineProperty(globalThis, "scriptedGlobalGetter", {
  get() {
    // The Error stack uses the frame's bytecode pc, so it gives the expected
    // position of the caller's GetGName.
    const callerFrame = new Error().stack.split("\n")[1];
    const callerLocation = callerFrame.match(/:(\d+:\d+)$/)[1];
    results.push({ stack: readGeckoProfilingStack(), callerLocation });
    return 1;
  },
});

function statementStart() {
  let a = [1, 2, 3, 4, 5, 6, 7, 8];
  return scriptedGlobalGetter;
}

enableGeckoProfiling();
for (let i = 0; i < ITERATION_COUNT; i++) {
  statementStart();
}
disableGeckoProfiling();

let baselineFrames = 0;
for (const { stack, callerLocation } of results) {
  for (const physicalFrame of stack) {
    for (const frame of physicalFrame) {
      if (
        frame.kind !== "baseline-jit" ||
        !frame.label ||
        !frame.label.startsWith("statementStart ")
      ) {
        continue;
      }
      baselineFrames++;
      assertEq(
        `${frame.line}:${frame.column}`,
        callerLocation,
        "statementStart Baseline frame location"
      );
    }
  }
}
assertEq(baselineFrames > 0, true, "statementStart ran in Baseline");
