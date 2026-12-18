import { fireEvent, render } from "@testing-library/react";
import { ReportContentToast } from "content-src/components/Notifications/Toasts/ReportContentToast";

describe("<ReportContentToast>", () => {
  it("should render", () => {
    const { container } = render(
      <ReportContentToast
        onDismissClick={jest.fn()}
        onAnimationEnd={jest.fn()}
      />
    );
    expect(
      container.querySelector(".notification-feed-item")
    ).toBeInTheDocument();
  });

  it("should call onDismissClick when the message bar is dismissed", () => {
    const onDismissClick = jest.fn();
    const { container } = render(
      <ReportContentToast
        onDismissClick={onDismissClick}
        onAnimationEnd={jest.fn()}
      />
    );
    fireEvent(
      container.querySelector("moz-message-bar"),
      new CustomEvent("message-bar:user-dismissed", { bubbles: true })
    );
    expect(onDismissClick).toHaveBeenCalledTimes(1);
  });
});
