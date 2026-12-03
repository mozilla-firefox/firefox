/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Counts one Merino request sent by a New Tab widget in
 * `newtab.widgets_merino_result`. In the metric, "success" means that the
 * widget could use the response: a "success" it couldn't use is counted as
 * "no_suggestion".
 *
 * @param {string} key
 *   The request, one of the metric's keys (for example "weather_report").
 * @param {object} [result]
 *   How MerinoClient says the request ended. Nothing is counted when `status`
 *   is missing, which is what happens when no request was sent.
 * @param {?string} [result.status]
 *   "success", "no_suggestion", "timeout", "network_error" or "http_error".
 * @param {?number} [result.httpStatus]
 *   The status code of the response, used to count an "http_error" as
 *   "http_4xx" or "http_5xx".
 * @param {boolean} [usable]
 *   Whether the widget could use the response.
 */
export function recordWidgetsMerinoResult(
  key,
  { status, httpStatus } = {},
  usable = true
) {
  if (!status) {
    return;
  }
  let category = status === "success" && !usable ? "no_suggestion" : status;
  if (status === "http_error") {
    if (httpStatus >= 400 && httpStatus < 500) {
      category = "http_4xx";
    } else if (httpStatus >= 500 && httpStatus < 600) {
      category = "http_5xx";
    } else {
      category = "network_error";
    }
  }
  /**
   * @backward-compat { version 164 }
   * A train-hopped New Tab can run on a Firefox that doesn't have this metric.
   * Drop the optional chaining once 164 reaches Release.
   */
  Glean.newtab.widgetsMerinoResult?.get(key, category).add(1);
}

/**
 * Reads how a MerinoClient's last fetch ended, for recordWidgetsMerinoResult().
 *
 * @param {object} client
 *   The MerinoClient that sent the request.
 * @returns {{status?: ?string, httpStatus?: ?number}}
 */
export function merinoClientResult(client) {
  /**
   * @backward-compat { version 164 }
   * Before 164, MerinoClient has no lastFetchHttpStatus and doesn't reset
   * lastFetchStatus when a fetch sends no request, so reading it could count a
   * stale result. Nothing is counted there.
   */
  if (!client || !("lastFetchHttpStatus" in client)) {
    return {};
  }
  return {
    status: client.lastFetchStatus,
    httpStatus: client.lastFetchHttpStatus,
  };
}
