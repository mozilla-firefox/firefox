/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * The kinds of page the smart actions toolbar offers Smart Window features
 * for, and the facts each reads from what the page declares.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

/**
 * @import { PageInfo } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs"
 * @import { StructuredMetadataReader } from "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs"
 */

// Lazy, since the page info reads the kinds.
const lazy = XPCOMUtils.declareLazy({
  minutes:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
  offerFacts:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
  productNames:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
  shortName:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
  sizeFacts:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
  stepCount:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
  stepsAnchor:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
  supportedPlatform:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
});

// Schema.org subtypes aren't inferred, so this lists the common ones.
const EVENT_TYPES = [
  "BusinessEvent",
  "ComedyEvent",
  "DanceEvent",
  "EducationEvent",
  "Event",
  "ExhibitionEvent",
  "Festival",
  "FoodEvent",
  "LiteraryEvent",
  "MusicEvent",
  "ScreeningEvent",
  "SocialEvent",
  "SportsEvent",
  "TheaterEvent",
];
const STAY_TYPES = [
  "BedAndBreakfast",
  "Hostel",
  "Hotel",
  "LodgingBusiness",
  "Motel",
  "Resort",
  "VacationRental",
];
const SOFTWARE_TYPES = [
  "MobileApplication",
  "SoftwareApplication",
  "VideoGame",
  "WebApplication",
];
/**
 * @typedef {object} Kind
 * @property {(
 *   reader: StructuredMetadataReader,
 *   item: object,
 *   page: string
 * ) => object} [facts] - What the page declares about that item, checked
 *   and parsed.
 * @property {string} [group] - Fluent id of grouping its open pages, which
 *   a Smart Page can compare too.
 * @property {string} [jump] - Fluent id of jumping to its steps.
 * @property {string[]} [ogTypes] - Open Graph types that make a page this
 *   kind when it declares no item of it, like product or profile.
 * @property {(info: PageInfo) => ?[string, string, object?]} [smartPage] -
 *   Fluent IDs for the label and focus, followed by their shared arguments.
 * @property {string[]} types - Types of the one item a page of the kind is
 *   about.
 * @property {(info: PageInfo) => ?[string, string, object?]} [watch] -
 *   Fluent IDs for the label and condition, followed by their shared arguments.
 */

/**
 * Prefer the most specific kind with a single top-level item. A page can
 * describe the same item under several types. Trips, stays and events come
 * before products because a page selling one often declares a product too.
 *
 * Each action needs a fact the page declares and has to do what a chat can't.
 * Check five or more real pages before adding a kind, and leave out what the
 * model suggests anyway.
 *
 * @type {Record<string, Kind>}
 */
export const KINDS = {
  recipe: {
    facts: (reader, recipe, page) => ({
      minutes: lazy.minutes(reader.text(recipe.totalTime)),
      servings:
        +/^(?:serves )?(\d+)(?: (?:people|portions?|servings?))?$/i.exec(
          reader.text(recipe.recipeYield)
        )?.[1] || null,
      // Jumping to the first ingredient finds the recipe when its steps have
      // no anchor, and does nothing when the page doesn't show the text.
      steps:
        lazy.stepsAnchor(reader, recipe.recipeInstructions, page) ??
        reader.text(recipe.recipeIngredient),
    }),
    group: "smart-actions-group-recipes",
    jump: "smart-actions-jump-recipe",
    smartPage: ({ minutes: time, servings }) => {
      if (time >= 60) {
        return [
          "smart-actions-smart-page-cook-along",
          "smart-actions-smart-page-cook-along-focus",
          { hours: time >= 90 ? Math.round(time / 30) / 2 : 0, minutes: time },
        ];
      }
      if (servings && (servings >= 8 || servings <= 2)) {
        return [
          "smart-actions-smart-page-scale",
          "smart-actions-smart-page-scale-focus",
          { servings },
        ];
      }
      return [
        "smart-actions-smart-page-recipe",
        "smart-actions-smart-page-recipe-focus",
      ];
    },
    types: ["Recipe"],
  },
  "how-to": {
    facts: (reader, howTo, page) => ({
      stepCount: lazy.stepCount(reader, howTo.step),
      steps: lazy.stepsAnchor(reader, howTo.step, page),
    }),
    jump: "smart-actions-jump-steps",
    smartPage: ({ stepCount: count }) =>
      count >= 5 && [
        "smart-actions-smart-page-step-by-step",
        "smart-actions-smart-page-step-by-step-focus",
        { count },
      ],
    types: ["HowTo"],
  },
  trip: {
    facts: (reader, trip) => ({
      ...lazy.offerFacts(reader, trip),
      stops: lazy.stepCount(reader, trip.itinerary),
    }),
    group: "smart-actions-group-trips",
    smartPage: ({ stops }) =>
      stops >= 2
        ? [
            "smart-actions-smart-page-day-by-day",
            "smart-actions-smart-page-day-by-day-focus",
            { count: stops },
          ]
        : [
            "smart-actions-smart-page-packing-list",
            "smart-actions-smart-page-packing-list-focus",
          ],
    types: ["TouristTrip", "Trip"],
    watch: ({ price }) =>
      price && [
        "smart-actions-watch-trip-price",
        "smart-actions-watch-trip-price-condition",
        { price },
      ],
  },
  stay: {
    group: "smart-actions-group-stays",
    types: STAY_TYPES,
    // Places to stay declare no price, since it depends on the dates.
    watch: () => [
      "smart-actions-watch-stay",
      "smart-actions-watch-stay-condition",
    ],
  },
  event: {
    facts: (reader, event) => {
      const start = reader.text(event.startDate);
      const end = reader.text(event.endDate) ?? start;
      const hour = +/T(\d\d)/.exec(start)?.[1];
      return {
        evening: hour >= 17 || hour < 5,
        // A date without a time lasts until that day ends, here.
        upcoming:
          Date.parse(end?.includes("T") ? end : `${end}T23:59:59`) > Date.now(),
        venue: lazy.shortName(
          reader.text(reader.objects(event.location)[0]?.name)
        ),
      };
    },
    smartPage: ({ evening, upcoming, venue }) =>
      upcoming &&
      venue &&
      (evening
        ? [
            "smart-actions-smart-page-night-out",
            "smart-actions-smart-page-night-out-focus",
            { venue },
          ]
        : [
            "smart-actions-smart-page-day-out",
            "smart-actions-smart-page-day-out-focus",
            { venue },
          ]),
    types: EVENT_TYPES,
    watch: ({ upcoming }) =>
      upcoming && [
        "smart-actions-watch-event",
        "smart-actions-watch-event-condition",
      ],
  },
  job: {
    facts: (reader, job) => ({
      org: lazy.shortName(
        reader.text(reader.objects(job.hiringOrganization)[0]?.name)
      ),
    }),
    smartPage: ({ org }) =>
      org && [
        "smart-actions-smart-page-interview",
        "smart-actions-smart-page-interview-focus",
        { org },
      ],
    types: ["JobPosting"],
  },
  software: {
    facts: (reader, app) => {
      const version = reader.text(app.softwareVersion);
      return {
        os: lazy.supportedPlatform(reader, app),
        version: /^[\w.-]{1,15}$/.test(version ?? "") ? version : null,
      };
    },
    smartPage: ({ os }) =>
      os && [
        "smart-actions-smart-page-setup",
        "smart-actions-smart-page-setup-focus",
        { os },
      ],
    types: SOFTWARE_TYPES,
    watch: ({ version }) =>
      version && [
        "smart-actions-watch-release",
        "smart-actions-watch-release-condition",
        { version },
      ],
  },
  product: {
    facts: (reader, product) => ({
      ...lazy.offerFacts(reader, product),
      ...lazy.productNames(reader, product),
      ...lazy.sizeFacts(reader, product),
    }),
    group: "smart-actions-group-products",
    ogTypes: ["product"],
    smartPage: ({ brand }) =>
      brand
        ? [
            "smart-actions-smart-page-spec-sheet-brand",
            "smart-actions-smart-page-spec-sheet-brand-focus",
            { brand },
          ]
        : [
            "smart-actions-smart-page-spec-sheet",
            "smart-actions-smart-page-spec-sheet-focus",
          ],
    types: ["Product", "ProductGroup"],
    watch: ({ price, soldOut, soldOutSizeCount, soldOutSizes }) => {
      if (soldOut) {
        return [
          "smart-actions-watch-restock",
          "smart-actions-watch-restock-condition",
        ];
      }
      if (soldOutSizes) {
        return [
          soldOutSizeCount <= 2
            ? "smart-actions-watch-sizes"
            : "smart-actions-watch-more-sizes",
          "smart-actions-watch-sizes-condition",
          { sizes: soldOutSizes },
        ];
      }
      return price
        ? [
            "smart-actions-watch-price",
            "smart-actions-watch-price-condition",
            { price },
          ]
        : [
            "smart-actions-watch-product",
            "smart-actions-watch-product-condition",
          ];
    },
  },
  live: {
    types: ["LiveBlogPosting"],
    watch: () => [
      "smart-actions-watch-live",
      "smart-actions-watch-live-condition",
    ],
  },
  profile: {
    ogTypes: ["profile"],
    types: ["ProfilePage"],
    watch: () => [
      "smart-actions-watch-profile",
      "smart-actions-watch-profile-condition",
    ],
  },
};
