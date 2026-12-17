/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* global CANVAS_SIZE, drawPattern2D, drawPatternWebGL, classifyPixels */
importScripts("canvas_permission_delegation_common.js");

function blobToDataURL(blob) {
  return new FileReaderSync().readAsDataURL(blob);
}

async function extract(kind, transferredCanvas) {
  switch (kind) {
    case "worker-2d-getImageData": {
      const ctx = new OffscreenCanvas(CANVAS_SIZE, CANVAS_SIZE).getContext(
        "2d"
      );
      drawPattern2D(ctx);
      return {
        result: classifyPixels(
          ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data
        ),
      };
    }
    case "worker-2d-convertToBlob": {
      const canvas = new OffscreenCanvas(CANVAS_SIZE, CANVAS_SIZE);
      drawPattern2D(canvas.getContext("2d"));
      const blob = await canvas.convertToBlob({ type: "image/png" });
      return { dataURL: blobToDataURL(blob) };
    }
    case "worker-webgl-readPixels": {
      const gl = new OffscreenCanvas(CANVAS_SIZE, CANVAS_SIZE).getContext(
        "webgl",
        { preserveDrawingBuffer: true }
      );
      if (!gl) {
        return { result: "unavailable" };
      }
      drawPatternWebGL(gl);
      const pixels = new Uint8Array(CANVAS_SIZE * CANVAS_SIZE * 4);
      gl.readPixels(
        0,
        0,
        CANVAS_SIZE,
        CANVAS_SIZE,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels
      );
      return { result: classifyPixels(pixels) };
    }
    case "draw-transferred": {
      drawPattern2D(transferredCanvas.getContext("2d"));
      return { result: "drawn" };
    }
  }
  throw new Error(`Unknown worker extraction kind ${kind}`);
}

self.onmessage = async ({ data: { id, kind, canvas } }) => {
  try {
    self.postMessage({ id, value: await extract(kind, canvas) });
  } catch (e) {
    self.postMessage({ id, value: { error: String(e) } });
  }
};
