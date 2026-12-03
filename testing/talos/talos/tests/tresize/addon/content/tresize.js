/*
 * tresize-test - A purer form of paint measurement than tpaint. This
 * test moves the current window to 10,10 with a 425x425 inner size,
 * then resizes the window outward MAX times measuring the amount of
 * time it takes to repaint each resize.  Calls the provided callback
 * with { average }, the mean resize time in milliseconds.
 */

async function runTest(callback, locationSearch) {
  const INCREMENT = 3;
  const MAX = 200;

  // Measure the time it take for the provided action to trigger a
  // MozAfterPaint event.  This function ensures that the event being
  // measured is really a result of the given action.
  function measurePaintTime(action, marker) {
    return new Promise(resolve => {
      let startTime;
      let lastTransaction = window.windowUtils.lastTransactionId;
      function painted(event) {
        if (event.transactionId <= lastTransaction) {
          return;
        }

        if (marker) {
          Profiler.subtestEnd(marker);
        }
        window.removeEventListener("MozAfterPaint", painted, true);
        let time = event.paintTimeStamp - startTime;
        resolve(time);
      }
      window.addEventListener("MozAfterPaint", painted, true);
      if (marker) {
        Profiler.subtestStart(marker);
      }
      startTime = window.performance.now();
      action();
    });
  }

  // Position the initial window and set up profiling...
  const kTargetInnerSize = 425;
  let windowSize = {
    height: window.outerHeight - window.innerHeight + kTargetInnerSize,
    width: window.outerWidth - window.innerWidth + kTargetInnerSize,
  };
  await measurePaintTime(() => {
    window.moveTo(10, 10);
    window.resizeTo(windowSize.width, windowSize.height);
  });

  Profiler.initFromURLQueryParams(locationSearch);
  Profiler.beginTest("tresize");

  let times = [];
  for (let i = 0; i < MAX; i++) {
    const marker = `resize ${i}`;
    windowSize.width += INCREMENT;
    windowSize.height += INCREMENT;

    let time = await measurePaintTime(() => {
      window.resizeTo(windowSize.width, windowSize.height);
    }, marker);
    times.push(time);

    await new Promise(resolve => setTimeout(resolve, 20));
  }

  let total = times.reduce((a, b) => a + b);
  let average = total / times.length;
  callback({ average });
}
