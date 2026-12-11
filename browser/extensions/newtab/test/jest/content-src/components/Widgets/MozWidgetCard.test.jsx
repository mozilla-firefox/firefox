/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { act, fireEvent, render } from "@testing-library/react";
import { INITIAL_STATE } from "common/Reducers.sys.mjs";
import { actionTypes as at } from "common/Actions.mjs";
import { WIDGET_REGISTRY } from "common/WidgetsRegistry.mjs";
import { MozWidgetCard } from "content-src/components/Widgets/MozWidgetCard";
import { FRAMED_WIDGET_LOAD_TIMEOUT_MS } from "content-src/components/Widgets/useFramedWidgetMessages";
import { WrapWithProvider } from "test/jest/test-utils";

const ENTRY = {
  id: "extensionWidget",
  telemetryName: "extension_widget",
  enabledPref: "widgets.extensionWidget.enabled",
  sizePref: "widgets.extensionWidget.size",
  validSizes: ["medium", "large"],
  extensionID: "fixture-widget@mozilla.org",
  name: "Tally",
};

function cardElement({
  entry = {},
  dispatch,
  prefs = {},
  src = "moz-extension://uuid/widget.html",
  size = "medium",
  displaySize = size,
  props = {},
  about = null,
  wrap = el => el,
}) {
  const state = {
    ...INITIAL_STATE,
    Prefs: { ...INITIAL_STATE.Prefs, values: prefs },
    ExtensionWidgetAbout: about,
  };
  return wrap(
    <WrapWithProvider state={state}>
      <MozWidgetCard
        dispatch={dispatch}
        entry={{ ...ENTRY, ...entry }}
        size={size}
        displaySize={displaySize}
        src={src}
        widgetEnabledMap={{}}
        {...props}
      />
    </WrapWithProvider>
  );
}

function renderCard(entry, prefs, src, size, displaySize, props) {
  const dispatch = jest.fn();
  const { container, rerender, unmount } = render(
    cardElement({ entry, dispatch, prefs, src, size, displaySize, props })
  );
  const card = container.querySelector("moz-widget");
  const header = card.querySelector("moz-widget-header");
  const menu = card.querySelector(':scope > panel-list[slot="menu"]');
  return { card, dispatch, header, menu, rerender, unmount };
}

function findUserEvent(dispatch, userAction) {
  return dispatch.mock.calls.find(
    ([action]) =>
      action.type === at.WIDGETS_USER_EVENT &&
      action.data.user_action === userAction
  )?.[0];
}

function aboutRequestId(dispatch) {
  return dispatch.mock.calls
    .filter(([action]) => action.type === at.WIDGETS_EXTENSIONS_ABOUT_REQUEST)
    .at(-1)[0].data.requestId;
}

function clickAbout(menu) {
  fireEvent.click(
    menu.querySelector('[data-l10n-id="newtab-widget-about-menu-item"]')
  );
}

function menuItems(menu) {
  return [...menu.children].map(el => el.dataset.l10nId ?? el.localName);
}

describe("<MozWidgetCard>", () => {
  let originalIntersectionObserver;
  let originalShowModal;
  let originalClose;
  let observerInstances;

  beforeEach(() => {
    originalShowModal = HTMLDialogElement.prototype.showModal;
    originalClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.showModal = jest.fn();
    HTMLDialogElement.prototype.close = jest.fn();
    observerInstances = [];
    originalIntersectionObserver = global.IntersectionObserver;
    global.IntersectionObserver = class MockIntersectionObserver {
      constructor(callback) {
        this.callback = callback;
        this.observed = [];
        observerInstances.push(this);
      }
      observe(el) {
        this.observed.push(el);
      }
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    global.IntersectionObserver = originalIntersectionObserver;
    HTMLDialogElement.prototype.showModal = originalShowModal;
    HTMLDialogElement.prototype.close = originalClose;
  });

  it("draws the entry's icon before its name in the header", () => {
    const { header } = renderCard({ icon: "chrome://test/content/icon.png" });
    const icon = header.querySelector(':scope > img[slot="leading"]');
    expect(icon.getAttribute("src")).toBe("chrome://test/content/icon.png");
    expect(icon.getAttribute("alt")).toBe("");
  });

  it("draws no header or padding for a generated widget", () => {
    const { card, header } = renderCard({
      generated: true,
      icon: "chrome://test/content/icon.png",
    });
    expect(header).toBeNull();
    expect(card.querySelector("img")).toBeNull();
    expect(card.hasAttribute("padded")).toBe(false);
  });

  it("keeps the menu and the name of a generated widget", () => {
    const { card, menu } = renderCard({ generated: true });
    expect(menuItems(menu)).toEqual([
      "newtab-widget-about-menu-item",
      "hr",
      "panel-item",
      "newtab-widget-menu-hide",
      "newtab-widget-section-menu-learn-more",
    ]);
    expect(card).toHaveAttribute("title", "Tally");
  });

  it("has no About for a non-generated widget", () => {
    const { menu } = renderCard({ generated: false });
    expect(
      menu.querySelector('[data-l10n-id="newtab-widget-about-menu-item"]')
    ).toBeNull();
    expect(menuItems(menu)).toEqual([
      "panel-item",
      "newtab-widget-menu-hide",
      "newtab-widget-section-menu-learn-more",
    ]);
  });

  it("asks for the details and records telemetry", () => {
    const { dispatch, menu } = renderCard({ generated: true });

    clickAbout(menu);

    const requests = dispatch.mock.calls.filter(
      ([action]) => action.type === at.WIDGETS_EXTENSIONS_ABOUT_REQUEST
    );
    expect(requests).toHaveLength(1);
    expect(requests[0][0]).toMatchObject({
      type: at.WIDGETS_EXTENSIONS_ABOUT_REQUEST,
      data: { id: ENTRY.extensionID, requestId: expect.any(String) },
      meta: { to: "ActivityStream:Main", skipLocal: true },
    });
    expect(aboutRequestId(dispatch)).not.toBe("");
    expect(document.querySelector("dialog")).toBeNull();
    expect(findUserEvent(dispatch, "about").data.widget_source).toBe(
      "context_menu"
    );
  });

  it("opens the dialog with the reply", () => {
    const { card, dispatch, menu, rerender } = renderCard({ generated: true });

    clickAbout(menu);
    rerender(
      cardElement({
        entry: { generated: true },
        dispatch,
        about: {
          requestId: aboutRequestId(dispatch),
          description: "A tally",
          installDate: 1000,
          updateDate: 2000,
        },
      })
    );

    const dialog = document.querySelector("dialog");
    expect(dialog).not.toBeNull();
    expect(card.querySelector("dialog")).toBeNull();
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(1);
    expect(dialog.querySelector("q")).toHaveTextContent("A tally");
  });

  it("opens the dialog for a reply without details", () => {
    const { dispatch, menu, rerender } = renderCard({ generated: true });

    clickAbout(menu);
    rerender(
      cardElement({
        entry: { generated: true },
        dispatch,
        about: {
          requestId: aboutRequestId(dispatch),
          description: null,
          installDate: null,
          updateDate: null,
        },
      })
    );

    const dialog = document.querySelector("dialog");
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector("q")).toBeNull();
    expect(dialog.querySelector("dd")).toBeNull();
  });

  it("ignores a reply to another request", () => {
    const { dispatch, menu, rerender } = renderCard({ generated: true });

    clickAbout(menu);
    rerender(
      cardElement({
        entry: { generated: true },
        dispatch,
        about: {
          requestId: "other",
          description: "A tally",
          installDate: null,
          updateDate: null,
        },
      })
    );

    expect(document.querySelector("dialog")).toBeNull();
  });

  it("never shows an earlier reply on reopening", () => {
    const { dispatch, menu, rerender } = renderCard({ generated: true });

    clickAbout(menu);
    const firstRequestId = aboutRequestId(dispatch);
    const reply = {
      requestId: firstRequestId,
      description: "A tally",
      installDate: 1000,
      updateDate: 2000,
    };
    rerender(
      cardElement({ entry: { generated: true }, dispatch, about: reply })
    );
    const dialog = document.querySelector("dialog");
    expect(dialog).not.toBeNull();

    fireEvent(dialog, new Event("close"));
    expect(document.querySelector("dialog")).toBeNull();

    clickAbout(menu);
    const secondRequestId = aboutRequestId(dispatch);
    expect(secondRequestId).not.toBe(firstRequestId);
    rerender(
      cardElement({ entry: { generated: true }, dispatch, about: reply })
    );
    expect(document.querySelector("dialog")).toBeNull();

    rerender(
      cardElement({
        entry: { generated: true },
        dispatch,
        about: { ...reply, requestId: secondRequestId },
      })
    );
    expect(document.querySelector("dialog")).not.toBeNull();
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledTimes(2);
  });

  it("keeps the open dialog when a late reply arrives", () => {
    const { dispatch, menu, rerender } = renderCard({ generated: true });

    clickAbout(menu);
    const firstRequestId = aboutRequestId(dispatch);
    clickAbout(menu);
    const secondRequestId = aboutRequestId(dispatch);
    expect(secondRequestId).not.toBe(firstRequestId);
    const reply = {
      requestId: secondRequestId,
      description: "Second",
      installDate: null,
      updateDate: null,
    };
    rerender(
      cardElement({ entry: { generated: true }, dispatch, about: reply })
    );
    expect(document.querySelector("dialog q")).toHaveTextContent("Second");

    rerender(
      cardElement({
        entry: { generated: true },
        dispatch,
        about: { ...reply, requestId: firstRequestId, description: "First" },
      })
    );
    const dialog = document.querySelector("dialog");
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector("q")).toHaveTextContent("Second");
  });

  it("does not reopen on a reply after dismissal", () => {
    const { dispatch, menu, rerender } = renderCard({ generated: true });

    clickAbout(menu);
    const reply = {
      requestId: aboutRequestId(dispatch),
      description: "A tally",
      installDate: 1000,
      updateDate: 2000,
    };
    rerender(
      cardElement({ entry: { generated: true }, dispatch, about: reply })
    );
    const dialog = document.querySelector("dialog");
    expect(dialog).not.toBeNull();

    fireEvent(dialog, new Event("close"));
    expect(document.querySelector("dialog")).toBeNull();

    rerender(
      cardElement({ entry: { generated: true }, dispatch, about: { ...reply } })
    );
    expect(document.querySelector("dialog")).toBeNull();
  });

  it("opens the About dialog outside the widget wrapper", () => {
    const dispatch = jest.fn();
    const wrap = el => (
      <div className="container">
        <div className="widget-wrapper">{el}</div>
      </div>
    );
    const { container, rerender } = render(
      cardElement({ entry: { generated: true }, dispatch, wrap })
    );
    const menu = container.querySelector('panel-list[slot="menu"]');

    clickAbout(menu);
    rerender(
      cardElement({
        entry: { generated: true },
        dispatch,
        wrap,
        about: {
          requestId: aboutRequestId(dispatch),
          description: "A tally",
          installDate: 1000,
          updateDate: 2000,
        },
      })
    );

    const dialog = document.querySelector("dialog");
    expect(dialog.parentElement).toBe(container.querySelector(".container"));
    expect(container.querySelector(".widget-wrapper dialog")).toBeNull();
  });

  it("keeps the placeholder for a generated widget without a document", () => {
    const { card } = renderCard({ generated: true }, {}, "");
    expect(
      card.querySelector(':scope > p[data-l10n-id="newtab-widget-placeholder"]')
    ).not.toBeNull();
  });

  it("keeps the header and padding when generated is false", () => {
    const { card, header } = renderCard({ generated: false });
    expect(header).not.toBeNull();
    expect(card.hasAttribute("padded")).toBe(true);
  });

  it("shows a placeholder without a document", () => {
    const { card } = renderCard({}, {}, "");
    expect(
      card.querySelector(':scope > p[data-l10n-id="newtab-widget-placeholder"]')
    ).not.toBeNull();
  });

  it("shows no placeholder with a document", () => {
    const { card } = renderCard();
    expect(card.querySelector(":scope > p")).toBeNull();
  });

  it("lets the page load count as ready", () => {
    const { card } = renderCard();
    expect(card).toHaveAttribute("ready-on-load", "");
  });

  it("leaves ready to a card that says so", () => {
    const { card } = renderCard({}, {}, undefined, "medium", "medium", {
      readyOnLoad: false,
    });
    expect(card).not.toHaveAttribute("ready-on-load");
  });

  it("draws no icon for an entry without one", () => {
    const { header } = renderCard();
    expect(header.querySelector("img")).toBeNull();
  });

  it("renders the shared widget items", () => {
    const { menu } = renderCard();
    expect(menuItems(menu)).toEqual([
      "panel-item",
      "newtab-widget-menu-hide",
      "newtab-widget-section-menu-learn-more",
    ]);
  });

  it("localizes the card and header with the entry's l10nId", () => {
    const { card, header } = renderCard({ l10nId: "tally-name" });
    expect(card).toHaveAttribute("data-l10n-id", "tally-name");
    expect(header).toHaveAttribute("data-l10n-id", "tally-name");
  });

  it("titles the card with the widget's name", () => {
    const { card } = renderCard();
    expect(card).toHaveAttribute("title", "Tally");
  });

  it("renders only Hide and Learn more without sizes", () => {
    const { menu } = renderCard({ validSizes: ["large"] });
    expect(menuItems(menu)).toEqual([
      "newtab-widget-menu-hide",
      "newtab-widget-section-menu-learn-more",
    ]);
  });

  it("sets the size through its feed and records change_size", () => {
    const { dispatch, menu } = renderCard();
    fireEvent.click(menu.querySelector("panel-item[data-size='large']"));

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: at.WIDGETS_EXTENSIONS_SET,
        data: { id: ENTRY.extensionID, size: "large" },
      })
    );
    expect(findUserEvent(dispatch, "change_size").data).toMatchObject({
      widget_name: "extension_widget",
      widget_source: "context_menu",
      action_value: "large",
      widget_size: "large",
    });
  });

  it("records learn_more", () => {
    const { dispatch, menu } = renderCard();
    fireEvent.click(
      menu.querySelector(
        "panel-item[data-l10n-id='newtab-widget-section-menu-learn-more']"
      )
    );

    expect(findUserEvent(dispatch, "learn_more").data).toMatchObject({
      widget_name: "extension_widget",
      widget_source: "context_menu",
    });
  });

  it("draws the card at its display size", () => {
    const { card } = renderCard({}, {}, undefined, "medium", "large");
    expect(card).toHaveAttribute("size", "large");
  });

  it("draws menu items above the shared items", () => {
    const { menu } = renderCard({}, {}, undefined, "medium", "medium", {
      menuItems: <panel-item data-l10n-id="tally-extra" />,
    });
    expect(menuItems(menu)).toEqual([
      "tally-extra",
      "hr",
      "panel-item",
      "newtab-widget-menu-hide",
      "newtab-widget-section-menu-learn-more",
    ]);
  });

  it("tells onChangeSize the size the user chooses", () => {
    const onChangeSize = jest.fn();
    const { menu } = renderCard({}, {}, undefined, "medium", "medium", {
      onChangeSize,
    });
    fireEvent.click(menu.querySelector("panel-item[data-size='large']"));
    expect(onChangeSize).toHaveBeenCalledWith("large");
  });

  it("sets cardRef to the moz-widget", () => {
    const cardRef = { current: null };
    const { card } = renderCard({}, {}, undefined, "medium", "medium", {
      cardRef,
    });
    expect(cardRef.current).toBe(card);
  });

  describe("the loading cover", () => {
    const visibilityDescriptor = Object.getOwnPropertyDescriptor(
      document,
      "visibilityState"
    );

    function setVisibility(value) {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value,
      });
      act(() => document.dispatchEvent(new Event("visibilitychange")));
    }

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

    describe("timing", () => {
      beforeEach(() => {
        jest.useFakeTimers();
      });

      afterEach(() => {
        jest.useRealTimers();
      });

      it("uncovers at once on a ready before 200ms", () => {
        const { card } = renderCard();

        act(() => jest.advanceTimersByTime(150));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });

        expect(card).not.toHaveAttribute("loading");
      });

      it("holds the cover until 600ms on a ready at 260ms", () => {
        const { card } = renderCard();

        act(() => jest.advanceTimersByTime(260));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        expect(card).toHaveAttribute("loading");

        act(() => jest.advanceTimersByTime(339));
        expect(card).toHaveAttribute("loading");

        act(() => jest.advanceTimersByTime(1));
        expect(card).not.toHaveAttribute("loading");
      });

      it("starts the hold clock when the page is shown", () => {
        setVisibility("hidden");
        const { card } = renderCard();

        act(() => jest.advanceTimersByTime(5000));
        expect(jest.getTimerCount()).toBe(0);

        setVisibility("visible");
        act(() => jest.advanceTimersByTime(260));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        expect(card).toHaveAttribute("loading");

        act(() => jest.advanceTimersByTime(340));
        expect(card).not.toHaveAttribute("loading");
      });

      it("keeps the widget uncovered on a second ready after an early one", () => {
        const { card } = renderCard();

        act(() => jest.advanceTimersByTime(150));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        act(() => jest.advanceTimersByTime(150));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });

        expect(card).not.toHaveAttribute("loading");
      });

      it("does not hold the cover for a widget that recovers", () => {
        const { card } = renderCard();

        act(() => jest.advanceTimersByTime(100));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-error"));
        });
        act(() => jest.advanceTimersByTime(200));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });

        expect(card).not.toHaveAttribute("loading");
      });

      it("uncovers at once on a ready after 600ms", () => {
        const { card } = renderCard();

        act(() => jest.advanceTimersByTime(900));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });

        expect(card).not.toHaveAttribute("loading");
      });

      it("drops a pending hold on error", () => {
        const { card } = renderCard();

        act(() => jest.advanceTimersByTime(260));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        expect(card).toHaveAttribute("loading");

        act(() => {
          card.dispatchEvent(new CustomEvent("widget-error"));
        });
        expect(card).not.toHaveAttribute("loading");
        expect(card.querySelector(".widget-error")).not.toBeNull();

        act(() => jest.advanceTimersByTime(400));
        expect(card).not.toHaveAttribute("loading");
      });

      it("keeps a new document covered past the old hold", () => {
        const { card, dispatch, rerender } = renderCard();
        const waitingTimerCount = jest.getTimerCount();

        act(() => jest.advanceTimersByTime(260));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        expect(card).toHaveAttribute("loading");

        rerender(
          cardElement({ dispatch, src: "moz-extension://uuid/other.html" })
        );
        expect(jest.getTimerCount()).toBe(waitingTimerCount);
        act(() => jest.advanceTimersByTime(260));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        expect(card).toHaveAttribute("loading");

        act(() => jest.advanceTimersByTime(81));
        expect(card).toHaveAttribute("loading");

        act(() => jest.advanceTimersByTime(259));
        expect(card).not.toHaveAttribute("loading");
      });

      it("replaces the hold timer on a second ready", () => {
        const { card, dispatch, rerender } = renderCard();
        const waitingTimerCount = jest.getTimerCount();

        act(() => jest.advanceTimersByTime(260));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        act(() => jest.advanceTimersByTime(40));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });

        rerender(
          cardElement({ dispatch, src: "moz-extension://uuid/other.html" })
        );
        expect(jest.getTimerCount()).toBe(waitingTimerCount);
        act(() => jest.advanceTimersByTime(400));

        expect(card).toHaveAttribute("loading");
      });

      it("leaves no timer after unmount", () => {
        const { card, unmount } = renderCard();

        act(() => jest.advanceTimersByTime(260));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        unmount();

        expect(jest.getTimerCount()).toBe(0);
      });

      it("reports load_timeout after 12s of waiting", () => {
        const { card } = renderCard();
        card.reportError = jest.fn();

        act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS - 1));
        expect(card.reportError).not.toHaveBeenCalled();

        act(() => jest.advanceTimersByTime(1));
        expect(card.reportError).toHaveBeenCalledTimes(1);
        expect(card.reportError).toHaveBeenCalledWith("load_timeout");
      });

      it("stops the timeout once ready", () => {
        const { card } = renderCard();
        card.reportError = jest.fn();

        act(() => jest.advanceTimersByTime(100));
        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });
        act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS));

        expect(card.reportError).not.toHaveBeenCalled();
      });

      it("runs the timeout only while the page is visible", () => {
        setVisibility("visible");
        const { card } = renderCard();
        card.reportError = jest.fn();

        act(() =>
          jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS - 1000)
        );
        setVisibility("hidden");
        act(() => jest.advanceTimersByTime(5000));
        expect(card.reportError).not.toHaveBeenCalled();

        setVisibility("visible");
        act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS - 1));
        expect(card.reportError).not.toHaveBeenCalled();

        act(() => jest.advanceTimersByTime(1));
        expect(card.reportError).toHaveBeenCalledTimes(1);
        expect(card.reportError).toHaveBeenCalledWith("load_timeout");
      });

      it("records load_timeout once the timeout message is on screen", () => {
        const { card, dispatch } = renderCard();
        card.reportError = reason =>
          card.dispatchEvent(
            new CustomEvent("widget-error", { detail: { reason } })
          );

        act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS));
        const error = card.querySelector(".widget-error");
        const observer = observerInstances.at(-1);
        observer.callback([{ isIntersecting: true, target: error }], observer);

        const errorTypes = dispatch.mock.calls
          .filter(([action]) => action.type === at.WIDGETS_ERROR)
          .map(([action]) => action.data.error_type);
        expect(errorTypes).toEqual(["load_timeout"]);
      });

      it("recovers a widget that loads after the timeout", () => {
        const { card } = renderCard();
        card.reportError = jest.fn();

        act(() => jest.advanceTimersByTime(FRAMED_WIDGET_LOAD_TIMEOUT_MS));
        expect(card.reportError).toHaveBeenCalledWith("load_timeout");
        act(() => {
          card.dispatchEvent(
            new CustomEvent("widget-error", {
              detail: { reason: "load_timeout" },
            })
          );
        });
        expect(card.querySelector(".widget-error")).not.toBeNull();

        act(() => {
          card.dispatchEvent(new CustomEvent("widget-ready"));
        });

        expect(card).not.toHaveAttribute("loading");
        expect(card.querySelector(".widget-error")).toBeNull();
      });
    });

    it("covers a widget with a document until it reports ready", () => {
      const { card } = renderCard();
      expect(card).toHaveAttribute("loading");
      const loading = card.querySelector(":scope > .widget-loading");
      expect(loading).toHaveAttribute("slot", "loading");
      expect(loading).toHaveAttribute("aria-hidden", "true");
      expect(loading.querySelectorAll(".widget-loading-shape")).toHaveLength(4);

      act(() => {
        card.dispatchEvent(new CustomEvent("widget-ready"));
      });

      expect(card).not.toHaveAttribute("loading");
      expect(card.querySelector(".widget-loading")).toBeNull();
    });

    it("leaves room for the header a generated widget doesn't draw", () => {
      const { card } = renderCard({ generated: true });
      expect(card.querySelector(".widget-loading")).toHaveClass(
        "widget-loading-headerless"
      );
    });

    it("leaves no extra room on a widget with a header", () => {
      const { card } = renderCard();
      expect(card.querySelector(".widget-loading")).not.toHaveClass(
        "widget-loading-headerless"
      );
    });

    it("drops the cover on widget-error", () => {
      const { card } = renderCard();
      expect(card).toHaveAttribute("loading");
      expect(card.querySelector(".widget-loading")).not.toBeNull();

      act(() => {
        card.dispatchEvent(new CustomEvent("widget-error"));
      });

      expect(card).not.toHaveAttribute("loading");
      expect(card.querySelector(".widget-error")).not.toBeNull();
      expect(card.querySelector(".widget-loading")).toBeNull();
    });

    it("never covers a card without a document", () => {
      const { card } = renderCard({}, {}, "");
      expect(card).not.toHaveAttribute("loading");
      expect(card.querySelector(".widget-loading")).toBeNull();
      expect(
        card.querySelector(
          ':scope > p[data-l10n-id="newtab-widget-placeholder"]'
        )
      ).not.toBeNull();
    });

    it("covers again for a new document", () => {
      const { card, dispatch, rerender } = renderCard();
      act(() => {
        card.dispatchEvent(new CustomEvent("widget-ready"));
      });
      expect(card).not.toHaveAttribute("loading");

      rerender(
        cardElement({ dispatch, src: "moz-extension://uuid/other.html" })
      );

      expect(card).toHaveAttribute("loading");
      expect(card.querySelector(".widget-loading")).not.toBeNull();
    });

    it("restarts the skeleton for a new document while loading", () => {
      const { card, dispatch, rerender } = renderCard();
      const loading = card.querySelector(".widget-loading");

      rerender(
        cardElement({ dispatch, src: "moz-extension://uuid/other.html" })
      );

      const nextLoading = card.querySelector(".widget-loading");
      expect(nextLoading).not.toBeNull();
      expect(nextLoading).not.toBe(loading);
    });

    it("draws no shapes before the page is shown", () => {
      setVisibility("hidden");
      const { card } = renderCard();
      expect(card).toHaveAttribute("loading");
      expect(card.querySelector(".widget-loading")).toBeNull();

      setVisibility("visible");

      expect(card.querySelector(".widget-loading")).not.toBeNull();
    });
  });

  describe("impression telemetry", () => {
    it("records an impression of the card", () => {
      const { card, dispatch } = renderCard();
      const [observer] = observerInstances;
      expect(observer.observed).toEqual([card]);

      act(() => {
        observer.callback([{ isIntersecting: true, target: card }], observer);
      });

      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: at.WIDGETS_IMPRESSION,
          data: { widget_name: "extension_widget", widget_size: "medium" },
        })
      );
    });
  });

  describe("ready telemetry", () => {
    function see(card) {
      const [observer] = observerInstances;
      act(() => {
        observer.callback([{ isIntersecting: true, target: card }], observer);
      });
    }

    function reportReady(card) {
      act(() => {
        card.dispatchEvent(new CustomEvent("widget-ready"));
      });
    }

    function readys(dispatch) {
      return dispatch.mock.calls.filter(
        ([action]) => action.type === at.WIDGETS_READY
      );
    }

    it("records the widget once it reports ready and the card is seen", () => {
      const { card, dispatch } = renderCard();
      reportReady(card);
      see(card);

      expect(readys(dispatch)).toHaveLength(1);
      expect(readys(dispatch)[0][0].data).toMatchObject({
        widget_name: "extension_widget",
        widget_size: "medium",
      });
    });

    it("records the widget seen before it reports ready", () => {
      const { card, dispatch } = renderCard();
      see(card);
      reportReady(card);

      expect(readys(dispatch)).toHaveLength(1);
    });

    it("records nothing for a widget the user never saw", () => {
      const { card, dispatch } = renderCard();
      reportReady(card);

      expect(readys(dispatch)).toHaveLength(0);
    });

    it("records nothing until the widget reports itself ready", () => {
      const { card, dispatch } = renderCard();
      see(card);

      expect(readys(dispatch)).toHaveLength(0);
    });

    it("does not record ready while the widget has failed", () => {
      const { card, dispatch } = renderCard();
      reportReady(card);
      act(() => {
        card.dispatchEvent(new CustomEvent("widget-error"));
      });
      see(card);

      expect(readys(dispatch)).toHaveLength(0);

      reportReady(card);
      expect(readys(dispatch)).toHaveLength(1);
    });

    it("does not record ready from the previous document", () => {
      const { card, dispatch, rerender } = renderCard();
      reportReady(card);
      rerender(
        cardElement({ dispatch, src: "moz-extension://uuid/other.html" })
      );
      see(card);

      expect(readys(dispatch)).toHaveLength(0);

      reportReady(card);
      expect(readys(dispatch)).toHaveLength(1);
    });

    it("does not record a second time when the widget recovers", () => {
      const { card, dispatch } = renderCard();
      reportReady(card);
      see(card);
      act(() => {
        card.dispatchEvent(new CustomEvent("widget-error"));
      });
      reportReady(card);

      expect(readys(dispatch)).toHaveLength(1);
    });

    it("does not record a second time when the effect re-runs", () => {
      const { card, dispatch, rerender } = renderCard();
      reportReady(card);
      see(card);

      // A different dispatch function rebuilds recordReady, which the effect
      // depends on, so the effect runs again with both conditions still true.
      // Only readyRecorded stops a second event.
      rerender(cardElement({ dispatch: (...args) => dispatch(...args) }));

      expect(readys(dispatch)).toHaveLength(1);
    });

    it("records the size the impression used, not a later one", () => {
      const { card, dispatch, rerender } = renderCard();
      see(card);
      rerender(cardElement({ dispatch, size: "large" }));
      reportReady(card);

      expect(readys(dispatch)[0][0].data.widget_size).toBe("medium");
    });
  });

  // moz-widget decides the widget failed and signals it with widget-error and
  // widget-ready. The card only mounts and unmounts the message.
  describe("the error message", () => {
    function seeError(card) {
      const error = card.querySelector(".widget-error");
      const observer = observerInstances.at(-1);
      observer.callback([{ isIntersecting: true, target: error }], observer);
    }

    function errors(dispatch) {
      return dispatch.mock.calls.filter(
        ([action]) => action.type === at.WIDGETS_ERROR
      );
    }

    function reportError(card) {
      act(() => {
        card.dispatchEvent(new CustomEvent("widget-error"));
      });
    }

    function reportReady(card) {
      act(() => {
        card.dispatchEvent(new CustomEvent("widget-ready"));
      });
    }

    it("shows nothing until the widget reports a failure", () => {
      const { card } = renderCard();
      expect(card.querySelector(".widget-error")).toBeNull();
    });

    it("shows the generic message on widget-error", () => {
      const { card } = renderCard();
      reportError(card);

      expect(card.querySelector(".widget-error")).toHaveAttribute(
        "slot",
        "error"
      );
      expect(card.querySelector(".widget-error-text")).toHaveAttribute(
        "data-l10n-id",
        "newtab-widget-error-not-available"
      );
    });

    it("gives the message the widget's name, for the announcement", () => {
      const { card } = renderCard();
      reportError(card);

      expect(card.querySelector(".widget-error-title")).toHaveTextContent(
        "Tally"
      );
    });

    it("shows the name of a generated widget, which has no header", () => {
      const { card } = renderCard({ generated: true });
      reportError(card);

      const title = card.querySelector(".widget-error-title");
      expect(title).toHaveTextContent("Tally");
      expect(title).not.toHaveClass("sr-only");
    });

    it("hides the name of a widget with a header from sight", () => {
      const { card } = renderCard();
      reportError(card);

      expect(card.querySelector(".widget-error-title")).toHaveClass("sr-only");
    });

    it("uses the entry's own message when it has one", () => {
      const { card } = renderCard({
        errorL10nId: "newtab-test-widget-error",
      });
      reportError(card);

      expect(card.querySelector(".widget-error-text")).toHaveAttribute(
        "data-l10n-id",
        "newtab-test-widget-error"
      );
    });

    it("takes the message away again on widget-ready", () => {
      const { card } = renderCard();
      reportError(card);
      reportReady(card);

      expect(card.querySelector(".widget-error")).toBeNull();
    });

    it("drops the error message for a new document", () => {
      const { card, dispatch, rerender } = renderCard();
      reportError(card);
      expect(card.querySelector(".widget-error")).not.toBeNull();
      seeError(card);
      expect(errors(dispatch)).toHaveLength(1);

      rerender(
        cardElement({ dispatch, src: "moz-extension://uuid/other.html" })
      );

      expect(card.querySelector(".widget-error")).toBeNull();
      expect(errors(dispatch)).toHaveLength(1);

      reportError(card);
      seeError(card);
      expect(errors(dispatch)).toHaveLength(2);
    });

    it("drops the error message when the document goes", () => {
      const { card, dispatch, rerender } = renderCard();
      reportError(card);
      expect(card.querySelector(".widget-error")).not.toBeNull();
      seeError(card);
      expect(errors(dispatch)).toHaveLength(1);

      rerender(cardElement({ dispatch, src: "" }));

      expect(card.querySelector(".widget-error")).toBeNull();
      expect(errors(dispatch)).toHaveLength(1);
      expect(
        card.querySelector(
          ':scope > p[data-l10n-id="newtab-widget-placeholder"]'
        )
      ).not.toBeNull();
      expect(
        dispatch.mock.calls.filter(
          ([action]) => action.type === at.WIDGETS_READY
        )
      ).toHaveLength(0);
    });

    it("names the error after a widget without a name", () => {
      const entry = {
        ...WIDGET_REGISTRY.find(w => w.id === "wrexhamAFC"),
        name: undefined,
      };
      const { card } = renderCard(entry);
      card.title = "Wrexham AFC";
      reportError(card);

      expect(card.querySelector(".widget-error h2")).toHaveTextContent(
        "Wrexham AFC"
      );
    });

    it("names the error after the widget's name first", () => {
      const { card } = renderCard();
      card.title = "Something else";
      reportError(card);

      expect(card.querySelector(".widget-error h2")).toHaveTextContent("Tally");
    });

    it("leaves src alone, since moz-widget covers its own frame", () => {
      const { card } = renderCard();
      reportError(card);

      expect(card).toHaveAttribute("src", "moz-extension://uuid/widget.html");
    });

    it("records load_error once the message is on screen", () => {
      const { card, dispatch } = renderCard();
      reportError(card);
      const error = card.querySelector(".widget-error");
      const observer = observerInstances.at(-1);
      expect(observer.observed).toEqual([error]);

      observer.callback([{ isIntersecting: true, target: error }], observer);
      observer.callback([{ isIntersecting: true, target: error }], observer);

      const errors = dispatch.mock.calls.filter(
        ([action]) => action.type === at.WIDGETS_ERROR
      );
      expect(errors).toHaveLength(1);
      expect(errors[0][0].data).toMatchObject({
        widget_name: "extension_widget",
        widget_size: "medium",
        error_type: "load_error",
      });
    });

    it("records the widget's own reason as the error type", () => {
      const { card, dispatch } = renderCard();
      act(() => {
        card.dispatchEvent(
          new CustomEvent("widget-error", {
            detail: { reason: "render_failed" },
          })
        );
      });
      seeError(card);

      expect(errors(dispatch)).toHaveLength(1);
      expect(errors(dispatch)[0][0].data).toMatchObject({
        error_type: "render_failed",
      });
    });

    it("records a widget that fails, recovers and fails again twice", () => {
      const { card, dispatch } = renderCard();
      const see = () => {
        const error = card.querySelector(".widget-error");
        const observer = observerInstances.at(-1);
        observer.callback([{ isIntersecting: true, target: error }], observer);
      };

      reportError(card);
      see();
      reportReady(card);
      reportError(card);
      see();

      const errors = dispatch.mock.calls.filter(
        ([action]) => action.type === at.WIDGETS_ERROR
      );
      expect(errors).toHaveLength(2);
    });

    it("records nothing for a failure the user never saw", () => {
      const { card, dispatch } = renderCard();
      reportError(card);
      reportReady(card);

      const errors = dispatch.mock.calls.filter(
        ([action]) => action.type === at.WIDGETS_ERROR
      );
      expect(errors).toHaveLength(0);
    });
  });
});
