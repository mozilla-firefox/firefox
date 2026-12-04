/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  HistoryContainerBase,
  HistoryContainerRegistry,
} from "moz-src:///browser/components/places/history/HistoryContainerBase.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const IS_LOCAL = `(rev_host IN ('.', '') OR rev_host IS NULL OR
  url_hash BETWEEN hash('file', 'prefix_lo') AND hash('file', 'prefix_hi'))`;

/**
 * A history container that holds the visits for one site.
 *
 * The "Local Files" container holds files and hostless pages and has `host = null`.
 */
export class HistorySiteContainer extends HistoryContainerBase {
  /** @type {string | null} */
  #host;
  /** @type {number[]} */
  #originIds;

  /**
   * Construct a new container.
   *
   * @param {string | null} host
   *   The site's display label, or `null` for the "Local Files" container.
   * @param {number[]} originIds
   *   The `moz_origins` IDs grouped under that label.
   */
  constructor(host, originIds = []) {
    super();
    this.#host = host;
    this.#originIds = originIds;
  }

  get host() {
    return this.#host;
  }

  get #isLocalFilesContainer() {
    return this.#host == null;
  }

  async fetchHistory() {
    const visits = [];
    const condition = this.#isLocalFilesContainer
      ? IS_LOCAL
      : `h.origin_id IN carray(:originIds) AND NOT ${IS_LOCAL}`;
    const params = this.#isLocalFilesContainer
      ? null
      : { originIds: this.#originIds };
    const db = await lazy.PlacesUtils.promiseDBConnection();
    await db.executeCached(
      `SELECT MAX(v.visit_date) AS visit_date, h.title, h.url, h.guid,
              v.userContextId
       FROM moz_places h
       JOIN moz_historyvisits v ON v.place_id = h.id
       WHERE ${condition} AND h.hidden = 0
       GROUP BY v.place_id, v.userContextId
       ORDER BY visit_date DESC, h.id DESC, v.userContextId`,
      params,
      row => {
        visits.push({
          date: lazy.PlacesUtils.toDate(row.getResultByName("visit_date")),
          title: row.getResultByName("title"),
          url: row.getResultByName("url"),
          guid: row.getResultByName("guid"),
          userContextId: row.getResultByName("userContextId"),
        });
      }
    );
    return visits;
  }
}

/**
 * A registry of sites in history.
 *
 * @augments {HistoryContainerRegistry<HistorySiteContainer>}
 */
export class HistorySiteRegistry extends HistoryContainerRegistry {
  /**
   * Create a container for each site that has been visited.
   *
   * @returns {Promise<HistorySiteRegistry>}
   */
  static async create() {
    // Group visited origins by their display label.
    const origins = new Map();
    const db = await lazy.PlacesUtils.promiseDBConnection();
    await db.executeCached(
      `SELECT id, prefix, host
       FROM moz_origins o
       WHERE EXISTS (
         SELECT 1 FROM moz_places
         WHERE origin_id = o.id AND hidden = 0 AND last_visit_date IS NOT NULL
           AND NOT ${IS_LOCAL}
       )`,
      null,
      row => {
        const origin =
          row.getResultByName("prefix") + row.getResultByName("host");
        const host = lazy.BrowserUtils.formatURIStringForDisplay(origin);
        const originIds = origins.getOrInsertComputed(host, () => []);
        originIds.push(row.getResultByName("id"));
      }
    );

    // Each group gets a container.
    const containers = Array.from(
      origins,
      ([host, originIds]) => new HistorySiteContainer(host, originIds)
    );
    containers.sort((a, b) => a.host.localeCompare(b.host));

    // Add the "Local Files" container, if necessary.
    await db.executeCached(
      `SELECT 1
       FROM moz_places
       WHERE ${IS_LOCAL}
         AND hidden = 0
         AND last_visit_date IS NOT NULL
       LIMIT 1`,
      null,
      () => containers.unshift(new HistorySiteContainer(null))
    );

    return new HistorySiteRegistry(containers);
  }
}
