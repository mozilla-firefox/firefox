/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useSelector } from "react-redux";
import { actionCreators as ac, actionTypes as at } from "common/Actions.mjs";
import {
  WIDGET_USER_ACTIONS,
  WIDGET_SOURCES,
  setWidgetSize,
} from "common/WidgetsRegistry.mjs";
import { WidgetMenuFooter } from "./WidgetMenuFooter";
import { SizeSubmenu } from "./SizeSubmenu";
import { WidgetError } from "./WidgetError";
import { WidgetAboutDialog } from "./WidgetAboutDialog";
import { WidgetLoading } from "./WidgetLoading";
import { useWidgetTelemetry } from "./useWidgetTelemetry";
import { FRAMED_WIDGET_LOAD_TIMEOUT_MS } from "./useFramedWidgetMessages";
import { usePageVisible, useSrcAfterPageShown } from "./usePageVisible";

let aboutRequestSeq = 0;

const USER_ACTION_TYPES = {
  ...WIDGET_USER_ACTIONS,
  ABOUT: "about",
};

// The skeleton shapes appear this long after the cover goes up, which has to
// match the widget-loading-wait animation in _Widgets.scss.
const LOADING_SHAPES_DELAY_MS = 200;
// Once the shapes have appeared, the cover stays at least this long.
const LOADING_SHAPES_MIN_SHOWN_MS = 400;

/**
 * The moz-widget card of a widget entry drawn by a widget document.
 * Its menu holds the shared widget items, below any menuItems. Without a
 * document, the card shows a placeholder.
 *
 * While its document loads, the card covers it with a loading skeleton. If the
 * document isn't ready after FRAMED_WIDGET_LOAD_TIMEOUT_MS of the page being
 * visible, the card goes into its error state.
 *
 * @param {object} props
 * @param {Function} props.dispatch - Redux dispatch.
 * @param {object} props.entry - the widget entry
 * @param {string} props.size - the widget's size
 * @param {string} [props.displaySize] - the size the widget is drawn at, which
 *   can be larger than its size
 * @param {string} props.src - URL of the widget's document, or "" for none
 * @param {boolean} [props.readyOnLoad=true] - count the document's load as ready.
 * @param {object} props.widgetEnabledMap - Map of widget id to whether it is
 *   currently active, used by the Move submenu.
 * @param {React.ReactNode} [props.menuItems] - menu items drawn above the
 *   shared ones; omit for none
 * @param {Function} [props.onChangeSize] - called with the size the user
 *   chooses, after it is stored
 * @param {{current: Element|null}} [props.cardRef] - set to the moz-widget
 */
export function MozWidgetCard({
  dispatch,
  entry,
  size,
  displaySize = size,
  src: frameSrc,
  readyOnLoad = true,
  widgetEnabledMap,
  menuItems,
  onChangeSize,
  cardRef,
}) {
  const [lastSrc, setLastSrc] = useState(frameSrc);
  const [failure, setFailure] = useState(null);
  const [isReady, setIsReady] = useState(false);
  const [held, setHeld] = useState(false);
  const [seen, setSeen] = useState(false);
  const [aboutRequestId, setAboutRequestId] = useState(null);
  const [aboutDetails, setAboutDetails] = useState(null);
  const about = useSelector(state => state.ExtensionWidgetAbout);
  const sizeAtImpression = useRef(null);
  const loadStarted = useRef(null);
  const holdTimer = useRef(null);
  const src = useSrcAfterPageShown(frameSrc);
  const isPageVisible = usePageVisible();
  const waiting = !!src && !isReady && !failure;
  const loading = !!frameSrc && ((!isReady && !failure) || held);

  if (frameSrc !== lastSrc) {
    setLastSrc(frameSrc);
    setFailure(null);
    setIsReady(false);
  }

  if (aboutRequestId && !aboutDetails && about?.requestId === aboutRequestId) {
    setAboutDetails(about);
  }

  const { impressionRef, recordUserAction, recordError, recordReady } =
    useWidgetTelemetry({
      dispatch,
      widget: entry,
      widgetSize: size,
      onImpression: data => {
        sizeAtImpression.current = data.widget_size;
        setSeen(true);
      },
    });

  // Wait for both signals, in either order, so widgets_ready counts the same
  // population as widgets_impression. The size is the one the impression
  // recorded, since the user can resize between the two.
  const readyRecorded = useRef(false);
  useEffect(() => {
    if (seen && isReady && !readyRecorded.current) {
      readyRecorded.current = true;
      recordReady({ size: sizeAtImpression.current });
    }
  }, [seen, isReady, recordReady]);

  const widgetRef = useRef(null);
  const setCardRef = useCallback(
    el => {
      widgetRef.current = el;
      impressionRef(el);
      if (cardRef) {
        cardRef.current = el;
      }
    },
    [impressionRef, cardRef]
  );

  useLayoutEffect(() => {
    loadStarted.current = performance.now();
    return () => {
      clearTimeout(holdTimer.current);
      setHeld(false);
    };
  }, [src]);

  useEffect(() => {
    if (!waiting || !isPageVisible) {
      return undefined;
    }
    const timer = setTimeout(() => {
      widgetRef.current.reportError("load_timeout");
    }, FRAMED_WIDGET_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [src, waiting, isPageVisible]);

  useEffect(() => {
    const card = widgetRef.current;
    if (!card) {
      return undefined;
    }
    const onError = event => {
      loadStarted.current = null;
      clearTimeout(holdTimer.current);
      setHeld(false);
      setIsReady(false);
      setFailure({ title: card.title, reason: event.detail?.reason });
    };
    // Only the first ready of a load can hold the cover, so a later ready or a
    // recovery from an error never covers a widget that is already showing.
    const onReady = () => {
      if (loadStarted.current !== null) {
        const elapsed = performance.now() - loadStarted.current;
        const holdEnd = LOADING_SHAPES_DELAY_MS + LOADING_SHAPES_MIN_SHOWN_MS;
        loadStarted.current = null;
        if (elapsed >= LOADING_SHAPES_DELAY_MS && elapsed < holdEnd) {
          setHeld(true);
          holdTimer.current = setTimeout(
            () => setHeld(false),
            holdEnd - elapsed
          );
        }
      }
      setIsReady(true);
      setFailure(null);
    };
    card.addEventListener("widget-error", onError);
    card.addEventListener("widget-ready", onReady);
    return () => {
      card.removeEventListener("widget-error", onError);
      card.removeEventListener("widget-ready", onReady);
    };
  }, []);

  const handleChangeSize = useCallback(
    newSize => {
      dispatch(setWidgetSize(entry, newSize));
      onChangeSize?.(newSize);
      recordUserAction(USER_ACTION_TYPES.CHANGE_SIZE, {
        source: WIDGET_SOURCES.CONTEXT_MENU,
        value: newSize,
        size: newSize,
      });
    },
    [dispatch, entry, onChangeSize, recordUserAction]
  );

  const handleLearnMore = () => {
    recordUserAction(USER_ACTION_TYPES.LEARN_MORE, {
      source: WIDGET_SOURCES.CONTEXT_MENU,
    });
  };

  const handleAbout = () => {
    const requestId = String(++aboutRequestSeq);
    setAboutRequestId(requestId);
    setAboutDetails(null);
    dispatch(
      ac.OnlyToMain({
        type: at.WIDGETS_EXTENSIONS_ABOUT_REQUEST,
        data: { id: entry.extensionID, requestId },
      })
    );
    recordUserAction(USER_ACTION_TYPES.ABOUT, {
      source: WIDGET_SOURCES.CONTEXT_MENU,
    });
  };

  return (
    <>
      <moz-widget
        ref={setCardRef}
        widget-id={entry.id}
        size={displaySize}
        padded={!entry.generated}
        ready-on-load={readyOnLoad ? "" : undefined}
        // @backward-compat { version 163 }
        // Before 163, moz-widget ignores loading and has no loading slot or busy
        // state, so the frame shows while loading. Remove once 163 reaches Release.
        loading={loading}
        src={src}
        title={entry.name}
        data-l10n-id={entry.l10nId}
      >
        {!entry.generated && (
          <moz-widget-header
            slot="header"
            title={entry.name}
            data-l10n-id={entry.l10nId}
          >
            {entry.icon && (
              <img
                slot="leading"
                className="moz-widget-card-icon"
                src={entry.icon}
                alt=""
              />
            )}
          </moz-widget-header>
        )}
        {!frameSrc && <p data-l10n-id="newtab-widget-placeholder" />}
        {loading && src && (
          <WidgetLoading key={src} headerless={entry.generated} />
        )}
        {failure && (
          <WidgetError
            slot="error"
            recordError={recordError}
            title={entry.name ?? failure.title}
            headerless={entry.generated}
            errorType={failure.reason}
            l10nId={entry.errorL10nId}
          />
        )}
        <panel-list slot="menu" className="panel-list-no-icons">
          {menuItems}
          {entry.generated && (
            <panel-item
              data-l10n-id="newtab-widget-about-menu-item"
              onClick={handleAbout}
            />
          )}
          <WidgetMenuFooter
            dispatch={dispatch}
            widgetId={entry.id}
            widgetEnabledMap={widgetEnabledMap}
            widgetName={entry.telemetryName}
            enabledPref={entry.enabledPref}
            extensionID={entry.extensionID}
            widgetSize={size}
            learnMoreL10nId="newtab-widget-section-menu-learn-more"
            onLearnMore={handleLearnMore}
            showDivider={!!(menuItems || entry.generated)}
            sizeSubmenu={
              entry.validSizes.length > 1 ? (
                <SizeSubmenu
                  submenuId={`${entry.id}-size-submenu`}
                  sizes={entry.validSizes}
                  checkedSize={size}
                  onChangeSize={handleChangeSize}
                />
              ) : null
            }
          />
        </panel-list>
      </moz-widget>
      {/* The widget wrapper is hidden when the row collapses, which would hide
          an open modal and leave the page inert. */}
      {aboutDetails &&
        createPortal(
          <WidgetAboutDialog
            description={aboutDetails.description}
            installDate={aboutDetails.installDate}
            updateDate={aboutDetails.updateDate}
            onClose={() => {
              setAboutRequestId(null);
              setAboutDetails(null);
            }}
          />,
          widgetRef.current?.closest(".container") ?? document.body
        )}
    </>
  );
}
