/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { act, renderHook } from "@testing-library/react";
import { normalizeLinkId } from "common/WidgetsRegistry.mjs";
import {
  FRAMED_WIDGET_LOAD_TIMEOUT_MS,
  useFramedWidgetMessages,
  useFramedWidgetReady,
  useFramedWidgetSize,
} from "content-src/components/Widgets/useFramedWidgetMessages";

const ORIGIN = "https://widget.example.mozgcp.net";
const SRC = `${ORIGIN}/1.0.0/index.html`;
const WIDGET = {
  id: "travel",
  telemetryName: "travel",
  validSizes: ["medium", "large"],
  frameVariants: ["lagoon"],
  frameUserEvents: { link_open: ["summer_deals_2026_hub"] },
};

let iframe;
let iframeRef;

beforeEach(() => {
  iframe = document.createElement("iframe");
  document.body.appendChild(iframe);
  iframeRef = { current: iframe };
});

afterEach(() => {
  iframe.remove();
});

// jsdom does not honor `source` from the MessageEvent init dict, so it is
// forced onto the instance.
function post(data, { origin = ORIGIN, source } = {}) {
  const event = new MessageEvent("message", { data, origin });
  Object.defineProperty(event, "source", {
    value: source === undefined ? iframe.contentWindow : source,
  });
  act(() => {
    window.dispatchEvent(event);
  });
}

function message(type, payload = {}, extra = {}) {
  return { channel: "travel_widget", type, payload, sentAt: "", ...extra };
}

const action = (name, payload) => message("action", payload, { message: name });
const userEvent = payload =>
  message("telemetry", payload, { message: "user_event" });
const linkOpen = payload =>
  message("telemetry", payload, { message: "link_open" });

describe("useFramedWidgetMessages", () => {
  function renderMessages() {
    const onMessage = jest.fn();
    renderHook(() =>
      useFramedWidgetMessages({
        widget: WIDGET,
        src: SRC,
        iframeRef,
        onMessage,
      })
    );
    return onMessage;
  }

  it("passes on valid messages from the widget's frame, origin and channel", () => {
    const onMessage = renderMessages();
    post(action("explore_travel", { a: 1 }));
    post(message("widget_ready", { protocol: 1 }));
    post(userEvent({ user_action: "search_open", action_value: "beach" }));
    post(userEvent({ user_action: "route_swap" }));
    post(linkOpen({ link_id: "read_more" }));
    post(linkOpen({ link_id: "summer_deals_2026_hub" }));
    expect(onMessage.mock.calls).toEqual([
      ["action", "explore_travel", { a: 1 }],
      ["widget_ready", undefined, { protocol: 1 }],
      [
        "telemetry",
        "user_event",
        { user_action: "search_open", action_value: "beach" },
      ],
      ["telemetry", "user_event", { user_action: "route_swap" }],
      [
        "telemetry",
        "user_event",
        { user_action: "link_open", action_value: "read_more" },
      ],
      [
        "telemetry",
        "user_event",
        { user_action: "link_open", action_value: "summer_deals_2026_hub" },
      ],
    ]);
  });

  it("ignores messages from elsewhere or that break the protocol", () => {
    const onMessage = renderMessages();
    post(action("explore_travel"), { origin: "https://evil.example.com" });
    post(action("explore_travel"), { source: window });
    post({ ...action("explore_travel"), channel: "crossword_widget" });
    post(action("Explore Travel"));
    post({ ...action("explore_travel"), payload: null });
    post(message("unknown_type"));
    post(message("widget_ready", { protocol: 1, extra: true }));
    post(message("widget_error", { reason: "Oops", terminal: true }));
    post(message("widget_error", { terminal: true }));
    post(message("action"));
    post(message("telemetry", { user_action: "x" }, { message: "impression" }));
    post(
      message("telemetry", { user_action: "x" }, { message: "constructor" })
    );
    post(message("telemetry", { user_action: "x" }));
    post(userEvent({ user_action: "search_open", extra: true }));
    post(userEvent({ user_action: "Search Open" }));
    post(userEvent({ user_action: "search_open", action_value: "Beach" }));
    post(userEvent({ action_value: "beach" }));
    post(linkOpen({}));
    post(linkOpen({ link_id: 5 }));
    post(linkOpen({ link_id: "read_more", url: "https://www.example.com/" }));
    post(userEvent({ user_action: "link_open", action_value: "read_more" }));
    expect(onMessage).not.toHaveBeenCalled();
  });
});

describe("normalizeLinkId", () => {
  it("keeps short tokens and folds case, spaces and dashes", () => {
    expect(normalizeLinkId("read_more")).toBe("read_more");
    expect(normalizeLinkId(" Read-More ")).toBe("read_more");
    expect(normalizeLinkId("top 10")).toBe("top_10");
    expect(normalizeLinkId("x".repeat(16))).toBe("x".repeat(16));
  });

  it("keeps a listed id without the fallback rules, after folding it", () => {
    const allowed = ["example_link_click", "summer_deals_2026_hub"];
    expect(normalizeLinkId("example_link_click", allowed)).toBe(
      "example_link_click"
    );
    expect(normalizeLinkId(" Example-Link-Click ", allowed)).toBe(
      "example_link_click"
    );
    expect(normalizeLinkId("Summer_Deals_2026_Hub", allowed)).toBe(
      "summer_deals_2026_hub"
    );
    expect(normalizeLinkId("read_more", allowed)).toBe("read_more");
  });

  it("records anything else as other", () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    for (const id of [
      "",
      "https://www.example.com/page",
      "example.com",
      "a@b",
      "user_123456",
      "2026_11_30",
      "x".repeat(17),
      "f47ac10b-58cc-4372-a567-0e02b2c3d479",
      "a1b2c3d4",
      "zip_9_0_2_1_0",
    ]) {
      expect(normalizeLinkId(id)).toBe("other");
    }
    console.warn.mockRestore();
  });

  it("warns once per page, without the id", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.isolateModules(() => {
      const registry = require("common/WidgetsRegistry.mjs");
      registry.normalizeLinkId("read_more");
      expect(warn).not.toHaveBeenCalled();
      registry.normalizeLinkId("https://www.example.com/page");
      registry.normalizeLinkId("a1b2c3d4");
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).not.toContain("example");
    warn.mockRestore();
  });
});

describe("useFramedWidgetReady", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function renderReady() {
    const onError = jest.fn();
    const hook = renderHook(() =>
      useFramedWidgetReady({ widget: WIDGET, src: SRC, iframeRef, onError })
    );
    return { ...hook, onError };
  }

  it("is ready after widget_ready, with its variant and no timeout", () => {
    const { result, onError } = renderReady();
    expect(result.current).toEqual({
      ready: false,
      readyPayload: null,
      variant: undefined,
    });
    post(message("widget_ready", { protocol: 1, variant: "lagoon" }));
    expect(result.current).toEqual({
      ready: true,
      readyPayload: { protocol: 1, variant: "lagoon" },
      variant: "lagoon",
    });
    act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS));
    expect(onError).not.toHaveBeenCalled();
  });

  it("drops a variant the widget doesn't list", () => {
    const { result } = renderReady();
    post(message("widget_ready", { protocol: 1, variant: "london" }));
    expect(result.current).toMatchObject({ ready: true, variant: undefined });
  });

  it("reports a terminal load_timeout without widget_ready", () => {
    const { result, onError } = renderReady();
    act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS));
    expect(result.current.ready).toBe(false);
    expect(onError).toHaveBeenCalledWith("load_timeout", true);
  });

  describe("while the page is hidden", () => {
    let visibilityDescriptor;

    const setVisibility = value => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value,
      });
      act(() => document.dispatchEvent(new Event("visibilitychange")));
    };

    beforeEach(() => {
      visibilityDescriptor = Object.getOwnPropertyDescriptor(
        document,
        "visibilityState"
      );
    });

    afterEach(() => {
      if (visibilityDescriptor) {
        Object.defineProperty(
          document,
          "visibilityState",
          visibilityDescriptor
        );
      } else {
        delete document.visibilityState;
      }
    });

    it("doesn't run the load timeout until the page is visible", () => {
      const { onError } = renderReady();
      setVisibility("hidden");
      act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS * 2));
      expect(onError).not.toHaveBeenCalled();
      setVisibility("visible");
      act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS));
      expect(onError).toHaveBeenCalledWith("load_timeout", true);
    });

    it("starts the load timeout over when the page is shown again", () => {
      const { onError } = renderReady();
      act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS - 1));
      setVisibility("hidden");
      setVisibility("visible");
      act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS - 1));
      expect(onError).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(1));
      expect(onError).toHaveBeenCalledWith("load_timeout", true);
    });
  });

  it("doesn't time out without a document", () => {
    const onError = jest.fn();
    const { result } = renderHook(() =>
      useFramedWidgetReady({ widget: WIDGET, src: "", iframeRef, onError })
    );
    act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS));
    expect(result.current.ready).toBe(false);
    expect(onError).not.toHaveBeenCalled();
  });

  it("reports each non-terminal reason once and only the first terminal error", () => {
    const { onError } = renderReady();
    post(message("widget_error", { reason: "net_error", terminal: false }));
    post(message("widget_error", { reason: "net_error", terminal: false }));
    post(message("widget_error", { reason: "net_error", terminal: true }));
    post(message("widget_error", { reason: "render_failed", terminal: true }));
    post(message("widget_error", { reason: "other", terminal: false }));
    act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS));
    expect(onError.mock.calls).toEqual([
      ["net_error", false],
      ["net_error", true],
    ]);
  });

  it("reports widget_error with its terminal flag", () => {
    const { onError } = renderReady();
    post(message("widget_error", { reason: "render_failed", terminal: false }));
    expect(onError).toHaveBeenCalledWith("render_failed", false);
  });

  it("starts a new load when reloadKey changes", () => {
    const onError = jest.fn();
    const { result, rerender } = renderHook(
      ({ reloadKey }) =>
        useFramedWidgetReady({
          widget: WIDGET,
          src: SRC,
          iframeRef,
          onError,
          reloadKey,
        }),
      { initialProps: { reloadKey: 0 } }
    );
    post(message("widget_ready", { protocol: 1, variant: "lagoon" }));
    post(message("widget_error", { reason: "render_failed", terminal: true }));
    rerender({ reloadKey: 1 });
    expect(result.current).toMatchObject({ ready: false, variant: undefined });
    act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS));
    expect(onError.mock.calls).toEqual([
      ["render_failed", true],
      ["load_timeout", true],
    ]);
  });
});

describe("useFramedWidgetSize", () => {
  function renderSize() {
    const onAction = jest.fn();
    const hook = renderHook(
      props =>
        useFramedWidgetSize({
          widget: WIDGET,
          src: SRC,
          iframeRef,
          onAction,
          ...props,
        }),
      { initialProps: {} }
    );
    return { ...hook, onAction };
  }

  it("returns a valid size the widget asks for", () => {
    const { result, onAction } = renderSize();
    expect(result.current.requestedSize).toBeNull();
    post(action("change_size", { size: "large" }));
    expect(result.current.requestedSize).toBe("large");
    expect(onAction).toHaveBeenCalledWith("change_size", { size: "large" });
  });

  it("ignores sizes outside validSizes and unexpected payload keys", () => {
    const { result } = renderSize();
    post(action("change_size", { size: "xlarge" }));
    post(action("change_size", { size: "large", extra: true }));
    expect(result.current.requestedSize).toBeNull();
  });

  it("drops the request when cleared", () => {
    const { result } = renderSize();
    post(action("change_size", { size: "large" }));
    act(() => result.current.clearRequestedSize());
    expect(result.current.requestedSize).toBeNull();
  });

  it("drops the request when the widget's URL changes", () => {
    const { result, rerender } = renderSize();
    post(action("change_size", { size: "large" }));
    rerender({ src: `${ORIGIN}/1.0.1/index.html` });
    expect(result.current.requestedSize).toBeNull();
  });
});
