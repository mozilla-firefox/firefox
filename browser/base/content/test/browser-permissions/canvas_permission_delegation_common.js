/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* exported CANVAS_SIZE, drawPattern2D, drawPatternWebGL, classifyPixels */

// Shared by the test, the frame page and its worker. The pattern is two
// colors so that canvas randomization, which skips uniform images, applies.
const CANVAS_SIZE = 16;
const LEFT_COLOR = [255, 0, 0, 255];
const RIGHT_COLOR = [0, 0, 255, 255];

function drawPattern2D(ctx) {
  ctx.fillStyle = "rgb(255, 0, 0)";
  ctx.fillRect(0, 0, CANVAS_SIZE / 2, CANVAS_SIZE);
  ctx.fillStyle = "rgb(0, 0, 255)";
  ctx.fillRect(CANVAS_SIZE / 2, 0, CANVAS_SIZE / 2, CANVAS_SIZE);
}

function drawPatternWebGL(gl) {
  gl.clearColor(1, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(CANVAS_SIZE / 2, 0, CANVAS_SIZE / 2, CANVAS_SIZE);
  gl.clearColor(0, 0, 1, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.SCISSOR_TEST);
}

// Returns "exact" when the readback matches the drawn pattern, "randomized"
// when it only differs in the two lowest bits of some channels, which is what
// canvas randomization does, and "placeholder" otherwise.
function classifyPixels(data) {
  const pixelCount = CANVAS_SIZE * CANVAS_SIZE;
  if (data.length != pixelCount * 4) {
    return "placeholder";
  }
  let exact = true;
  for (let i = 0; i < pixelCount; i++) {
    const expected =
      i % CANVAS_SIZE < CANVAS_SIZE / 2 ? LEFT_COLOR : RIGHT_COLOR;
    for (let channel = 0; channel < 4; channel++) {
      const difference = Math.abs(data[i * 4 + channel] - expected[channel]);
      if (difference > 3) {
        return "placeholder";
      }
      exact &&= difference == 0;
    }
  }
  return exact ? "exact" : "randomized";
}
