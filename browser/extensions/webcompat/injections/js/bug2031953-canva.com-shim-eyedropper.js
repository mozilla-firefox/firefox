/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/* globals browser, cloneInto, exportFunction */

/**
 * Bug 2031953 - Shim the EyeDropper API
 *
 * Canva only shows its eyedropper button if window.EyeDropper exists.  We
 * define it, and have open() take a capture of the visible tab (through the
 * allow_visible_tab_capture custom function in the background), then cover
 * the viewport with an overlay and magnifying loupe so the user can pick a
 * pixel.  This runs isolated so the capture is never exposed to the page;
 * only the single color the user picks is.
 */

const pageWindow = window.wrappedJSObject;

if (!pageWindow.EyeDropper) {
  console.info(
    "EyeDropper has been shimmed for compatibility reasons. See https://bugzil.la/2031953 for details."
  );

  const LOUPE_PIXELS = 11;
  const LOUPE_SIZE = 121;
  const SWALLOWED_EVENTS = [
    "pointerdown",
    "pointermove",
    "pointerup",
    "mousedown",
    "mousemove",
    "mouseup",
    "click",
    "dblclick",
    "contextmenu",
    "wheel",
  ];
  const KEY_EVENTS = ["keydown", "keyup", "keypress"];

  let picking = false;
  let onPickerEvent = null;

  // Registered before any page script runs, so these capture listeners on
  // window fire ahead of the page's own while the picker is open.
  for (const type of [...SWALLOWED_EVENTS, ...KEY_EVENTS]) {
    window.addEventListener(type, e => onPickerEvent?.(e), {
      capture: true,
      passive: false,
    });
  }

  const pageError = (message, name) =>
    new pageWindow.DOMException(message, name);

  const setStyles = (element, styles) => {
    for (const [name, value] of Object.entries(styles)) {
      element.style.setProperty(name, value, "important");
    }
  };

  const toHex = ([r, g, b]) =>
    "#" + [r, g, b].map(c => c.toString(16).padStart(2, "0")).join("");

  async function captureVisibleTab() {
    const dataURL = await browser.runtime.sendMessage({
      type: "webcompat-capture-visible-tab",
    });
    const bytes = Uint8Array.fromBase64(dataURL.split(",")[1]);
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: "image/png" })
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas
      .getContext("2d", { willReadFrequently: true })
      .drawImage(bitmap, 0, 0);
    return canvas;
  }

  function pickColor(source, signal) {
    return new Promise((resolve, reject) => {
      const sourceCtx = source.getContext("2d", { willReadFrequently: true });
      const scale = source.width / window.innerWidth;

      const host = document.createElement("div");
      host.popover = "manual";
      setStyles(host, {
        position: "fixed",
        inset: "0",
        width: "100vw",
        height: "100vh",
        "max-width": "none",
        "max-height": "none",
        margin: "0",
        padding: "0",
        border: "0",
        overflow: "hidden",
        background: "transparent",
        cursor: "crosshair",
      });

      const loupe = document.createElement("canvas");
      loupe.width = LOUPE_SIZE;
      loupe.height = LOUPE_SIZE;
      setStyles(loupe, {
        display: "none",
        position: "absolute",
        width: `${LOUPE_SIZE}px`,
        height: `${LOUPE_SIZE}px`,
        "border-radius": "50%",
        border: "3px solid",
        "box-shadow": "0 0 4px rgba(0, 0, 0, 0.6)",
        "pointer-events": "none",
      });
      host.attachShadow({ mode: "closed" }).append(loupe);

      const loupeCtx = loupe.getContext("2d");
      loupeCtx.imageSmoothingEnabled = false;
      const cell = LOUPE_SIZE / LOUPE_PIXELS;
      const half = Math.floor(LOUPE_PIXELS / 2);

      let color;

      const update = ({ clientX, clientY }) => {
        const x = Math.floor(clientX * scale);
        const y = Math.floor(clientY * scale);
        color = toHex(sourceCtx.getImageData(x, y, 1, 1).data);
        loupeCtx.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
        loupeCtx.drawImage(
          source,
          x - half,
          y - half,
          LOUPE_PIXELS,
          LOUPE_PIXELS,
          0,
          0,
          LOUPE_SIZE,
          LOUPE_SIZE
        );
        loupeCtx.strokeStyle = "white";
        loupeCtx.strokeRect(half * cell, half * cell, cell, cell);
        setStyles(loupe, {
          display: "block",
          left: `${clientX - LOUPE_SIZE / 2}px`,
          top: `${clientY - LOUPE_SIZE / 2}px`,
          "border-color": color,
        });
      };

      const finish = () => {
        onPickerEvent = null;
        signal?.removeEventListener("abort", onAbort);
        host.remove();
        picking = false;
      };

      const cancel = reason => {
        finish();
        reject(reason);
      };

      const onAbort = () => cancel(signal.reason);

      if (signal?.aborted) {
        onAbort();
        return;
      }

      onPickerEvent = e => {
        if (KEY_EVENTS.includes(e.type)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (e.type === "keydown" && e.key === "Escape") {
            cancel(pageError("The user canceled the selection.", "AbortError"));
          }
          return;
        }
        if (e.target !== host) {
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.type === "pointermove") {
          update(e);
        } else if (e.type === "contextmenu") {
          cancel(pageError("The user canceled the selection.", "AbortError"));
        } else if (e.type === "click" && e.button === 0) {
          update(e);
          finish();
          resolve(color);
        }
      };
      signal?.addEventListener("abort", onAbort);

      document.documentElement.append(host);
      host.showPopover();
    });
  }

  function open(options) {
    const signal = options?.signal;
    return new pageWindow.Promise(
      exportFunction((resolve, reject) => {
        if (picking) {
          reject(
            pageError("An eyedropper is already open.", "InvalidStateError")
          );
          return;
        }
        if (!navigator.userActivation.isActive) {
          reject(
            pageError(
              "EyeDropper.open() requires user activation.",
              "NotAllowedError"
            )
          );
          return;
        }
        if (signal?.aborted) {
          reject(signal.reason);
          return;
        }
        picking = true;
        captureVisibleTab().then(
          source =>
            pickColor(source, signal).then(
              sRGBHex => resolve(cloneInto({ sRGBHex }, pageWindow)),
              reject
            ),
          () => {
            picking = false;
            reject(pageError("Unable to capture the page.", "OperationError"));
          }
        );
      }, pageWindow)
    );
  }

  exportFunction(
    function EyeDropper() {
      const eyeDropper = new pageWindow.Object();
      exportFunction(open, eyeDropper, { defineAs: "open" });
      return eyeDropper;
    },
    pageWindow,
    { defineAs: "EyeDropper" }
  );
}
