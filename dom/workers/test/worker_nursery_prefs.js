onmessage = function () {
  const gc = getJSTestingFunctions();
  postMessage({
    min: gc.gcparam("minNurseryBytes"),
    max: gc.gcparam("maxNurseryBytes"),
  });
};
