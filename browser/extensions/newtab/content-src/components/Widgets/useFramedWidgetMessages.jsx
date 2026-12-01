/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  normalizeLinkId,
  resolveFrameVariant,
} from "common/WidgetsRegistry.mjs";
import { usePageVisible } from "./usePageVisible";

// Protocol v1 rules from the framed-widgets host integration doc.
const TOKEN = /^[a-z][a-z0-9_]{0,63}$/;
const VALUE = /^[a-z0-9][a-z0-9_]{0,31}$/;
// RegExp#test coerces its argument, so undefined would pass as "undefined".
const isToken = x => typeof x === "string" && TOKEN.test(x);
const isValue = x => typeof x === "string" && VALUE.test(x);
const onlyKeys = (payload, keys) =>
  Object.keys(payload).every(key => keys.includes(key));

// Telemetry checks by message. Each new Glean event is opted in here.
const TELEMETRY_VALIDATORS = {
  user_event: p =>
    onlyKeys(p, ["user_action", "action_value"]) &&
    isToken(p.user_action) &&
    p.user_action !== "link_open" &&
    (p.action_value === undefined || isValue(p.action_value)),
  link_open: p => onlyKeys(p, ["link_id"]) && typeof p.link_id === "string",
};

function normalizeTelemetry(widget, type, message, payload) {
  if (type === "telemetry" && message === "link_open") {
    return [
      type,
      "user_event",
      {
        user_action: "link_open",
        action_value: normalizeLinkId(
          payload.link_id,
          widget.frameUserEvents?.link_open
        ),
      },
    ];
  }
  return [type, message, payload];
}

// Payload checks by message type. Messages of any other type, or that fail
// their check, are dropped.
const PAYLOAD_VALIDATORS = {
  widget_ready: p =>
    onlyKeys(p, ["protocol", "variant"]) &&
    Number.isInteger(p.protocol) &&
    (p.variant === undefined || isValue(p.variant)),
  widget_error: p =>
    onlyKeys(p, ["reason", "terminal"]) &&
    isToken(p.reason) &&
    typeof p.terminal === "boolean",
  action: (p, message) => isToken(message),
  telemetry: (p, message) =>
    Object.hasOwn(TELEMETRY_VALIDATORS, message) &&
    TELEMETRY_VALIDATORS[message](p),
};

// Without widget_ready by then, the widget is treated as failed. The iframe
// itself always loads, even when its URL is wrong, so widget_ready is the
// only sign that the widget's document works.
export const FRAMED_WIDGET_LOAD_TIMEOUT_MS = 12000;

/**
 * Calls onMessage for every valid message a framed widget's document posts.
 * The frame posts with targetOrigin "*" (about:newtab is opaque), so a message
 * only counts when it comes from the frame's window and origin on the
 * widget's channel, `<telemetryName>_widget`.
 *
 * @param {object} options
 * @param {object} options.widget - a WIDGET_REGISTRY entry
 * @param {string} options.src - URL of the widget's document
 * @param {object} options.iframeRef - ref to the widget's iframe
 * @param {Function} options.onMessage - called with (type, message, payload)
 */
export function useFramedWidgetMessages({ widget, src, iframeRef, onMessage }) {
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const channel = `${widget.telemetryName}_widget`;
  const frameOrigin = useMemo(() => {
    try {
      return new URL(src).origin;
    } catch {
      return null;
    }
  }, [src]);

  useEffect(() => {
    if (!frameOrigin) {
      return undefined;
    }
    function handleMessage(event) {
      const { data } = event;
      if (
        event.origin !== frameOrigin ||
        event.source !== iframeRef.current?.contentWindow ||
        data?.channel !== channel ||
        typeof data.payload !== "object" ||
        data.payload === null ||
        !PAYLOAD_VALIDATORS[data.type]?.(data.payload, data.message)
      ) {
        return;
      }
      onMessageRef.current(
        ...normalizeTelemetry(widget, data.type, data.message, data.payload)
      );
    }
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [frameOrigin, channel, iframeRef, widget]);
}

/**
 * Returns whether a framed widget's document has sent widget_ready, so the
 * frame can stay hidden until it has, and the variant it sent with it when
 * the widget's frameVariants list it. Calls onError with (reason, terminal)
 * for widget_errors, and with ("load_timeout", true) when widget_ready doesn't
 * arrive in time. The timeout only runs while the page is visible, since a
 * hidden tab can hold back the frame's load, and it starts over each time the
 * page is shown again: a frame that never loads only times out once the page
 * has been visible for the whole timeout in one stretch. So a frame can't flood
 * telemetry, each load reports a non-terminal reason once and nothing after
 * its first terminal error. A terminal error means the widget is unusable.
 * readyPayload is a new object for every widget_ready, including one from a
 * reload inside the frame.
 *
 * @param {object} options - see useFramedWidgetMessages, without onMessage
 * @param {Function} options.onError - called with (reason, terminal)
 * @param {*} [options.reloadKey] - changes when the caller remounts the iframe
 *   with the same src, which starts a new load just like a new src
 * @returns {{ready: boolean, readyPayload: object|null, variant: string|undefined}}
 */
export function useFramedWidgetReady({
  widget,
  src,
  iframeRef,
  onError,
  reloadKey,
}) {
  const [readyPayload, setReadyPayload] = useState(null);
  const ready = readyPayload !== null;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const [reportedReasons] = useState(() => new Set());
  const failedRef = useRef(false);

  useEffect(() => {
    setReadyPayload(null);
    reportedReasons.clear();
    failedRef.current = false;
  }, [src, reloadKey, reportedReasons]);

  const isPageVisible = usePageVisible();
  useEffect(() => {
    // Without a document there is nothing to wait for.
    if (ready || !src || !isPageVisible) {
      return undefined;
    }
    const timer = setTimeout(() => {
      if (!failedRef.current) {
        failedRef.current = true;
        onErrorRef.current("load_timeout", true);
      }
    }, FRAMED_WIDGET_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [src, reloadKey, ready, isPageVisible]);

  useFramedWidgetMessages({
    widget,
    src,
    iframeRef,
    onMessage(type, message, payload) {
      if (type === "widget_ready") {
        setReadyPayload(payload);
      } else if (type === "widget_error") {
        if (
          failedRef.current ||
          (!payload.terminal && reportedReasons.has(payload.reason))
        ) {
          return;
        }
        reportedReasons.add(payload.reason);
        failedRef.current = payload.terminal;
        onErrorRef.current(payload.reason, payload.terminal);
      }
    },
  });

  return {
    ready,
    readyPayload,
    variant: resolveFrameVariant(widget, readyPayload?.variant),
  };
}

/**
 * Returns the size a framed widget's document last asked for with a
 * `change_size` action (or null), and a function that drops it. Only the
 * widget's validSizes are accepted. The request is never written to the
 * widget's size pref. It is dropped when the widget's URL changes, and it
 * survives changes to the size pref (e.g. the user sets every widget to
 * medium), so the widget stays at the size it needs. Call clearRequestedSize
 * when the user picks a size for this widget, so their choice wins.
 *
 * @param {object} options - see useFramedWidgetMessages, without onMessage
 * @param {Function} [options.onAction] - called with (message, payload) for
 *   every action, change_size included
 * @returns {{requestedSize: string|null, clearRequestedSize: Function}}
 */
export function useFramedWidgetSize({ widget, src, iframeRef, onAction }) {
  const [requestedSize, setRequestedSize] = useState(null);

  useEffect(() => setRequestedSize(null), [src]);

  useFramedWidgetMessages({
    widget,
    src,
    iframeRef,
    onMessage(type, message, payload) {
      if (type !== "action") {
        return;
      }
      onAction?.(message, payload);
      if (
        message === "change_size" &&
        onlyKeys(payload, ["size"]) &&
        widget.validSizes.includes(payload.size)
      ) {
        setRequestedSize(payload.size);
      }
    },
  });

  const clearRequestedSize = useCallback(() => setRequestedSize(null), []);

  return { requestedSize, clearRequestedSize };
}
