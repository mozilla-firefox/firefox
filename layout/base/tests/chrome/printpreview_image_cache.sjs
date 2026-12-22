// Serves an image that must be revalidated on every use, and lets the test
// count requests for it and hold requests until it releases them.
//
//   ?img&token=T           the image (blue-32x32.png), or held if holding
//   ?count&token=T         number of image requests seen so far
//   ?waitcount=N&token=T   responds once N image requests have been seen
//   ?hold&token=T          hold image requests from now on
//   ?release&token=T&file=F  finish held image requests with file F

function getFileStream(filename) {
  let self = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  self.initWithPath(getState("__LOCATION__"));
  let file = self.parent;
  file.append(filename);
  let fileStream = Cc[
    "@mozilla.org/network/file-input-stream;1"
  ].createInstance(Ci.nsIFileInputStream);
  fileStream.init(file, 1, 0, false);
  return fileStream;
}

function setGlobalState(data, key) {
  let x = {
    data,
    QueryInterface: ChromeUtils.generateQI([]),
  };
  x.wrappedJSObject = x;
  setObjectState(key, x);
}

function getGlobalState(key) {
  let data;
  getObjectState(key, function (x) {
    data = x && x.wrappedJSObject.data;
  });
  return data;
}

function sendImage(response, filename) {
  response.setStatusLine("1.1", 200, "OK");
  response.setHeader("Content-Type", "image/png", false);
  response.setHeader("Cache-Control", "no-cache", false);
  let inputStream = getFileStream(filename);
  response.bodyOutputStream.writeFrom(inputStream, inputStream.available());
  inputStream.close();
}

function handleRequest(request, response) {
  let params = new URLSearchParams(request.queryString);
  let token = params.get("token");
  let countKey = "count-" + token;
  let holdKey = "hold-" + token;
  let waitersKey = "waiters-" + token;

  if (params.has("count")) {
    response.setHeader("Content-Type", "text/plain", false);
    response.setHeader("Cache-Control", "no-store", false);
    response.write(String(getGlobalState(countKey) || 0));
    return;
  }

  if (params.has("waitcount")) {
    let target = Number(params.get("waitcount"));
    response.setHeader("Cache-Control", "no-store", false);
    if ((getGlobalState(countKey) || 0) >= target) {
      response.write("ok");
      return;
    }
    response.processAsync();
    let waiters = getGlobalState(waitersKey) || [];
    waiters.push({ target, response });
    setGlobalState(waiters, waitersKey);
    return;
  }

  if (params.has("hold")) {
    setGlobalState([], holdKey);
    response.setHeader("Cache-Control", "no-store", false);
    response.write("ok");
    return;
  }

  if (params.has("release")) {
    let held = getGlobalState(holdKey) || [];
    setGlobalState(null, holdKey);
    for (let heldResponse of held) {
      sendImage(heldResponse, params.get("file"));
      heldResponse.finish();
    }
    response.setHeader("Cache-Control", "no-store", false);
    response.write("ok");
    return;
  }

  let count = (getGlobalState(countKey) || 0) + 1;
  setGlobalState(count, countKey);
  let waiters = getGlobalState(waitersKey) || [];
  setGlobalState(
    waiters.filter(waiter => waiter.target > count),
    waitersKey
  );
  for (let waiter of waiters) {
    if (waiter.target <= count) {
      waiter.response.write("ok");
      waiter.response.finish();
    }
  }

  let held = getGlobalState(holdKey);
  if (held) {
    response.processAsync();
    held.push(response);
    return;
  }

  sendImage(response, "blue-32x32.png");
}
