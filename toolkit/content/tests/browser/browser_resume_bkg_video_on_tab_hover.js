const PAGE =
  "https://example.com/browser/toolkit/content/tests/browser/file_silentAudioTrack.html";

/**
 * Resolves when the video of the tab enters (suspend == true) or exits video
 * decoding suspension. The listener is registered in the content process
 * before any message sent to the tab after this call is handled there, so the
 * event can't fire before we listen for it. Media events don't bubble, hence
 * the capturing listener.
 */
async function promise_video_decoding_state(browser, suspend) {
  let event = suspend ? "mozentervideosuspend" : "mozexitvideosuspend";
  await BrowserTestUtils.waitForContentEvent(browser, event, true);
  ok(true, `Video decoding is ${suspend ? "suspended" : "resumed"}.`);
}

async function check_should_send_unselected_tab_hover_msg(browser) {
  info("did not update the value now, wait until it changes.");
  if (browser.shouldHandleUnselectedTabHover) {
    ok(
      true,
      "Should send unselected tab hover msg, someone is listening for it."
    );
    return true;
  }
  return TestUtils.waitForCondition(
    () => browser.shouldHandleUnselectedTabHover,
    "Should send unselected tab hover msg, someone is listening for it."
  );
}

async function check_should_not_send_unselected_tab_hover_msg(browser) {
  info("did not update the value now, wait until it changes.");
  return TestUtils.waitForCondition(
    () => !browser.shouldHandleUnselectedTabHover,
    "Should not send unselected tab hover msg, no one is listening for it."
  );
}

/**
 * Because of bug1029451, we can't receive "mouseover" event correctly when
 * we disable non-test mouse event. Therefore, we can't synthesize mouse event
 * to simulate cursor hovering, so we temporarily use a hacky way to resume and
 * suspend video decoding.
 */
function cursor_hover_over_tab_and_resume_video_decoding(browser) {
  // TODO : simulate cursor hovering over the tab after fixing bug1029451.
  browser.unselectedTabHover(true /* hover */);
}

function cursor_leave_tab_and_suspend_video_decoding(browser) {
  // TODO : simulate cursor leaveing the tab after fixing bug1029451.
  browser.unselectedTabHover(false /* leave */);
}

add_task(async function setup_test_preference() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["media.block-autoplay-until-in-foreground", false],
      ["media.suspend-background-video.enabled", true],
      ["media.suspend-background-video.delay-ms", 0],
      ["media.resume-background-video-on-tabhover", true],
    ],
  });
});

/**
 * TODO : add the following user-level tests after fixing bug1029451.
 * test1 - only affect the unselected tab
 * test2 - only affect the tab with suspended video
 */
add_task(async function resume_and_suspend_background_video_decoding() {
  info("- open new background tab -");
  let tab = BrowserTestUtils.addTab(window.gBrowser, "about:blank");
  let browser = tab.linkedBrowser;
  await BrowserTestUtils.browserLoaded(browser, { wantLoad: "about:blank" });

  info("- before loading media, we shoudn't send the tab hover msg for tab -");
  await check_should_not_send_unselected_tab_hover_msg(browser);
  BrowserTestUtils.startLoadingURIString(browser, PAGE);
  await BrowserTestUtils.browserLoaded(browser);

  info("- should suspend background video decoding -");
  await SpecialPowers.spawn(browser, [], async () => {
    // It is too late to register event handlers when playback is half
    // way done. Let's start playback from the beginning so we won't
    // miss any events.
    let video = content.document.getElementById("autoplay");
    video.load();
    video.play();
    await ContentTaskUtils.waitForEvent(video, "mozentervideosuspend");
  });
  ok(true, "Video decoding is suspended.");
  await check_should_send_unselected_tab_hover_msg(browser);

  info("- when cursor is hovering over the tab, resuming the video decoding -");
  let promise = promise_video_decoding_state(browser, false);
  await cursor_hover_over_tab_and_resume_video_decoding(browser);
  await promise;
  await check_should_send_unselected_tab_hover_msg(browser);

  info("- when cursor leaves the tab, suspending the video decoding -");
  promise = promise_video_decoding_state(browser, true);
  await cursor_leave_tab_and_suspend_video_decoding(browser);
  await promise;
  await check_should_send_unselected_tab_hover_msg(browser);

  info("- select video's owner tab as foreground tab, should resume video -");
  promise = promise_video_decoding_state(browser, false);
  await BrowserTestUtils.switchTab(window.gBrowser, tab);
  await promise;
  await check_should_send_unselected_tab_hover_msg(browser);

  info("- video's owner tab goes to background again, should suspend video -");
  promise = promise_video_decoding_state(browser, true);
  let blankTab = await BrowserTestUtils.openNewForegroundTab(
    window.gBrowser,
    "about:blank"
  );
  await promise;
  await check_should_send_unselected_tab_hover_msg(browser);

  info("- remove tabs -");
  BrowserTestUtils.removeTab(tab);
  BrowserTestUtils.removeTab(blankTab);
});
