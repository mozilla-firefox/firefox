/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Defines the agent commands that may be triggered when a slash is typed.
 * Commands listed here will be available in the palette, but the AgentUI will
 * still need to register handlers.
 */

/**
 * Stable command ids, used for handlers and telemetry. Each id can also be
 * typed as an English keyword in every locale.
 *
 * "watch" is the user-facing name for this agent command and in code it's
 * called Monitor.
 */
export const AGENT_COMMANDS = Object.freeze({
  WATCH: "watch",
  RESEARCH: "research",
  SCHEDULE: "schedule", //not in use
});

/**
 * @typedef {object} AgentCommandItem
 * @property {string} keywordsL10nId - Comma separated localized keywords the
 *   command can be typed as, the first one is shown in the palette
 * @property {string} descriptionL10nId - Palette description
 * @property {string} icon - Palette icon
 * @property {() => boolean} [isAvailable] - Whether the command can run right
 *   now, on top of the checks shared by every agent command. Always available
 *   when omitted.
 * @property {boolean} [promptRequired] - Whether the command needs a prompt
 *   typed after it, so picking it from the palette completes the input
 *   instead of submitting it
 */

let lazyPrefs;

/**
 * Lazy getters for the prefs the commands read, created on first use since
 * this module also loads in unprivileged content
 *
 * @returns {{researchEnabled: boolean}}
 */
function getLazyPrefs() {
  lazyPrefs ??= ChromeUtils.importESModule(
    "resource://gre/modules/XPCOMUtils.sys.mjs"
  ).XPCOMUtils.declareLazy({
    researchEnabled: { pref: "browser.smartwindow.research.enabled" },
  });
  return lazyPrefs;
}

/**
 * Palette metadata per command, keyed by its id, in the order the palette
 * lists them
 *
 * @type {Map<Values<typeof AGENT_COMMANDS>, AgentCommandItem>}
 */
export const AGENT_COMMAND_ITEMS = new Map([
  [
    AGENT_COMMANDS.WATCH,
    {
      keywordsL10nId: "smartbar-command-watch-keywords",
      descriptionL10nId: "smartbar-command-watch-description",
      icon: "chrome://browser/content/aiwindow/assets/agent-watch.svg",
    },
  ],
  [
    AGENT_COMMANDS.RESEARCH,
    {
      keywordsL10nId: "smartbar-command-research-keywords",
      descriptionL10nId: "smartbar-command-research-description",
      icon: "chrome://global/skin/icons/search-glass.svg",
      promptRequired: true,
      isAvailable: () => getLazyPrefs().researchEnabled,
    },
  ],
]);

// A leading "/" plus a keyword in any script, with the rest of the input as
// the prompt
const COMMAND_REGEX = /^\/([\p{L}\p{M}\p{N}_-]+)\s*(.*)$/su;
const KEYWORD_REGEX = /^[\p{L}\p{M}\p{N}_-]+$/u;
// ASCII, ideographic, fullwidth and Arabic commas
const KEYWORD_SEPARATOR_REGEX = /[,、，،]/;

/**
 * @typedef {object} AgentCommandKeywords
 * @property {string} locale - App locale the keywords were resolved for
 * @property {Map<string, Values<typeof AGENT_COMMANDS>>} commandByKeyword
 *   Typed keyword to the command id it runs, used to parse input, e.g.
 *   "surveiller" => "watch". A keyword claimed by two commands keeps the
 *   first one.
 * @property {Map<Values<typeof AGENT_COMMANDS>, string[]>} keywordsByCommand
 *   Command id to every keyword for it, used by the palette, e.g.
 *   "watch" => ["surveiller", "guetter", "watch"]. Localized keywords come
 *   first and the first one is the palette label, followed by the command id.
 */

/** @type {?AgentCommandKeywords} */
let keywordsCache = null;

/**
 * @param {string} keyword - Keyword as typed or localized, with or without
 *   the leading "/"
 * @returns {string}
 */
function toKeyword(keyword) {
  return keyword.trim().replace(/^\//, "").toLocaleLowerCase();
}

/**
 * Turns a translated keyword list like "surveiller, guetter" into clean
 * keywords, dropping any that can't be typed as a single word, and appends
 * the command id so English input keeps working in every locale.
 *
 * @param {?string} translated - Value of the command's keywords string
 * @param {Values<typeof AGENT_COMMANDS>} id
 * @returns {string[]} e.g. ["surveiller", "guetter", "watch"]
 */
function toKeywordList(translated, id) {
  const localized = (translated ?? "")
    .split(KEYWORD_SEPARATOR_REGEX)
    .map(toKeyword)
    .filter(keyword => KEYWORD_REGEX.test(keyword));
  return [...new Set([...localized, id])];
}

/**
 * Reads every command's keywords from Fluent for the current app locale.
 *
 * @returns {Map<Values<typeof AGENT_COMMANDS>, string[]>}
 */
function loadKeywordsByCommand() {
  const ids = [...AGENT_COMMAND_ITEMS.keys()];
  const l10n = new Localization(
    ["browser/aiWindow.ftl", "preview/aiWindow.ftl"],
    true
  );
  const translatedKeywords = l10n.formatValuesSync(
    ids.map(id => ({ id: AGENT_COMMAND_ITEMS.get(id).keywordsL10nId }))
  );
  return new Map(
    ids.map((id, i) => [id, toKeywordList(translatedKeywords[i], id)])
  );
}

/**
 * Inverts keywordsByCommand so typed input can be looked up. Command ids are
 * registered first so the English id always runs its own command. When a
 * localized keyword is already taken, the earlier command keeps it and a
 * warning is logged so the translation can be fixed.
 *
 * @param {Map<Values<typeof AGENT_COMMANDS>, string[]>} keywordsByCommand
 * @returns {Map<string, Values<typeof AGENT_COMMANDS>>}
 */
function mapKeywordsToCommands(keywordsByCommand) {
  const commandByKeyword = new Map(
    [...keywordsByCommand.keys()].map(id => [id, id])
  );
  for (const [id, keywords] of keywordsByCommand) {
    for (const keyword of keywords) {
      const existing = commandByKeyword.get(keyword);
      if (existing === id) {
        continue;
      }
      if (existing) {
        console.warn(
          `Agent command keyword "${keyword}" is used by both "${existing}" and "${id}"`
        );
        continue;
      }
      commandByKeyword.set(keyword, id);
    }
  }
  return commandByKeyword;
}

/**
 * The keywords of every command for the current app locale, cached until the
 * locale changes. Only available in privileged contexts.
 *
 * @returns {AgentCommandKeywords}
 */
function getKeywords() {
  const locale = Services.locale.appLocale;
  if (keywordsCache?.locale === locale) {
    return keywordsCache;
  }

  const keywordsByCommand = loadKeywordsByCommand();
  keywordsCache = {
    locale,
    keywordsByCommand,
    commandByKeyword: mapKeywordsToCommands(keywordsByCommand),
  };
  return keywordsCache;
}

/**
 * Whether the id is a known command that is available right now
 *
 * @param {Values<typeof AGENT_COMMANDS>} id - Command id, e.g. from
 *   parseAgentCommand
 * @returns {boolean}
 */
export function isAgentCommandItemAvailable(id) {
  const item = AGENT_COMMAND_ITEMS.get(id);
  return !!item && (item.isAvailable?.() ?? true);
}

/**
 * The keyword shown in the palette and inserted when a command is picked
 *
 * @param {Values<typeof AGENT_COMMANDS>} id
 * @returns {string} The keyword without the leading "/"
 */
export function getAgentCommandKeyword(id) {
  return getKeywords().keywordsByCommand.get(id)?.[0] ?? id;
}

/**
 * Available command ids with a keyword starting with the typed query, in
 * palette order
 *
 * @param {string} query - Text typed after the "/" trigger
 * @returns {Array<Values<typeof AGENT_COMMANDS>>}
 */
export function matchAgentCommands(query) {
  const prefix = toKeyword(query);
  return [...getKeywords().keywordsByCommand]
    .filter(
      ([id, keywords]) =>
        isAgentCommandItemAvailable(id) &&
        keywords.some(k => k.startsWith(prefix))
    )
    .map(([id]) => id);
}

/**
 * @typedef {object} ParsedAgentCommand
 * @property {Values<typeof AGENT_COMMANDS>} command - The command id the
 *   typed keyword resolves to, or the lowercased keyword when it is unknown
 * @property {string} prompt - The text following the command
 * @property {string} raw - The trimmed input the command was parsed from
 */

/**
 * Parses a leading command keyword from raw smartbar input
 *
 * @param {string} value - Raw smartbar input
 * @returns {?ParsedAgentCommand} Null when there is no leading command
 */
export function parseAgentCommand(value) {
  const raw = value.trim();
  const match = COMMAND_REGEX.exec(raw);
  if (!match) {
    return null;
  }
  const keyword = toKeyword(match[1]);
  return {
    command: /** @type {Values<typeof AGENT_COMMANDS>} */ (
      getKeywords().commandByKeyword.get(keyword) ?? keyword
    ),
    prompt: match[2].trim(),
    raw,
  };
}

/**
 * Whether the input is a command with nothing after it, like "/watch". Such a
 * message says what the user did, not what they are interested in.
 *
 * @param {string} value - Raw smartbar input or a user message
 * @returns {boolean}
 */
export function isBareAgentCommand(value) {
  // Matches the syntax only, since this also runs in unprivileged content
  // where the localized keywords can't be resolved
  const match =
    typeof value === "string" ? COMMAND_REGEX.exec(value.trim()) : null;
  return !!match && !match[2].trim();
}
