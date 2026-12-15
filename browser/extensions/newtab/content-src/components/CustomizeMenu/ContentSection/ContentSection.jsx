/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import React from "react";
import { actionCreators as ac, actionTypes as at } from "common/Actions.mjs";
import { SectionsMgmtPanel } from "../SectionsMgmtPanel/SectionsMgmtPanel";
import { ThemesManagementPanel } from "../ThemesManagementPanel/ThemesManagementPanel";
import { WallpaperCategories } from "../../WallpaperCategories/WallpaperCategories";
// @nova-cleanup(move-directory): Update import path after WidgetsManagementPanel moves to components/CustomizeMenu/
import { WidgetsManagementPanel } from "content-src/components/Nova/CustomizeMenu/WidgetsManagementPanel/WidgetsManagementPanel";

const PREF_INFERRED_PERSONALIZATION =
  "discoverystream.sections.personalization.inferred.user.enabled";

// `theme-picker` is imported lazily, so it may still be an undefined custom element
// when React renders it. In that state React sets props as attributes, and the lit
// `showLabels` boolean (default true) can't be turned off via an attribute — so set the
// property directly via a ref; lit preserves it across element upgrade.
function hideThemePickerLabels(el) {
  if (el) {
    el.showLabels = false;
  }
}

export class ContentSection extends React.PureComponent {
  constructor(props) {
    super(props);
    this.onPreferenceSelect = this.onPreferenceSelect.bind(this);

    // Refs are necessary for dynamically measuring drawer heights for slide animations
    this.topSitesDrawerRef = React.createRef();
    this.pocketDrawerRef = React.createRef();
    this.widgetsMgmtDrawerRef = React.createRef();
  }

  inputUserEvent(eventSource, eventValue) {
    this.props.dispatch(
      ac.UserEvent({
        event: "PREF_CHANGED",
        source: eventSource,
        value: { status: eventValue, menu_source: "CUSTOMIZE_MENU" },
      })
    );

    // Dispatch unified widget telemetry for widget toggles.
    // Map the event source from the customize panel to the widget name
    // for the unified telemetry event.
    let widgetName;
    switch (eventSource) {
      case "WEATHER":
        widgetName = "weather";
        break;
      case "WIDGET_LISTS":
        widgetName = "lists";
        break;
      case "WIDGET_TIMER":
        widgetName = "focus_timer";
        break;
      case "WIDGET_CLOCKS":
        widgetName = "clocks";
        break;
      case "WIDGET_PRIVACY":
        widgetName = "privacy";
        break;
      case "WIDGET_CROSSWORD":
        widgetName = "crossword";
        break;
      case "WIDGET_RECENT_SEARCHES":
        widgetName = "recent_searches";
        break;
      case "WIDGET_PICTURE_OF_THE_DAY":
        widgetName = "picture_of_the_day";
        break;
    }

    if (widgetName) {
      const { widgetsMaximized, widgetsMayBeMaximized } =
        this.props.enabledWidgets;

      let widgetSize;
      if (widgetName === "weather") {
        widgetSize = this.props.weatherSize;
      } else {
        widgetSize =
          widgetsMayBeMaximized && !widgetsMaximized ? "medium" : "large";
      }

      const data = {
        widget_name: widgetName,
        widget_source: "customize_panel",
        enabled: eventValue,
        widget_size: widgetSize,
      };

      this.props.dispatch(
        ac.OnlyToMain({
          type: at.WIDGETS_ENABLED,
          data,
        })
      );
    }
  }

  onPreferenceSelect(e) {
    // eventSource: WALLPAPERS | WEATHER | TOP_SITES | TOP_STORIES | WIDGET_LISTS | WIDGET_TIMER
    const { preference, eventSource } = e.target.dataset;
    let value;
    if (e.target.nodeName === "MOZ-SELECT") {
      value = parseInt(e.target.value, 10);
    } else if (
      e.target.nodeName === "INPUT" ||
      e.target.nodeName === "MOZ-CHECKBOX"
    ) {
      value = e.target.checked;
      if (eventSource) {
        this.inputUserEvent(eventSource, value);
      }
    } else if (e.target.nodeName === "MOZ-TOGGLE") {
      value = e.target.pressed;
      if (eventSource) {
        this.inputUserEvent(eventSource, value);
      }
    }
    this.props.setPref(preference, value);
  }

  componentDidMount() {
    this.setDrawerMargins();
  }

  componentDidUpdate() {
    this.setDrawerMargins();
  }

  setDrawerMargins() {
    this.setDrawerMargin(
      `TOP_SITES`,
      this.props.enabledSections.topSitesEnabled
    );
    this.setDrawerMargin(
      `TOP_STORIES`,
      this.props.enabledSections.pocketEnabled
    );
    this.setDrawerMargin(`WIDGETS`, this.props.widgetsEnabled);
  }

  setDrawerMargin(drawerID, isOpen) {
    let drawerRef;

    switch (drawerID) {
      case `TOP_SITES`:
        drawerRef = this.topSitesDrawerRef.current;
        break;
      case `TOP_STORIES`:
        drawerRef = this.pocketDrawerRef.current;
        break;
      case `WIDGETS`:
        drawerRef = this.widgetsMgmtDrawerRef.current;
        break;
      default:
        return;
    }

    if (drawerRef) {
      // Use measured height if valid, otherwise use a large fallback
      // since overflow:hidden on the parent safely hides the drawer
      let drawerHeight = drawerRef.offsetHeight || 100;

      if (isOpen) {
        drawerRef.style.marginTop = "";
      } else {
        drawerRef.style.marginTop = `-${drawerHeight + 3}px`;
      }
    }
  }

  render() {
    const {
      enabledSections,
      pocketRegion,
      mayHaveInferredPersonalization,
      mayHaveWeather,
      mayHaveWebNotifications,
      mayHaveWidgets,
      openPreferences,
      wallpapersUserEnabled,
      activeWallpaper,
      setPref,
      mayHaveTopicSections,
      panelShowing,
      toggleSectionsMgmtPanel,
      showSectionsMgmtPanel,
      browserNovaEnabled,
      toggleThemesPanel,
      showThemesPanel,
      showWallpapersPanel,
      wallpapersPanelCategory,
      openWallpapersPanel,
      closeWallpapersPanel,
      wallpapersEnabled,
      toggleWidgetsManagementPanel,
      showWidgetsManagementPanel,
      widgetsEnabled,
      onClose,
      lockedPrefs = [],
    } = this.props;
    const {
      topSitesEnabled,
      pocketEnabled,
      weatherEnabled,
      showInferredPersonalizationEnabled,
      topSitesRowsCount,
      webNotificationsEnabled,
    } = enabledSections;

    const pocketToggleL10nId = mayHaveInferredPersonalization
      ? "newtab-custom-stories-personalized-toggle"
      : "newtab-recommended-stories-toggle";

    return (
      <>
        <div className="home-section">
          {browserNovaEnabled && (
            <div className="appearance-section section">
              <h2 data-l10n-id="newtab-custom-appearance-section-title"></h2>
              <theme-picker
                ref={hideThemePickerLabels}
                layout="compact"
                installsource="about:newtab"
              ></theme-picker>
              <ThemesManagementPanel
                togglePanel={toggleThemesPanel}
                showPanel={showThemesPanel}
              />
            </div>
          )}
          {wallpapersEnabled && (
            <>
              <div className="wallpapers-section">
                <moz-toggle
                  id="wallpapers-toggle"
                  pressed={(wallpapersUserEnabled && !!activeWallpaper) || null}
                  ontoggle={this.onPreferenceSelect}
                  data-preference="newtabWallpapers.user.enabled"
                  data-event-source="WALLPAPERS"
                  data-l10n-id="newtab-wallpaper-toggle-title"
                />
                <WallpaperCategories
                  setPref={setPref}
                  activeWallpaper={activeWallpaper}
                  panelShowing={panelShowing}
                  showPanel={showWallpapersPanel}
                  activeCategory={wallpapersPanelCategory}
                  openPanel={openWallpapersPanel}
                  closePanel={closeWallpapersPanel}
                />
              </div>
            </>
          )}
          <div className="settings-toggles">
            {/* Note: If widgets are enabled, the weather toggle will be moved under Widgets subsection */}
            {!mayHaveWidgets && mayHaveWeather && (
              <div id="weather-section" className="section">
                <moz-toggle
                  id="weather-toggle"
                  pressed={weatherEnabled || null}
                  ontoggle={this.onPreferenceSelect}
                  data-preference="widgets.weather.enabled"
                  data-event-source="WEATHER"
                  data-l10n-id="newtab-custom-weather-toggle"
                />
              </div>
            )}

            <span className="divider" role="separator"></span>

            <div id="shortcuts-section" className="section">
              <moz-toggle
                id="shortcuts-toggle"
                pressed={topSitesEnabled || null}
                ontoggle={this.onPreferenceSelect}
                data-preference="feeds.topsites"
                data-event-source="TOP_SITES"
                data-l10n-id="newtab-custom-shortcuts-nova"
              >
                <div slot="nested">
                  <div className="more-info-top-wrapper">
                    <div
                      className="more-information"
                      ref={this.topSitesDrawerRef}
                    >
                      <moz-select
                        id="row-selector"
                        className="selector"
                        name="row-count"
                        data-preference="topSitesRows"
                        value={topSitesRowsCount}
                        aria-labelledby="custom-shortcuts-title"
                        onChange={this.onPreferenceSelect}
                        data-l10n-id="newtab-custom-row-description"
                        inputLayout="inline-end"
                      >
                        {[1, 2, 3, 4].map(num => (
                          <moz-option
                            key={num}
                            value={String(num)}
                            label={String(num)}
                          />
                        ))}
                      </moz-select>
                    </div>
                    {mayHaveWebNotifications && (
                      <div className="more-information">
                        <moz-toggle
                          id="web-notifications-toggle"
                          pressed={webNotificationsEnabled || null}
                          ontoggle={this.onPreferenceSelect}
                          data-preference="showWebNotifications"
                          data-l10n-id="newtab-custom-web-notifications-toggle"
                        ></moz-toggle>
                      </div>
                    )}
                  </div>
                </div>
              </moz-toggle>
            </div>

            {mayHaveWidgets && (
              <span className="divider" role="separator"></span>
            )}
            {mayHaveWidgets && (
              <div id="widgets-section" className="section">
                <moz-toggle
                  id="widgets-system-toggle"
                  pressed={widgetsEnabled || null}
                  ontoggle={this.onPreferenceSelect}
                  data-preference="widgets.enabled"
                  data-event-source="WIDGETS_SYSTEM"
                  data-l10n-id="newtab-custom-widget-section-toggle"
                >
                  <div slot="nested">
                    <div className="more-info-widgets-wrapper">
                      <div
                        className="more-information"
                        ref={this.widgetsMgmtDrawerRef}
                      >
                        <WidgetsManagementPanel
                          setPref={setPref}
                          togglePanel={toggleWidgetsManagementPanel}
                          showPanel={showWidgetsManagementPanel}
                          onClose={onClose}
                        />
                      </div>
                    </div>
                  </div>
                </moz-toggle>
              </div>
            )}

            {/* The pocketRegion check makes sure there is only one divider present if it's false */}
            {pocketRegion && <span className="divider" role="separator"></span>}

            {pocketRegion && (
              <div id="pocket-section" className="section">
                <moz-toggle
                  id="pocket-toggle"
                  pressed={pocketEnabled || null}
                  ontoggle={this.onPreferenceSelect}
                  data-preference="feeds.section.topstories"
                  data-event-source="TOP_STORIES"
                  data-l10n-id={pocketToggleL10nId}
                >
                  <div slot="nested">
                    {(mayHaveInferredPersonalization ||
                      mayHaveTopicSections) && (
                      <div className="more-info-pocket-wrapper">
                        <div
                          className="more-information"
                          ref={this.pocketDrawerRef}
                        >
                          {mayHaveInferredPersonalization && (
                            <moz-checkbox
                              id="inferred-personalization"
                              className="customize-menu-checkbox"
                              disabled={
                                !pocketEnabled ||
                                lockedPrefs.includes(
                                  PREF_INFERRED_PERSONALIZATION
                                )
                              }
                              // Renders its own `disabled`, so it opts out of
                              // CustomizeMenu's lock sweep and applies the lock
                              // itself.
                              data-lock-managed=""
                              checked={showInferredPersonalizationEnabled}
                              onChange={this.onPreferenceSelect}
                              data-preference={PREF_INFERRED_PERSONALIZATION}
                              data-event-source="INFERRED_PERSONALIZATION"
                              data-l10n-id="newtab-custom-stories-personalized-checkbox"
                            />
                          )}
                          {mayHaveTopicSections && (
                            <SectionsMgmtPanel
                              pocketEnabled={pocketEnabled}
                              togglePanel={toggleSectionsMgmtPanel}
                              showPanel={showSectionsMgmtPanel}
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </moz-toggle>
              </div>
            )}
          </div>
        </div>

        <div className="manage-settings-footer">
          <button
            id="settings-link"
            className="external-link"
            onClick={openPreferences}
            data-l10n-id="newtab-custom-settings"
          />
        </div>
      </>
    );
  }
}
