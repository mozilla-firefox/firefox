import { fireEvent, render } from "@testing-library/react";
import { SectionToast } from "content-src/components/Notifications/Toasts/SectionToast";

describe("<SectionToast>", () => {
  it("should call onDismissClick when the message bar is dismissed", () => {
    const onDismissClick = jest.fn();
    const { container } = render(
      <SectionToast
        onDismissClick={onDismissClick}
        onAnimationEnd={jest.fn()}
        toastData={{ l10nId: "newtab-section-toast-unfollow", topic: "Food" }}
      />
    );
    fireEvent(
      container.querySelector("moz-message-bar"),
      new CustomEvent("message-bar:user-dismissed", { bubbles: true })
    );
    expect(onDismissClick).toHaveBeenCalledTimes(1);
  });
});
