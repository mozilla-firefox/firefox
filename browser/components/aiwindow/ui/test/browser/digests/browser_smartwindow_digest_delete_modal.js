/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { DigestStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/memories/digests/DigestStore.sys.mjs"
);

const MODAL_PAGE =
  "chrome://mochitests/content/browser/browser/components/aiwindow/ui/test/browser/digests/test_smartwindow_digest_delete_modal_page.html";

const PAGE_SLUG = "digest-delete-modal-page";

/**
 * Stores an enabled digest with a generated page.
 *
 * @returns {Promise<object>} The stored digest.
 */
async function enabledDigestWithPage() {
  const page = await AITabStore.create({
    convId: "conv-digest-delete-modal",
    slug: PAGE_SLUG,
    title: "Updates on nutrition",
  });
  const lastRunTime = Date.now();
  return DigestStore.addDigest({
    memory_id: "memory-health",
    title: "Updates on nutrition",
    description: "Nutrition research",
    schedule: { type: "daily", hour: 9, minute: 0 },
    status: DIGEST_STATUS.ENABLED,
    ai_tab_slug: [{ slug: page.slug, ran_at: lastRunTime }],
    last_run_time: lastRunTime,
    next_run_time: lastRunTime + 60_000,
  });
}

describe("smartwindow-digest-delete-modal", () => {
  let win, deleteModal, digest;

  const tabs = useTabs();

  const modal = () =>
    deleteModal.shadowRoot.querySelector("smartwindow-confirmation-modal");
  const dialog = () => modal().shadowRoot.querySelector("dialog");
  const inCard = selector =>
    modal()
      .querySelector("smartwindow-confirmation-card")
      .shadowRoot.querySelector(selector);

  async function click(target) {
    await target.updateComplete;
    target.scrollIntoView({ block: "center" });
    await TestUtils.waitForCondition(
      () => target.getBoundingClientRect().width,
      "The target has rendered"
    );
    await new Promise(resolve => win.requestAnimationFrame(resolve));
    EventUtils.synthesizeMouseAtCenter(target, {}, win);
  }

  function waitForClosed(message) {
    return BrowserTestUtils.waitForMutationCondition(
      dialog(),
      { attributeFilter: ["open"] },
      () => !dialog().open,
      message
    );
  }

  async function expectDigestKept() {
    const stored = await DigestManager.getDigestById(digest.id);
    is(stored.status, DIGEST_STATUS.ENABLED, "The digest stays on");
    ok(await AITabStore.getBySlug(PAGE_SLUG), "The digest's page is kept");
  }

  beforeEach(async () => {
    digest = await enabledDigestWithPage();
    const tab = await tabs.open(MODAL_PAGE);
    win = tab.linkedBrowser.contentWindow;
    await win.customElements.whenDefined("smartwindow-digest-delete-modal");
    deleteModal = win.document.createElement("smartwindow-digest-delete-modal");
    win.document.body.appendChild(deleteModal);
    await deleteModal.open({ digest });
  });

  afterEach(async () => {
    await AITabStore.deleteBySlug(PAGE_SLUG);
    await deleteAllDigests();
  });

  describe("cancelling", () => {
    it("keeps the digest when Cancel is clicked", async () => {
      const closed = waitForClosed("Cancel closes the modal");
      await click(inCard(".cancel-button"));
      await closed;
      await expectDigestKept();
    });

    it("keeps the digest when Escape is pressed", async () => {
      const closed = waitForClosed("Escape closes the modal");
      EventUtils.synthesizeKey("KEY_Escape", {}, win);
      await closed;
      await expectDigestKept();
    });
  });

  describe("deleting", () => {
    it("turns off the digest and deletes its page", async () => {
      const deleted = BrowserTestUtils.waitForEvent(
        win.document,
        "digest-delete:success"
      );
      const closed = waitForClosed("Confirming closes the modal");
      await click(inCard(".confirm-button"));
      const [{ detail }] = await Promise.all([deleted, closed]);

      is(detail.digest.id, digest.id, "The event reports the digest");
      const stored = await DigestManager.getDigestById(digest.id);
      is(stored.status, DIGEST_STATUS.DISABLED, "The digest is turned off");
      is(stored.next_run_time, null, "No more updates are scheduled");
      is(
        await AITabStore.getBySlug(PAGE_SLUG),
        null,
        "The digest's page is deleted"
      );
    });

    it("fires digest-delete:error when the digest no longer exists", async () => {
      await DigestManager.deleteDigest(digest.id);

      const failed = BrowserTestUtils.waitForEvent(
        win.document,
        "digest-delete:error"
      );
      const closed = waitForClosed("Confirming closes the modal");
      await click(inCard(".confirm-button"));
      const [{ detail }] = await Promise.all([failed, closed]);

      ok(detail.error, "The event carries the error");
    });

    it("shows an error toast when deleting fails", async () => {
      await DigestManager.deleteDigest(digest.id);

      const failed = BrowserTestUtils.waitForEvent(
        win.document,
        "digest-delete:error"
      );
      await click(inCard(".confirm-button"));
      await failed;

      const toast = win.document.querySelector("smartwindow-digest-toast");
      is(toast?.type, "error", "An error toast is shown");
      is(toast.mode, "delete", "The toast is for deleting");
    });
  });
});
