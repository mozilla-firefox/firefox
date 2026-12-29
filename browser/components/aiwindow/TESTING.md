# Smart Window browser testing instructions

Before writing or changing a Smart Window browser test, read the examples
below and the shared helpers in `ui/test/browser/head-common.js`. Use the
examples to infer test names, scope, and the order of setup, action,
assertions, and cleanup, and follow the rules here where an example differs.
Each description highlights one useful pattern; consider others that fit.

## Mochia examples

- [`browser_aiwindow_smartbar_chat_active_navigate.js`](ui/test/browser/smartbar/browser_aiwindow_smartbar_chat_active_navigate.js) for a shared window with a mock engine, input through the Smartbar and waiting for a chat turn to finish.
- [`browser_smartformfill_form_review_editing.js`](ui/test/browser/smartformfill/form_review/browser_smartformfill_form_review_editing.js) for short tests on a directory's `use*` helper.
- [`browser_smartwindow_get_page_content_timeout.js`](ui/test/browser/get_page_content/browser_smartwindow_get_page_content_timeout.js) for separate error scenarios and assertions that the turn still completes.
- [`browser_smartwindow_manage_tabs_fullpage_chat.js`](ui/test/browser/organize_tabs/browser_smartwindow_manage_tabs_fullpage_chat.js) for capturing and checking the model request in `leaves the chat tab out of a group made without a card`.
- [`browser_smartwindow_retry_context.js`](ui/test/browser/chat/browser_smartwindow_retry_context.js) for checking what a chat turn sent.
- [`browser_chat_http.js`](ui/test/browser/http/browser_chat_http.js) for the real engine against `MockOpenAIServer`.

## Rules to follow

- Use the Mochia interface for new or refactored tests.
- Files containing `add_task` tests will continue to be maintained and should
not be refactored to Mochia unless explicitly asked to refactor to Mochia.
- Prove behaviour, preferably with browser tests. Use xpcshell for pure
  functions with many inputs, such as reading what a page declares. Reviewers
  push back on other new xpcshell tests, and on tautological tests,
  assertions, and hand-made fakes.
- Mock model calls with the window helpers' `engine` option or
  `useMockEngine()`, not by stubbing `Chat.fetchWithHistory` or
  `openAIEngine.build`. Tests of the real engine or HTTP layer go in `http/`
  with `MockOpenAIServer`.
- Don't add `*ForTesting` exports or test-only hooks to production modules,
  even where older code has them. The lifecycle events and promise getters
  below, which features can use too, are fine.
- Don't sleep, including through `content.setTimeout` or `win.setTimeout`.
  Wait for the state the test asserts, not one production code may pass
  through or skip.
- Wait on DOM changes on the node that changes (a shadow root, not its host),
  with a condition covering everything the test reads next. The Smart Window
  page runs in the parent process: wait on it from the test with
  `waitForChange` or `waitForAttribute`, through `page.aiWindow`, not inside a
  `SpecialPowers.spawn`. Inside a spawn into a content process, such as the
  chat, use `ContentTaskUtils.waitForMutationCondition`. For an unreflected
  property or nested shadow roots, prefer a lifecycle event or the component's
  update promise. Use `waitForCondition` only if no signal covers the change.
- Assert on Fluent IDs, not English text. Cover edge cases such as empty,
  very long and malformed input.

### Waiting for Smart Window work

Register the wait before the action. Match the tab and conversation, and the
load, turn or message ID when more than one operation can finish. Capture
these values before switching tabs. If the action creates a tab, compare the
event's tab with the one the action opened.

- Use `waitForSidebarOpen` for the slide and `waitForSidebarReady` before
  interacting with the Smartbar. Use `promiseSidebarTabStateApplied` for a
  restored draft and `promiseSidebarConversationRestored` for the transcript.
- Use `promiseStartersSettled` or `promiseSidebarStarters` to identify the
  load. Check its outcome. A published set can be empty or have the same
  size as the previous set. A `canceled` load can leave another load pending.
  When only the starters shown matter, not which load they came from, use
  `waitForSidebarStarters`.
- Use `promiseChatTurnFinished` for a turn and assert its outcome.
  `waitForSmartbarIdle` can return before a submitted turn starts. For a
  visible reply, wait for `promiseAssistantMessageRendered` before checking
  the chat. For stored state, use `waitForSavedChat`, which checks the saved
  contents.
- For other changes, wait for an event in `AIWINDOW_EVENT`. Add new
  `ai-window:*` event names there, with a production listener.

To prove something didn't happen, let the turn finish and check its outcome.

### Test design

Use an end to end testing approach for browser tests. Drive UI through helpers
like BrowserTestUtils.sys.mjs, TestUtils.sys.mjs, ContentTaskUtils.sys.mjs,
and any other existing click and shared helpers to automate user interactions
that exercise production code to assert a behavioral outcome.

- Separate setup, the action named by the test, and assertions with blank lines.
  Keep before-and-after checks next to the action.
- Write a separate test for each distinct input and expected outcome. Avoid
  looping over test cases.
- Define helpers after the `describe` block. Use concise JSDoc for each new
  helper's purpose and parameters.
- Trigger errors through production code when possible. If you must inject a
  failure, limit it to the failing operation and let the real error handling
  run. Remove the injection as soon as it’s no longer needed, even if the test
  fails.

### Setup and cleanup

- A `use*` helper (`useSharedAIWindow`, `usePrefs`, a directory's `use*Test`)
  registers its own hooks and undoes its setup: after each test, or when the
  file ends for file-wide setup such as `useFilePrefs`. Other helpers say in
  their JSDoc when they undo what they open, as `page.openTab` does.
- Mochia runs `beforeEach` hooks in declaration order and `afterEach` hooks in
  reverse, inner `describe` first, even when a `beforeEach` threw. Undo what a
  `beforeEach` sets up for every test in an `afterEach`, or let a `use*` helper
  do it (stubs through `useSandbox()`). Undo what one test creates in its body
  with `onTestFinished(fn)` right after creating it; it runs after the
  `afterEach` hooks. In `add_setup`, use `registerCleanupFunction`.
- Failed `Assert.*` calls let browser mochitests continue, so throw a clear
  error or guard dependent steps when a required precondition fails.
- Pop the prefs a test pushed: `flushPrefEnv` also drops `head-common.js`'s
  file-wide prefs. Prefs a shared window reads when it opens go in
  `useFilePrefs`, above its `describe`.
- Share one window per file with `useSharedAIWindow()` when tests can restore
  its state even on failure; a fresh tab shares window state. Use
  `useAIWindowPerTest()` to test window behavior or when state can't be
  restored; its `prefs` option keeps prefs the window reads until it closes.

### Suite organization

- Put new browser tests in the feature subdirectory of `ui/test/browser` whose
  manifest's first line covers them, with its own manifest and `head.js`.
  Reuse a matching directory or confirm a new name with the user, and include
  the feature name in the file name.
- Keep file names when moving tests: Treeherder matches intermittent bugs by
  file name.
- Keep setup cheap and each file well within the default timeout. Test-verify
  reruns changed files in chaos mode and in a new browser each time, about 8x
  the cost of a local opt run, so split slow files into focused suites.
