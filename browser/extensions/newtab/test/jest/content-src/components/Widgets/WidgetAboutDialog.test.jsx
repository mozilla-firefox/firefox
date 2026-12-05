/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { fireEvent, render } from "@testing-library/react";
import { WidgetAboutDialog } from "content-src/components/Widgets/WidgetAboutDialog";

describe("<WidgetAboutDialog>", () => {
  let originalShowModal;
  let originalClose;
  const props = {
    description: "A To-Do List",
    installDate: Date.UTC(2026, 9, 30),
    updateDate: Date.UTC(2026, 10, 1),
  };

  beforeEach(() => {
    originalShowModal = HTMLDialogElement.prototype.showModal;
    originalClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.showModal = jest.fn();
    HTMLDialogElement.prototype.close = jest.fn();
  });

  afterEach(() => {
    HTMLDialogElement.prototype.showModal = originalShowModal;
    HTMLDialogElement.prototype.close = originalClose;
  });

  it("opens as a modal", () => {
    const { container } = render(
      <WidgetAboutDialog {...props} onClose={jest.fn()} />
    );
    const dialog = container.querySelector("dialog");
    const title = container.querySelector(
      '[data-l10n-id="newtab-widget-about-title"]'
    );

    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveAttribute("closedby", "any");
    expect(title.id).toBeTruthy();
    expect(dialog).toHaveAttribute("aria-labelledby", title.id);
  });

  it("shows the description as text and passes dates as Fluent args", () => {
    const { container } = render(
      <WidgetAboutDialog {...props} onClose={jest.fn()} />
    );

    expect(container.querySelector("q")).toHaveTextContent(props.description);
    expect(
      container.querySelector(
        '[data-l10n-id="newtab-widget-about-created-date"]'
      )
    ).toHaveAttribute(
      "data-l10n-args",
      JSON.stringify({ date: props.installDate })
    );
    expect(
      container.querySelector(
        '[data-l10n-id="newtab-widget-about-updated-date"]'
      )
    ).toHaveAttribute(
      "data-l10n-args",
      JSON.stringify({ date: props.updateDate })
    );
  });

  it.each([
    [null, null],
    [undefined, undefined],
    ["", NaN],
  ])("hides rows with no value (%s, %s)", (description, date) => {
    const { container } = render(
      <WidgetAboutDialog
        description={description}
        installDate={date}
        updateDate={date}
        onClose={jest.fn()}
      />
    );

    expect(container.querySelector("q")).toBeNull();
    for (const id of [
      "description-label",
      "created-label",
      "created-date",
      "updated-label",
      "updated-date",
    ]) {
      expect(
        container.querySelector(`[data-l10n-id="newtab-widget-about-${id}"]`)
      ).toBeNull();
    }
  });

  it("shows markup in the description as literal text", () => {
    const description = 'Show <canvas> and <b>bold</b> &amp; "quotes"';
    const { container } = render(
      <WidgetAboutDialog description={description} onClose={jest.fn()} />
    );
    const quote = container.querySelector("q");

    expect(quote.textContent).toBe(description);
    expect(quote.children).toHaveLength(0);
  });

  it("shows a date of zero", () => {
    const { container } = render(
      <WidgetAboutDialog installDate={0} onClose={jest.fn()} />
    );

    expect(
      container.querySelector(
        '[data-l10n-id="newtab-widget-about-created-date"]'
      )
    ).toHaveAttribute("data-l10n-args", JSON.stringify({ date: 0 }));
  });

  it("Close button", () => {
    const onClose = jest.fn();
    const { container } = render(
      <WidgetAboutDialog {...props} onClose={onClose} />
    );
    const dialog = container.querySelector("dialog");

    fireEvent.click(
      container.querySelector(
        'moz-button[data-l10n-id="newtab-widget-about-close-button"]'
      )
    );
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent(dialog, new Event("close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
