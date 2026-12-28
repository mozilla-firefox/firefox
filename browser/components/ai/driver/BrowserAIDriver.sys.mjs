/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// @ts-check

/**
 * Firefox Desktop half of the AI driver's binding layer.
 *
 * This module supplies what the app-independent half cannot: how to reach the
 * actor for the tab the user is looking at. Commands needing modules that live
 * only in `browser/` are added to its table here too. It is what the external
 * Python client (`mozai`) imports, and what the browser mochitest exercises
 * in-process.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  geckoCommands,
  sessions,
  AI_DRIVER_API_VERSION,
} from "moz-src:///toolkit/components/ml/driver/AIDriver.sys.mjs";

/**
 * @import { DriverContext } from "moz-src:///toolkit/components/ml/driver/AIDriver.sys.mjs"
 */

const lazy = XPCOMUtils.declareLazy({
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  MODEL_FEATURES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  setTokenOverrideForAutomation:
    "moz-src:///browser/components/aiwindow/models/auth/FxaAuthProviderImpl.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  getFxAccountsSingleton: "resource://gre/modules/FxAccounts.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  presets: "resource://devtools/shared/performance-new/prefs-presets.sys.mjs",
});

/**
 * Resolve a JSWindowActor for the selected tab of the top-most browser window.
 *
 * @param {string} name
 * @returns {any}
 */
function getActor(name) {
  const window = lazy.BrowserWindowTracker.getTopWindow();
  if (!window) {
    throw new Error("No browser window is available for the AI driver.");
  }

  const actor =
    window.gBrowser.selectedBrowser.browsingContext.currentWindowGlobal.getActor(
      name
    );

  if (!actor) {
    throw new Error(`${name} actor is not available for the selected tab.`);
  }

  return actor;
}

/**
 * Session key tracking whether a submitted chat turn is still generating.
 */
const TURN_IN_FLIGHT = "turnInFlight";

/**
 * Session key holding the assistant message count from before the in-flight
 * turn, used to identify that turn's own reply.
 */
const ASSISTANT_COUNT_BEFORE_TURN = "assistantCountBeforeTurn";

/**
 * Bounds on waiting for a completed turn's reply to render.
 */
const RENDER_TIMEOUT_MS = 10000;
const RENDER_POLL_MS = 50;

/**
 * JSON blob of per-feature system prompt overrides, keyed by MODEL_FEATURES
 * value. Read by PromptLoader's loadPrompt() before any Remote Settings or
 * model-specific assembly runs.
 */
const CUSTOM_PROMPTS_PREF = "browser.smartwindow.customPrompts";

/**
 * Mirrors ContentTaskUtils.waitForMutationCondition, bounded by a timeout.
 *
 * @param {object} options
 * @param {Node} options.target
 * @param {MutationObserverInit} options.observeOptions
 * @param {() => boolean} options.checkFn
 * @param {string} [options.message]
 * @param {number} [options.timeoutMs]
 * @returns {Promise<void>}
 */
function waitForMutationCondition({
  target,
  observeOptions,
  checkFn,
  message,
  timeoutMs = 60000,
}) {
  if (checkFn()) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const timer = lazy.setTimeout(() => {
      observer.disconnect();
      reject(new Error(message ?? "Timed out waiting for condition."));
    }, timeoutMs);
    const observer = new target.documentGlobal.MutationObserver(() => {
      if (!checkFn()) {
        return;
      }
      lazy.clearTimeout(timer);
      observer.disconnect();
      resolve();
    });
    observer.observe(target, observeOptions);
  });
}

/**
 * Open the Smart Window sidebar if it is not already open, and return its
 * `<browser>` element.
 *
 * @returns {Promise<XULElement>}
 */
async function ensureSidebarOpen() {
  const window = lazy.BrowserWindowTracker.getTopWindow();
  if (!window) {
    throw new Error("No browser window is available for the AI driver.");
  }
  // The smartbar is only shown once the window is in Smart Window mode.
  if (!lazy.AIWindow.isAIWindowActive(window)) {
    lazy.AIWindow.toggleAIWindow(window, true, "automation");
  }
  if (!lazy.AIWindowUI.isSidebarOpen(window)) {
    await lazy.AIWindowUI.openSidebar(window);
  }
  const aiBrowser = window.document.getElementById(lazy.AIWindowUI.BROWSER_ID);
  if (!aiBrowser) {
    throw new Error("The AI Window sidebar browser did not appear.");
  }
  await lazy.AIWindowUI.focusSidebar(window, aiBrowser);
  return aiBrowser;
}

/**
 * Resolve the live `<ai-window>` element for the already-open sidebar, or
 * null if the sidebar is not open.
 *
 * @returns {Promise<any>}
 */
async function getAIWindowElementIfOpen() {
  const window = lazy.BrowserWindowTracker.getTopWindow();
  const aiBrowser =
    window && window.document.getElementById(lazy.AIWindowUI.BROWSER_ID);
  if (!aiBrowser || !lazy.AIWindowUI.isSidebarOpen(window)) {
    return null;
  }
  return lazy.AIWindowUI.waitForAiWindow(aiBrowser);
}

/**
 * Resolve the live `<ai-window>` element for the already-open sidebar.
 *
 * @returns {Promise<any>}
 */
async function getOpenAIWindowElement() {
  const aiWindowElement = await getAIWindowElementIfOpen();
  if (!aiWindowElement) {
    throw new Error("The AI Window sidebar is not open.");
  }
  return aiWindowElement;
}

/**
 * Read the sidebar's rendered chat messages through the AIChatContent actor.
 *
 * @returns {Promise<Array<{role: string, message: string, hasRendered: boolean, messageL10nId: string | null}>>}
 */
async function readRenderedMessages() {
  const aiWindowElement = await getOpenAIWindowElement();
  const aichatBrowser =
    aiWindowElement.shadowRoot?.querySelector("#aichat-browser");
  if (!aichatBrowser) {
    throw new Error("The aichat-content browser is not present yet.");
  }
  const actor =
    aichatBrowser.browsingContext?.currentWindowGlobal?.getActor(
      "AIChatContent"
    );
  if (!actor) {
    throw new Error("AIChatContent actor is not available for the sidebar.");
  }
  return actor.getMessages();
}

/**
 * Read the rendered messages, or [] while the sidebar's content is not
 * readable yet.
 *
 * @returns {Promise<Array<{role: string, message: string, hasRendered: boolean, messageL10nId: string | null}>>}
 */
async function tryReadRenderedMessages() {
  try {
    return await readRenderedMessages();
  } catch {
    return [];
  }
}

/**
 * Count the assistant messages currently rendered in the sidebar.
 *
 * @returns {Promise<number>}
 */
async function countRenderedAssistantMessages() {
  const messages = await tryReadRenderedMessages();
  return messages.filter(message => message.role === "assistant").length;
}

/**
 * Wait for the turn's own reply to finish rendering. Generation stopping is a
 * chrome-process signal; messages render in the sidebar's content process.
 *
 * @param {number} priorAssistantCount - assistant messages rendered before the turn
 * @param {number} timeoutMs
 * @returns {Promise<boolean>} whether this turn's reply rendered in time
 */
async function waitForRenderedAssistantMessage(priorAssistantCount, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const messages = await tryReadRenderedMessages();
    const assistantMessages = messages.filter(
      message => message.role === "assistant"
    );
    if (
      assistantMessages.length > priorAssistantCount &&
      assistantMessages.at(-1).hasRendered
    ) {
      return true;
    }
    if (Date.now() >= deadline) {
      return false;
    }
    await new Promise(resolve => lazy.setTimeout(resolve, RENDER_POLL_MS));
  }
}

/**
 * Avoids needlessly destroying and recreating the FxA session server-side
 * when login_fxa is called again with the same credentials.
 *
 * @type {?{ uid: string, sessionToken: string }}
 */
let lastLoggedIn = null;

/**
 * The toolkit commands plus the ones that need `browser/`.
 *
 * @type {Record<string, (ctx: DriverContext, ...args: any[]) => any>}
 */
export const commands = {
  ...geckoCommands,

  /**
   * Return all of the available commands.
   */
  describe() {
    return {
      apiVersion: AI_DRIVER_API_VERSION,
      commands: Object.keys(commands).sort(),
    };
  },

  /**
   * Start a new Smart Window conversation and make it the current one.
   *
   * TODO - This command is provisional, as it needs the other capabilities for real
   * turn support. It exists mostly as a flag in the ground to show where future
   * capabilities will go.
   *
   * See https://github.com/Firefox-AI/ml_driver/blob/9c8e14ab8f88831750406f6a679be4bfa704ecf3/src/ml_driver/firefox/scripts/chat.js
   *
   * @param {DriverContext} ctx
   * @returns {{ ok: boolean, conversationId: string }}
   */
  init_conversation(ctx) {
    const conversation = new lazy.ChatConversation(/** @type {any} */ ({}));
    ctx.sessions.set(CURRENT_CONVERSATION, conversation);
    return { ok: true, conversationId: conversation.id };
  },

  /**
   * Sign in to an existing Mozilla account using an already-obtained FxA session.
   *
   * @param {DriverContext} _ctx
   * @param {string} email
   * @param {string} uid
   * @param {string} sessionToken
   */
  async login_fxa(_ctx, email, uid, sessionToken) {
    if (!email || !uid || !sessionToken) {
      throw new Error(
        "login_fxa requires a non-empty email, uid, and sessionToken."
      );
    }
    const fxa = lazy.getFxAccountsSingleton();

    if (
      lastLoggedIn?.uid !== uid ||
      lastLoggedIn?.sessionToken !== sessionToken
    ) {
      await fxa._internal.setSignedInUser({
        email,
        uid,
        sessionToken,
        verified: true,
      });
      lastLoggedIn = { uid, sessionToken };
    }

    lazy.setTokenOverrideForAutomation(
      Services.prefs.getStringPref("browser.smartwindow.apiKey", "")
    );

    return { ok: true };
  },

  /**
   * Open the Smart Window sidebar on the current tab.
   *
   * @param {DriverContext} _ctx
   */
  async open_sidebar(_ctx) {
    await ensureSidebarOpen();
    return { ok: true };
  },

  /**
   * Submit a Smart Window chat turn.
   *
   * @param {DriverContext} ctx
   * @param {string} text
   */
  async submit_chat_turn(ctx, text) {
    if (typeof text !== "string" || !text) {
      throw new Error("Expected a non-empty question string.");
    }
    await ensureSidebarOpen();
    const aiWindowElement = await getOpenAIWindowElement();
    const smartbar = aiWindowElement.smartbar;
    if (!smartbar) {
      throw new Error("The smartbar is not present.");
    }
    await waitForMutationCondition({
      target: smartbar,
      observeOptions: { childList: true, subtree: true },
      checkFn: () => !!smartbar.inputField,
      message: "Timed out waiting for the smartbar editor to be ready.",
      timeoutMs: 10000,
    });

    const inputCta = smartbar.querySelector("input-cta");
    if (!inputCta) {
      throw new Error("The smartbar's input-cta is not present.");
    }

    const win = smartbar.documentGlobal;
    const dataTransfer = new win.DataTransfer();
    dataTransfer.setData("text/plain", text);
    smartbar.inputField.paste(dataTransfer);

    // Use a real keydown/keyup, not a synthetic dispatchEvent(), so it drives the
    // native input pipeline the same way a hardware Enter press would.
    const textInputProcessor = Cc[
      "@mozilla.org/text-input-processor;1"
    ].createInstance(Ci.nsITextInputProcessor);
    if (!textInputProcessor.beginInputTransaction(win, () => true)) {
      throw new Error(
        "Could not begin an input transaction for the smartbar's window."
      );
    }
    const enterEvent = new win.KeyboardEvent("", {
      key: "Enter",
      code: "Enter",
      keyCode: win.KeyboardEvent.DOM_VK_RETURN,
    });
    textInputProcessor.keydown(enterEvent);
    textInputProcessor.keyup(enterEvent);

    await waitForMutationCondition({
      target: inputCta,
      observeOptions: { attributes: true, attributeFilter: ["action"] },
      checkFn: () => inputCta.getAttribute("action") === "stop",
      timeoutMs: 5000,
      message: "Timed out waiting for generation to start.",
    });

    ctx.sessions.set(TURN_IN_FLIGHT, true);
    ctx.sessions.set(
      ASSISTANT_COUNT_BEFORE_TURN,
      await countRenderedAssistantMessages()
    );

    return { ok: true };
  },

  /**
   * Wait for the Smart Window turn to finish generating and render its reply,
   * so the get_*_messages readers are immediately usable. `assistantRendered`
   * is false when the turn stopped without producing a reply.
   *
   * @param {DriverContext} ctx
   * @param {{ timeoutMs?: number, renderTimeoutMs?: number }} [options]
   * @returns {Promise<{ ok: true, assistantRendered: boolean }>}
   */
  async wait_for_turn_complete(
    ctx,
    { timeoutMs = 60000, renderTimeoutMs = RENDER_TIMEOUT_MS } = {}
  ) {
    if (!ctx.sessions.get(TURN_IN_FLIGHT)) {
      throw new Error("No turn has been submitted.");
    }
    const aiWindowElement = await getOpenAIWindowElement();
    const inputCta = aiWindowElement.smartbar?.querySelector("input-cta");
    if (!inputCta) {
      throw new Error("The smartbar's input-cta is not present.");
    }
    await waitForMutationCondition({
      target: inputCta,
      observeOptions: { attributes: true, attributeFilter: ["action"] },
      checkFn: () => inputCta.getAttribute("action") !== "stop",
      timeoutMs,
      message: "Timed out waiting for generation to finish.",
    });
    const assistantRendered = await waitForRenderedAssistantMessage(
      ctx.sessions.get(ASSISTANT_COUNT_BEFORE_TURN) ?? 0,
      renderTimeoutMs
    );
    ctx.sessions.delete(TURN_IN_FLIGHT);
    ctx.sessions.delete(ASSISTANT_COUNT_BEFORE_TURN);
    return { ok: true, assistantRendered };
  },

  /**
   * Get the chat messages as a user sees them.
   *
   * @param {DriverContext} _ctx
   * @returns {Promise<Array<{role: string, message: string, hasRendered: boolean, messageL10nId: string | null}>>}
   */
  async get_rendered_messages(_ctx) {
    return readRenderedMessages();
  },

  /**
   * Return the token usage LiteLLM/MLPA reported for the most recently
   * completed chat turn, summed across every request the turn made (a
   * tool-call loop makes more than one), or null if no turn has completed
   * yet or the response omitted usage.
   *
   * @param {DriverContext} _ctx
   * @returns {Promise<{ usage: {prompt_tokens: number, completion_tokens: number, total_tokens: number, prompt_tokens_details: {cached_tokens: number}} | null }>}
   */
  async get_last_turn_usage(_ctx) {
    const aiWindowElement = await getOpenAIWindowElement();
    return { usage: aiWindowElement.conversation?.turnUsage ?? null };
  },

  /**
   * Return the tool definitions offered to the model for the most recently
   * completed (or in-flight) turn, or an empty list if no turn has made a
   * request yet.
   *
   * @param {DriverContext} _ctx
   * @returns {Promise<{ tools: object[] }>}
   */
  async get_last_turn_tools(_ctx) {
    const aiWindowElement = await getOpenAIWindowElement();
    return { tools: aiWindowElement.conversation?.lastTurnTools ?? [] };
  },

  /**
   * Return the most recent chat turn in OpenAI chat-completions format, or an
   * empty list if the sidebar is open but no turn has happened yet. Includes
   * any injected context messages (e.g. the current tab's URL) that
   * ChatConversation places just before the user's question. The sidebar
   * must already be open.
   *
   * @param {DriverContext} _ctx
   * @returns {Promise<{ messages: object[] }>}
   */
  async get_last_turn_messages(_ctx) {
    const aiWindowElement = await getOpenAIWindowElement();
    const conversation = aiWindowElement.conversation;
    if (!conversation) {
      throw new Error("No conversation is active for the sidebar.");
    }
    return {
      messages: conversation.getLastTurnMessagesInChatCompletionsFormat(),
    };
  },

  /**
   * Return the active conversation's system prompt, or null if it has none
   * yet.
   *
   * @param {DriverContext} _ctx
   * @returns {Promise<{ systemPrompt: string | null }>}
   */
  async get_system_prompt(_ctx) {
    const aiWindowElement = await getOpenAIWindowElement();
    const conversation = aiWindowElement.conversation;
    if (!conversation) {
      throw new Error("No conversation is active for the sidebar.");
    }
    const messages = conversation.getMessagesInChatCompletionsFormat();
    const systemMessage = messages.find(message => message.role === "system");
    return { systemPrompt: systemMessage ? systemMessage.content : null };
  },

  /**
   * Override the chat system prompt sent on every subsequent model request,
   * via the same `browser.smartwindow.customPrompts` pref PromptLoader
   * already honors, so it applies browser-wide, not just to the active
   * conversation. Must be called before the active conversation's first
   * `submit_chat_turn`; throws if that conversation has already started a
   * turn, since Firefox reloads the system prompt before each request and
   * would otherwise silently change an in-progress conversation's prompt
   * out from under it.
   *
   * @param {DriverContext} _ctx
   * @param {string | null} text - Override text, or null to restore.
   * @returns {Promise<{}>}
   */
  async set_system_prompt_override(_ctx, text) {
    const aiWindowElement = await getAIWindowElementIfOpen();
    const hasStartedATurn = aiWindowElement?.conversation
      ?.getMessagesInChatCompletionsFormat()
      .some(message => message.role === "user");
    if (hasStartedATurn) {
      throw new Error(
        "set_system_prompt_override must be called before the active " +
          "conversation's first submit_chat_turn, but this conversation has " +
          "already started a turn."
      );
    }

    const raw = Services.prefs.getStringPref(CUSTOM_PROMPTS_PREF, "");
    const overrides = raw ? JSON.parse(raw) : {};
    if (text == null) {
      delete overrides[lazy.MODEL_FEATURES.CHAT];
    } else {
      overrides[lazy.MODEL_FEATURES.CHAT] = text;
    }

    if (Object.keys(overrides).length) {
      Services.prefs.setStringPref(
        CUSTOM_PROMPTS_PREF,
        JSON.stringify(overrides)
      );
    } else {
      Services.prefs.clearUserPref(CUSTOM_PROMPTS_PREF);
    }
    return {};
  },

  /**
   * Whether the Gecko Profiler is currently recording.
   *
   * @param {DriverContext} _ctx
   * @returns {{ active: boolean }}
   */
  is_profiler_active(_ctx) {
    return { active: Services.profiler.IsActive() };
  },

  /**
   * Start the Gecko Profiler.
   *
   * @param {DriverContext} _ctx
   * @param {{ preset?: string, entries?: number, interval?: number, features?: string[], threads?: string[] }} [options]
   *     Either `preset` (see prefs-presets.sys.mjs) or the explicit fields,
   *     not both.
   */
  async start_profiler(_ctx, options = {}) {
    if (Services.profiler.IsActive()) {
      throw new Error(
        "The profiler is already running. Call stop_and_capture_profile first."
      );
    }

    const { preset } = options;
    let entries, interval, features, threads;
    if (preset !== undefined) {
      const overlapping = ["entries", "interval", "features", "threads"].filter(
        key => options[key] !== undefined
      );
      if (overlapping.length) {
        throw new Error(
          `"preset" cannot be combined with explicit options: ${overlapping.join(", ")}`
        );
      }
      if (!Object.hasOwn(lazy.presets, preset)) {
        throw new Error(
          `Unknown preset "${preset}". Valid presets are: ${Object.keys(lazy.presets).join(", ")}`
        );
      }
      ({ entries, interval, features, threads } = lazy.presets[preset]);
    } else {
      ({
        entries = 128 * 1024 * 1024,
        interval = 1,
        features = ["js", "stackwalk", "screenshots", "memory"],
        threads = ["GeckoMain", "Compositor", "Renderer", "DOM Worker"],
      } = options);
    }

    await Services.profiler.StartProfiler(
      entries,
      interval,
      features,
      threads,
      0,
      0
    );
    return { ok: true };
  },

  /**
   * Add a marker to the running profile.
   *
   * @param {DriverContext} _ctx
   * @param {string} name
   * @param {Record<string, unknown>} [data]
   */
  add_profiler_marker(_ctx, name, data) {
    if (typeof name !== "string" || !name) {
      throw new Error("Expected a non-empty marker name string.");
    }
    ChromeUtils.addProfilerMarker(name, {}, data ?? undefined);
    return { ok: true };
  },

  /**
   * Stop the Gecko Profiler and dump the recorded profile to disk.
   *
   * @param {DriverContext} _ctx
   * @param {string} filePath
   *     Absolute path to write the profile JSON to. Its parent directory is
   *     created if missing.
   * @returns {Promise<{ path: string }>}
   */
  async stop_and_capture_profile(_ctx, filePath) {
    if (typeof filePath !== "string" || !filePath) {
      throw new Error("Expected a non-empty file path string.");
    }
    if (!PathUtils.isAbsolute(filePath)) {
      throw new Error(`Expected an absolute file path, got "${filePath}".`);
    }
    if (!Services.profiler.IsActive()) {
      throw new Error("The profiler is not running.");
    }
    await Services.profiler.Pause();
    try {
      await IOUtils.makeDirectory(PathUtils.parent(filePath), {
        ignoreExisting: true,
      });
      await Services.profiler.dumpProfileToFileAsync(filePath);
    } finally {
      await Services.profiler.StopProfiler();
    }
    return { path: filePath };
  },
};

/**
 * @param {string} name
 * @param {...any} args
 * @returns {Promise<any>}
 */
export async function handleMessage(name, ...args) {
  if (!Object.hasOwn(commands, name)) {
    throw new Error(`Unknown message: ${name}`);
  }
  return commands[name]({ getActor, sessions }, ...args);
}
