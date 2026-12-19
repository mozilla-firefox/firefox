/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * The numeric `error` codes in MLPA error response bodies.
 * See https://firefox-ai.github.io/MLPA/
 */
export const MLPAErrors = Object.freeze({
  DAILY_BUDGET_EXCEEDED: 1,
  RATE_LIMITED: 2,
  MAX_USERS_REACHED: 4,
  GUEST_POOL_BUDGET_EXCEEDED: 11,
  GUEST_CAP_REACHED: 12,
  GUESTS_DISABLED: 15,
});

/**
 * @typedef {object} GuestRefusals
 *  Why MLPA refuses guest access, so the user has to sign in to a Mozilla
 *  account instead.
 * @property {string} GUESTS_DISABLED
 *  Guest access is turned off for every guest.
 * @property {string} MAX_GUESTS
 *  MLPA gave out all the guest identities it allows. Only blocks new guests.
 */
export const GuestRefusals = Object.freeze({
  GUESTS_DISABLED: "guests_disabled",
  MAX_GUESTS: "max_guests",
});
