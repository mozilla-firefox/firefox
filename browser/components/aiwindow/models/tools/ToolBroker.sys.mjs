/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { AddMemoryTool } from "moz-src:///browser/components/aiwindow/models/tools/AddMemoryTool.sys.mjs";
import { GeneratePageTool } from "moz-src:///browser/components/aiwindow/models/tools/GeneratePageTool.sys.mjs";
import { GetOpenTabsTool } from "moz-src:///browser/components/aiwindow/models/tools/GetOpenTabsTool.sys.mjs";
import { GetNavigationInfoTool } from "moz-src:///browser/components/aiwindow/models/tools/GetNavigationInfoTool.sys.mjs";
import { GetPageContentTool } from "moz-src:///browser/components/aiwindow/models/tools/GetPageContentTool.sys.mjs";
import { GetSkillTool } from "moz-src:///browser/components/aiwindow/models/tools/GetSkillTool.sys.mjs";
import { GetUserMemoriesTool } from "moz-src:///browser/components/aiwindow/models/tools/GetUserMemoriesTool.sys.mjs";
import { ManageTabsTool } from "moz-src:///browser/components/aiwindow/models/tools/ManageTabsTool.sys.mjs";
import { SearchBrowsingHistoryTool } from "moz-src:///browser/components/aiwindow/models/tools/SearchBrowsingHistoryTool.sys.mjs";
import { SearchTheWebTool } from "moz-src:///browser/components/aiwindow/models/tools/SearchTheWebTool.sys.mjs";
import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";

/**
 * The contexts a task asks for tools in.
 *
 * @enum {string}
 */
export const TOOL_CONTEXT = Object.freeze({
  CHAT: "chat",
  TEST: "test",
});

/**
 * The tools that ship with Firefox, with the contexts each is offered in.
 *
 * @type {Array<[Tool, Array<TOOL_CONTEXT>]>}
 */
const BUILTIN_TOOLS = [
  [GetNavigationInfoTool, [TOOL_CONTEXT.CHAT]],
  [GetSkillTool, [TOOL_CONTEXT.CHAT]],
  [AddMemoryTool, [TOOL_CONTEXT.CHAT]],
  [GetOpenTabsTool, [TOOL_CONTEXT.CHAT]],
  [GetUserMemoriesTool, [TOOL_CONTEXT.CHAT]],
  [SearchBrowsingHistoryTool, [TOOL_CONTEXT.CHAT]],
  [ManageTabsTool, [TOOL_CONTEXT.CHAT]],
  [GeneratePageTool, [TOOL_CONTEXT.CHAT]],
  [GetPageContentTool, [TOOL_CONTEXT.CHAT]],
  [SearchTheWebTool, [TOOL_CONTEXT.CHAT]],
];

/**
 * Decides which tools each AI task gets.
 */
class ToolBrokerImpl {
  /** @type {Map<string, { tool: Tool, contexts: Set<TOOL_CONTEXT> }>} */
  #registrations = new Map();

  /**
   * Registers the tools that ship with Firefox. Called once, early at startup.
   */
  init() {
    for (const [tool, contexts] of BUILTIN_TOOLS) {
      this.registerTool(tool, contexts);
    }
  }

  /**
   * Registers a tool for the given contexts.
   *
   * @param {Tool} tool
   * @param {Array<TOOL_CONTEXT>} contexts
   */
  registerTool(tool, contexts) {
    if (!(tool instanceof Tool)) {
      throw new Error(`${tool?.name} is not a Tool`);
    }
    if (this.#registrations.has(tool.name)) {
      throw new Error(`A tool named ${tool.name} is already registered`);
    }
    this.#registrations.set(tool.name, { tool, contexts: new Set(contexts) });
  }

  /**
   * @param {string} name
   */
  unregisterTool(name) {
    this.#registrations.delete(name);
  }

  /**
   * Looks up a registered tool, whether or not it is available, so that UI for
   * past tool calls can still be shown. Never use it to run a tool.
   *
   * @param {string} name
   * @returns {?Tool}
   */
  getTool(name) {
    return this.#registrations.get(name)?.tool ?? null;
  }

  /**
   * The tools `task` gets in `context`. Only these can be run for it.
   *
   * @param {AITask} _task
   * @param {TOOL_CONTEXT} context
   * @returns {Array<Tool>}
   */
  getTools(_task, context) {
    return [...this.#registrations.values()]
      .filter(
        ({ tool, contexts }) => contexts.has(context) && tool.isAvailable()
      )
      .map(({ tool }) => tool);
  }
}

export const ToolBroker = new ToolBrokerImpl();
