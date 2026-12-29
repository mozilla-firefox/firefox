/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @import { StructuredMetadata } from "moz-src:///toolkit/components/pageextractor/PageExtractor.d.ts"
 */

import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  GetPageContent:
    "moz-src:///browser/components/aiwindow/models/PageContent.sys.mjs",
});

const NAME = "get_page_content";

/**
 * Keeps a page's metadata a small addition to GetPageContent.MAX_CHARACTERS
 * of its text.
 */
export const MAX_PAGE_METADATA_CHARACTERS = 4000;

/**
 * The chat's own choice of what to tell the model about a page's metadata:
 * its JSON-LD blocks, then its meta tags, each kept or left out whole.
 *
 * @param {StructuredMetadata} metadata - From the page, so untrusted.
 * @returns {string | null} Null when there is nothing to tell.
 */
function describePageMetadata({ metaTags, jsonLd, truncated }) {
  const entries = [
    ...jsonLd.map(block => JSON.stringify(block)),
    // One line each, so a value cannot pass for another entry or the notice.
    ...metaTags.map(
      ({ name, value }) => `${name}: ${value.replace(/\s+/g, " ")}`
    ),
  ];
  const header =
    "Metadata the page declares about itself, which may be incomplete " +
    "or wrong:";
  const notice = "Some of the page's metadata was left out.";
  const lines = [];
  let length = header.length + 1 + notice.length;
  let leftOut = truncated;
  for (const entry of entries) {
    if (length + 1 + entry.length > MAX_PAGE_METADATA_CHARACTERS) {
      leftOut = true;
      continue;
    }
    lines.push(entry);
    length += 1 + entry.length;
  }
  if (!lines.length) {
    return null;
  }
  if (leftOut) {
    lines.push(notice);
  }
  return `${header}\n${lines.join("\n")}`;
}

/**
 * Returns the cleaned text content of pages the conversation referenced.
 */
class GetPageContentToolImpl extends Tool {
  name = NAME;

  description =
    "Retrieve cleaned text content of all the provided browser page URL " +
    "Tokens in the list.";

  parameters = {
    type: "object",
    properties: {
      url_list: {
        type: "array",
        items: {
          type: "string",
          description:
            "A URL token that appeared in the conversation, formatted as " +
            "§url_token: DOMAIN_TLD_PATH_n§. Do NOT fabricate tokens. Only " +
            "use tokens from user messages and tool results.",
        },
        minItems: 1,
        description: "List of URL tokens to fetch content from.",
      },
    },
    required: ["url_list"],
  };

  /**
   * @param {object} params
   * @param {string[]} params.url_list
   * @param {ToolInvocation} invocation
   * @returns {Promise<{ result: Array<string> }>} One text per requested URL:
   *   the page content, or the sentence explaining why it could not be read.
   */
  async run(params, { conversation, mode }) {
    const startTime = new Date();
    const pages = await lazy.GetPageContent.getPageContent(
      {
        ...params,
        includeMetadata: Services.prefs.getBoolPref(
          "browser.smartwindow.pageMetadata.enabled",
          false
        ),
      },
      conversation
    );
    const result = pages.map(({ content, metadata }) => {
      const described = metadata && describePageMetadata(metadata);
      return described ? `${content}\n\n${described}` : content;
    });
    Glean.smartWindow.getPageContent.record({
      location: mode,
      chat_id: conversation.id,
      message_seq: conversation.messageCount,
      length: result.reduce((acc, curr) => acc + (curr?.length || 0), 0),
      time: new Date() - startTime,
    });
    return { result };
  }

  actionLog = {
    label: { l10nId: "action-log-read-page" },
    pendingLabel: { l10nId: "action-log-reading-page" },
  };
}

export const GetPageContentTool = new GetPageContentToolImpl();
