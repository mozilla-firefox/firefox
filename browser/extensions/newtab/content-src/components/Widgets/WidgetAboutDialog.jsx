/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { useEffect, useId, useRef } from "react";

export function WidgetAboutDialog({
  description,
  installDate,
  updateDate,
  onClose,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    dialogRef.current.showModal();
  }, []);

  return (
    <dialog
      className="widget-about-dialog"
      ref={dialogRef}
      // eslint-disable-next-line react/no-unknown-property
      closedby="any"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <header className="widget-about-dialog-header">
        <img
          className="widget-about-dialog-icon"
          src="chrome://newtab/content/data/content/assets/sparkles-16.svg"
          alt=""
        />
        {/* eslint-disable-next-line jsx-a11y-x/heading-has-content */}
        <h2
          className="widget-about-dialog-title"
          id={titleId}
          data-l10n-id="newtab-widget-about-title"
        />
      </header>
      <div className="widget-about-dialog-body" role="document">
        <dl className="widget-about-dialog-details">
          {description && (
            <div className="widget-about-dialog-row">
              <dt
                className="widget-about-dialog-label"
                data-l10n-id="newtab-widget-about-description-label"
              />
              <dd className="widget-about-dialog-value">
                <q>{description}</q>
              </dd>
            </div>
          )}
          {Number.isFinite(installDate) && (
            <div className="widget-about-dialog-row">
              <dt
                className="widget-about-dialog-label"
                data-l10n-id="newtab-widget-about-created-label"
              />
              <dd
                className="widget-about-dialog-value"
                data-l10n-id="newtab-widget-about-created-date"
                data-l10n-args={JSON.stringify({ date: installDate })}
              />
            </div>
          )}
          {Number.isFinite(updateDate) && (
            <div className="widget-about-dialog-row">
              <dt
                className="widget-about-dialog-label"
                data-l10n-id="newtab-widget-about-updated-label"
              />
              <dd
                className="widget-about-dialog-value"
                data-l10n-id="newtab-widget-about-updated-date"
                data-l10n-args={JSON.stringify({ date: updateDate })}
              />
            </div>
          )}
        </dl>
        <hr className="widget-about-dialog-divider" />
        <p
          className="widget-about-dialog-note"
          data-l10n-id="newtab-widget-about-ai-note"
        />
      </div>
      <footer className="widget-about-dialog-buttons">
        <moz-button
          type="primary"
          size="large"
          data-l10n-id="newtab-widget-about-close-button"
          onClick={() => dialogRef.current.close()}
        />
      </footer>
    </dialog>
  );
}
