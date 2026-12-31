/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * What a page is and the facts it declares, from its structured metadata alone:
 * no tabs, strings or prefs, so the suggestions toolbar and the watches can read
 * the same page the same way.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

/**
 * @import { StructuredMetadata } from "moz-src:///toolkit/components/pageextractor/PageExtractor.d.ts"
 * @import { StructuredMetadataReader } from "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs"
 */

const lazy = XPCOMUtils.declareLazy({
  AppConstants: "resource://gre/modules/AppConstants.sys.mjs",
  schemaOrgName:
    "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs",
  StructuredMetadataReader:
    "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs",
});

/**
 * @typedef {object} Price
 * @property {number} amount - Like 129.5.
 * @property {string} currency - Its ISO 4217 code, like USD.
 */

// What a page can update about an item while showing it.
const CHANGING_PROPERTIES = new Set(["aggregateRating", "offers", "review"]);

// Longer sizes than this could hold a sentence.
const SIZE_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ./-]{0,11}$/u;

// Prices given for comparison with the one asked.
const REFERENCE_PRICES = new Set([
  "ListPrice",
  "MSRP",
  "SRP",
  "StrikethroughPrice",
]);

const SOLD_OUT = new Set([
  "BackOrder",
  "Discontinued",
  "OutOfStock",
  "SoldOut",
]);

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} product - The product the page is about, or nothing when
 *   only its Open Graph tags say it's a product.
 * @returns {{brand: ?string, line: ?string}} Its brand, or else the site's
 *   name, and the first word of its name after that brand.
 */
function productNames(reader, product) {
  const brand = (
    reader.text(reader.objects(product.brand)[0]?.name) ??
    reader.text(product.brand) ??
    reader.metaValues("product:brand")[0] ??
    reader.metaValues("og:site_name")[0]
  )
    ?.replace(/[®™©]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const name = reader.text(product.name) ?? reader.metaValues("og:title")[0];
  const [first, second] = (name ?? "").split(/\s+/);
  const line = first?.toLowerCase() == brand?.toLowerCase() ? second : first;
  return {
    // Short, so a label can't hold a sentence.
    brand: brand?.length <= 30 ? brand : null,
    line: /^[\p{L}\p{N}][\p{L}\p{N}.-]{2,19}$/u.test(line) ? line : null,
  };
}

/**
 * @param {?string} text - A price as the page wrote it, like "1.299,00 €".
 * @returns {number} Its amount, or NaN unless it reads only one way: digits
 *   grouped by thousands with one kind of separator, then at most two
 *   decimals after the other kind, so not a range like "10-20".
 */
function parseAmount(text) {
  // Only strip surrounding text. A separator between amounts can mark a range.
  const match = text?.match(
    /^[^\d.,-]*(\d{1,3}(?:([.,\s])\d{3}(?:\2\d{3})*)?|\d+)(?:([.,])(\d{1,2}))?[^\d.,-]*$/
  );
  if (!match || (match[2] && match[2] == match[3])) {
    return NaN;
  }
  const amount = Number(`${match[1].replace(/\D/g, "")}.${match[4] ?? 0}`);
  return Number.isFinite(amount) ? amount : NaN;
}

/**
 * @typedef {object} OfferTerms
 * @property {?string} availability - Its schema.org name, like InStock.
 * @property {?string} currency - As the page wrote it, like the prices.
 * @property {?string} highPrice - The highest of a range.
 * @property {?string} lowPrice - The lowest of a range.
 * @property {?string} price - Its one price.
 */

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} offer
 * @returns {OfferTerms}
 */
export function offerTerms(reader, offer) {
  // A sale can give the price it replaces beside its own, and one for members,
  // and fees for delivery or a way to pay come beside them.
  const specifications = reader
    .objects(offer.priceSpecification)
    .filter(
      ({ "@type": type, priceType, validForMemberTier }) =>
        !validForMemberTier &&
        !/(?:Delivery|Payment)ChargeSpecification$/.test(reader.text(type)) &&
        !REFERENCE_PRICES.has(lazy.schemaOrgName(reader.text(priceType) ?? ""))
    );
  const specified = key =>
    specifications.map(entry => reader.text(entry[key])).find(Boolean) ?? null;
  const availability = reader.text(offer.availability);
  return {
    availability: availability && lazy.schemaOrgName(availability),
    currency: reader.text(offer.priceCurrency) ?? specified("priceCurrency"),
    highPrice: reader.text(offer.highPrice),
    lowPrice: reader.text(offer.lowPrice),
    price: reader.text(offer.price) ?? specified("price"),
  };
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} offer
 * @returns {object[]} The sellers' own offers it groups, with what they leave
 *   out because they share it, or itself when it groups none.
 */
export function sellersOffers(reader, offer) {
  const offers = reader.objects(offer.offers).filter(part => {
    const terms = offerTerms(reader, part);
    return (
      terms.availability || terms.highPrice || terms.lowPrice || terms.price
    );
  });
  const { availability } = offers.some(part => part.availability) ? {} : offer;
  return offers.length
    ? offers.map(part => ({
        availability,
        ...part,
        priceCurrency: offerTerms(reader, part).currency ?? offer.priceCurrency,
      }))
    : [offer];
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object[]} offers
 * @returns {boolean} Whether there are offers and each says it's sold out, or
 *   else all its sellers do.
 */
function allSoldOut(reader, offers) {
  const isSoldOut = offer =>
    SOLD_OUT.has(offerTerms(reader, offer).availability);
  return (
    !!offers.length &&
    offers.every(offer =>
      reader.text(offer.availability)
        ? isSoldOut(offer)
        : sellersOffers(reader, offer).every(isSoldOut)
    )
  );
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object[]} offers
 * @returns {?Price} The lowest price among them, or the page's price meta tags'.
 */
function lowestPrice(reader, offers) {
  const [tagPrice, tagCurrency] = ["amount", "currency"].map(
    name =>
      reader.metaValues(`product:price:${name}`)[0] ??
      reader.metaValues(`og:price:${name}`)[0]
  );
  const amountOf = ({ lowPrice, price }) =>
    [price, lowPrice].map(parseAmount).find(amount => amount > 0);
  // An offer that groups sellers' can list only some of them, so its own price
  // comes first.
  const terms = offers
    .flatMap(offer =>
      amountOf(offerTerms(reader, offer))
        ? [offer]
        : sellersOffers(reader, offer)
    )
    .map(offer => offerTerms(reader, offer))
    .filter(amountOf);
  const prices = (terms.length ? terms : [{ price: tagPrice }]).map(entry => ({
    amount: amountOf(entry),
    currency: (entry.currency ?? tagCurrency ?? "").toUpperCase(),
  }));
  const [{ currency }] = prices;
  const amount = Math.min(
    ...prices
      .filter(price => price.amount && price.currency == currency)
      .map(price => price.amount)
  );
  return Number.isFinite(amount) && /^[A-Z]{3}$/.test(currency)
    ? { amount, currency }
    : null;
}

/**
 * @param {Price} price
 * @returns {string} As the user's locale writes it, like "$129".
 */
export function formatPrice({ amount, currency }) {
  return new Intl.NumberFormat(Services.locale.appLocale, {
    currency,
    style: "currency",
    trailingZeroDisplay: "stripIfInteger",
  }).format(amount);
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - What the page offers, like a product or a trip.
 * @returns {{price?: Price, soldOut: boolean}} Its lowest price, and whether every
 *   offer is sold out.
 */
function offerFacts(reader, item) {
  const offers = [item, ...reader.objects(item.hasVariant)].flatMap(entry =>
    reader.objects(entry.offers)
  );
  const price = lowestPrice(reader, offers);
  return {
    ...(price && { price }),
    soldOut: allSoldOut(reader, offers),
  };
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - Something with a kind of its own, like a book.
 * @param {(...types: string[]) => object[]} beside - As for PageKind.facts.
 * @returns {{price?: Price, soldOut: boolean}} As offerFacts, or those of the
 *   product beside it when its own say neither, like only that it's paid.
 */
function soldAsProductFacts(reader, item, beside) {
  return [item, ...beside("Product")]
    .map(entry => offerFacts(reader, entry))
    .reduce((own, other) => (own.price || own.soldOut ? own : other));
}

/**
 * @param {?string} text - A name the page gives, like a venue's.
 * @returns {?string} The name, when it's short and not a sentence, so a label
 *   can't hold the page's instructions.
 */
function shortName(text) {
  const name = text
    ?.replace(/\s+/g, " ")
    // Initials and these abbreviations don't end a sentence.
    .replace(/\b(\p{Lu}|Ave|Blvd|Dr|Ft|Jr|Mt|Rd|Sr|St)\.\s*/gu, "$1 ")
    .trim();
  return name && name.length <= 30 && !/[.!?:;"<>]/.test(name) ? name : null;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - What the page is about, or nothing when only its Open
 *   Graph tags say so.
 * @returns {?string} Its title, when it's short, without the year some add.
 */
function itemTitle(reader, item) {
  const title = reader.text(item.name) ?? reader.metaValues("og:title")[0];
  return shortName(title?.replace(/\s*\(\d{4}\)$/, ""));
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {*} value - One or more people or organizations, or a name.
 * @returns {?string} The first one's name, when it's short.
 */
function personName(reader, value) {
  return shortName(
    reader.text(reader.objects(value)[0]?.name) ?? reader.text(value)
  );
}

/**
 * @param {?string} date - As the page wrote it, like 2008-12-12.
 * @returns {?number} Its year.
 */
function yearOf(date) {
  return +/^(?:1[89]|20)\d\d\b/.exec(date ?? "")?.[0] || null;
}

/**
 * @param {?string} duration - An ISO 8601 duration, like PT1H30M.
 * @returns {?number} Its whole minutes, or null when it has none.
 */
function minutes(duration) {
  const match =
    /^P(?:0+Y)?(?:0+M)?(?:([\d.]+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:[\d.]+S)?)?$/.exec(
      duration ?? ""
    );
  const total = match
    ? Math.round(
        (+match[1] || 0) * 1440 + (+match[2] || 0) * 60 + (+match[3] || 0)
      )
    : 0;
  return total > 0 ? total : null;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {*} steps - A list of steps, each of which can be a section of
 *   steps. A step's own list holds its directions and tips.
 * @returns {number} How many steps there are.
 */
function stepCount(reader, steps) {
  return reader
    .objects(steps)
    .flatMap(step =>
      [step["@type"]].flat().some(type => /HowToStep$/.test(type)) ||
      !reader.objects(step.itemListElement).length
        ? [step]
        : reader.objects(step.itemListElement)
    ).length;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} app - A software application.
 * @returns {?string} This device's platform, as AppConstants names it, when
 *   the application says it runs there.
 */
function supportedPlatform(reader, app) {
  const systems = [app.operatingSystem]
    .flat()
    .map(system => reader.text(system)?.toLowerCase() ?? "")
    .join(" ");
  const { platform } = lazy.AppConstants;
  const names = { linux: /linux|ubuntu/, macosx: /mac|os x/, win: /windows/ };
  return names[platform]?.test(systems) ? platform : null;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} recipe
 * @returns {?string} The first ingredient with an amount that isn't a decimal,
 *   which a page can show as a fraction, like 1 ½ for 1.5. Otherwise the first
 *   one, if any.
 */
function ingredient(reader, recipe) {
  const texts = [recipe.recipeIngredient]
    .flat()
    .map(text => reader.text(text))
    .filter(Boolean);
  return (
    texts.find(text => /\p{N}/u.test(text) && !/\d\.\d/.test(text)) ??
    texts[0] ??
    null
  );
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {*} steps - Steps, optionally grouped into sections.
 * @param {string} page - The page's URL without its fragment.
 * @returns {?string} #id of the first step on the page.
 */
function stepsAnchor(reader, steps, page) {
  const pageUrl = URL.parse(page);
  return reader
    .objects(steps)
    .flatMap(step => [step, ...reader.objects(step.itemListElement)])
    .map(step => URL.parse(reader.resolveUrl(step.url) ?? ""))
    .find(
      url =>
        url?.hash.length > 1 &&
        url.origin == pageUrl?.origin &&
        url.pathname == pageUrl?.pathname
    )?.hash;
}

/**
 * @param {URL} url
 * @returns {string} Its path, the same with or without a trailing slash.
 */
function pagePath({ pathname }) {
  return pathname.replace(/\/+$/, "");
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - An item or one of its variants.
 * @returns {string[]} The paths of its own and its offers' addresses.
 */
function itemPaths(reader, item) {
  return [item.url, ...reader.objects(item.offers).map(({ url }) => url)]
    .flat()
    .map(url => URL.parse(reader.resolveUrl(url) ?? ""))
    .filter(Boolean)
    .map(pagePath);
}

/**
 * @param {?object|string} declared - An item, the meta tags or the canonical
 *   address.
 * @returns {string} What tells it from others, the same after its price,
 *   stock or ratings change.
 */
function identity(declared) {
  return JSON.stringify(declared, (key, value) =>
    CHANGING_PROPERTIES.has(key) ? undefined : value
  );
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} product
 * @returns {{soldOutSizeCount?: number, soldOutSizes?: string}} The sizes of
 *   the color shown that are sold out, like "S or L", when they're at least
 *   half of them but not all, so the user's is likely gone. Nothing when the
 *   page shows several colors, since which one is selected isn't declared.
 */
function sizeFacts(reader, product) {
  const colors = new Set();
  /** @type {Map<?string, boolean>} */
  const soldOutBySize = new Map();
  for (const variant of reader.objects(product.hasVariant)) {
    colors.add(reader.text(variant.color));
    const size =
      reader.text(variant.size) ??
      reader.text(reader.objects(variant.size)[0]?.name);
    soldOutBySize.set(
      SIZE_NAME.test(size ?? "") ? size : null,
      allSoldOut(reader, reader.objects(variant.offers)) &&
        (soldOutBySize.get(size) ?? true)
    );
  }
  const soldOut = [...soldOutBySize.keys()].filter(size =>
    soldOutBySize.get(size)
  );
  if (
    colors.size != 1 ||
    soldOutBySize.has(null) ||
    soldOut.length < soldOutBySize.size / 2 ||
    soldOut.length == soldOutBySize.size
  ) {
    return {};
  }
  return {
    soldOutSizeCount: soldOut.length,
    soldOutSizes: new Intl.ListFormat(Services.locale.appLocale, {
      type: "disjunction",
    }).format(soldOut),
  };
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - An item the page declares.
 * @param {URL[]} pageUrls - The page's address and its canonical one.
 * @returns {?boolean} Whether the item's own or its offers' addresses lead to
 *   this page, or null when it gives none on this site. They all lead elsewhere
 *   when it's from the page before, on a site that changes pages without loading
 *   them.
 */
export function isOnPage(reader, item, pageUrls) {
  const urls = [item.url, ...reader.objects(item.offers).map(({ url }) => url)]
    .flat()
    .map(url => URL.parse(reader.resolveUrl(url) ?? ""))
    .filter(url => url && pageUrls.some(({ origin }) => origin == url.origin));
  return urls.length
    ? urls.some(url =>
        pageUrls.some(pageUrl => pagePath(pageUrl) == pagePath(url))
      )
    : null;
}

/**
 * @param {StructuredMetadataReader} reader
 * @param {object} item - An item the page declares.
 * @param {URL[]} pageUrls - The page's address, then its canonical one, which
 *   can be another color's.
 * @returns {object[]} Its variants without those that have a page of their own,
 *   like other colors.
 */
export function pageVariants(reader, item, pageUrls) {
  // By path, since a mobile site can give the addresses of the desktop one.
  const variants = reader
    .objects(item.hasVariant)
    .map(variant => ({ paths: itemPaths(reader, variant), variant }));
  const here = pageUrls
    .map(pagePath)
    .find(path => variants.some(({ paths }) => paths.includes(path)));
  return variants
    .filter(({ paths }) => !paths.length || paths.includes(here))
    .map(({ variant }) => variant);
}

/**
 * @typedef {object} PageKind
 * @property {(
 *   reader: StructuredMetadataReader,
 *   item: object,
 *   page: string,
 *   beside: (...types: string[]) => object[]
 * ) => object} [facts] - What the page declares about that item, checked
 *   and parsed. beside gets the page's other item of those types, when it
 *   declares just one more.
 * @property {string} [mainType] - The one of its types that stands for a page
 *   declaring several, like a listing beside the home it's for.
 * @property {string[]} [ogTypes] - Open Graph types that make a page this
 *   kind when it declares no item of it, like product or profile.
 * @property {boolean} [place] - Whether it's a business, which guides declare
 *   only in their review, and its own site on all its pages.
 * @property {string[]} types - Types of the one item a page of the kind is
 *   about.
 */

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
const HOME_TYPES = [
  "Apartment",
  "ApartmentComplex",
  "House",
  "RealEstateListing",
  "Residence",
  "SingleFamilyResidence",
];
const RESTAURANT_TYPES = [
  "BarOrPub",
  "CafeOrCoffeeShop",
  "FastFoodRestaurant",
  "FoodEstablishment",
  "Restaurant",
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
 * Prefer the most specific kind with a single top-level item. A page can
 * describe the same item under several types, or a part of it beside it:
 * - trips, stays, homes, events, books and courses come before products, which
 *   pages selling them often declare too;
 * - homes come before events, like an open house;
 * - movies come after products, for shops selling them;
 * - restaurants come last, since their sites can declare them on every page.
 *
 * @type {Record<string, PageKind>}
 */
export const PAGE_KINDS = {
  recipe: {
    facts: (reader, recipe, page) => ({
      minutes: minutes(reader.text(recipe.totalTime)),
      servings:
        +/^(?:serves )?(\d+)(?: (?:people|portions?|servings?))?$/i.exec(
          reader.text(recipe.recipeYield)
        )?.[1] || null,
      // Jumping to an ingredient finds the recipe when its steps have no
      // anchor, and does nothing when the page doesn't show the text.
      steps:
        stepsAnchor(reader, recipe.recipeInstructions, page) ??
        ingredient(reader, recipe),
    }),
    types: ["Recipe"],
  },
  "how-to": {
    facts: (reader, howTo, page) => ({
      stepCount: stepCount(reader, howTo.step),
      steps: stepsAnchor(reader, howTo.step, page),
    }),
    types: ["HowTo"],
  },
  trip: {
    facts: (reader, trip) => ({
      ...offerFacts(reader, trip),
      stops: stepCount(reader, trip.itinerary),
    }),
    types: ["TouristTrip", "Trip"],
  },
  stay: {
    types: STAY_TYPES,
  },
  home: {
    facts: (reader, listing, _page, beside) => {
      // The listing has the price, and the home beside it the rest.
      const parts = [
        listing,
        ...beside("Product"),
        ...beside(...HOME_TYPES.filter(type => type != "RealEstateListing")),
      ];
      const first = read => parts.map(read).find(Boolean) ?? null;
      const address = key =>
        first(part =>
          shortName(reader.text(reader.objects(part.address)[0]?.[key]))
        );
      return {
        baths: first(part => +reader.text(part.numberOfBathroomsTotal)),
        beds: first(part => +reader.text(part.numberOfBedrooms)),
        city: address("addressLocality"),
        line: address("streetAddress"),
        price: first(part => offerFacts(reader, part).price),
        soldOut: !!first(part => offerFacts(reader, part).soldOut),
      };
    },
    mainType: "RealEstateListing",
    types: HOME_TYPES,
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
        venue: shortName(reader.text(reader.objects(event.location)[0]?.name)),
      };
    },
    types: EVENT_TYPES,
  },
  job: {
    facts: (reader, job) => ({
      org: shortName(
        reader.text(reader.objects(job.hiringOrganization)[0]?.name)
      ),
    }),
    types: ["JobPosting"],
  },
  software: {
    facts: (reader, app) => {
      const version = reader.text(app.softwareVersion);
      return {
        os: supportedPlatform(reader, app),
        version: /^[\w.-]{1,15}$/.test(version ?? "") ? version : null,
      };
    },
    types: SOFTWARE_TYPES,
  },
  book: {
    facts: (reader, book, _page, beside) => ({
      ...soldAsProductFacts(reader, book, beside),
      by:
        personName(reader, book.author) ??
        shortName(reader.metaValues("book:author")[0]),
      line: itemTitle(reader, book),
      pages: +reader.text(book.numberOfPages) || null,
    }),
    ogTypes: ["book", "books"],
    types: ["Book"],
  },
  course: {
    facts: (reader, course, _page, beside) => ({
      ...soldAsProductFacts(reader, course, beside),
      by: personName(reader, course.provider),
      level: shortName(reader.text(course.educationalLevel)),
      line: itemTitle(reader, course),
      minutes: minutes(
        reader.text(
          reader.objects(course.hasCourseInstance)[0]?.courseWorkload
        ) ?? reader.text(course.timeRequired)
      ),
    }),
    types: ["Course"],
  },
  product: {
    facts: (reader, product) => ({
      ...offerFacts(reader, product),
      ...productNames(reader, product),
      ...sizeFacts(reader, product),
    }),
    ogTypes: ["product"],
    types: ["Product", "ProductGroup"],
  },
  live: {
    types: ["LiveBlogPosting"],
  },
  profile: {
    ogTypes: ["profile"],
    types: ["ProfilePage"],
  },
  movie: {
    facts: (reader, movie) => ({
      // A series lists the directors of its episodes.
      by: personName(
        reader,
        [movie["@type"]]
          .flat()
          .some(type => lazy.schemaOrgName(String(type)) == "TVSeries")
          ? movie.creator
          : movie.director
      ),
      genre: shortName(reader.text(movie.genre)),
      line: itemTitle(reader, movie),
      minutes: minutes(reader.text(movie.duration)),
      year: yearOf(
        reader.text(movie.datePublished) ?? reader.text(movie.dateCreated)
      ),
    }),
    ogTypes: ["video.movie", "video.tv_show"],
    types: ["Movie", "TVSeries"],
  },
  restaurant: {
    facts: (reader, restaurant) => {
      const range = reader.text(restaurant.priceRange);
      return {
        city: shortName(
          reader.text(reader.objects(restaurant.address)[0]?.addressLocality)
        ),
        cuisine: shortName(
          reader.text(restaurant.servesCuisine)?.split(",")[0]
        ),
        line: itemTitle(reader, restaurant),
        priceRange: /^[\p{Sc}\d][\p{Sc}\d .,–-]{0,14}$/u.test(range ?? "")
          ? range
          : null,
      };
    },
    place: true,
    types: RESTAURANT_TYPES,
  },
};

/**
 * A page's kind and the facts its kind reads. Labels built from them say only
 * what the toolbar's strings say, except a few short names.
 *
 * @typedef {object} PageInfo
 * @property {?number} [baths] - How many bathrooms a home has.
 * @property {?number} [beds] - How many bedrooms a home has.
 * @property {?string} [brand] - A product's brand, or else its site's name.
 * @property {?string} [by] - Who made a book, course or movie.
 * @property {?string} [city] - Where a home or restaurant is.
 * @property {?string} [cuisine] - What a restaurant serves.
 * @property {boolean} [evening] - Whether an event starts in the evening.
 * @property {?string} [genre] - A movie's genre.
 * @property {?string} kind - A key of PAGE_KINDS.
 * @property {?string} [level] - Who a course is for, like beginners.
 * @property {?string} [line] - A product name's first word after its brand, a
 *   home's street address, or the title of anything else.
 * @property {?number} [minutes] - How long a recipe, movie or course takes.
 * @property {?string} [org] - Who a job is at.
 * @property {?string} [os] - This device's platform, if an app runs there.
 * @property {?number} [pages] - How many pages a book has.
 * @property {?Price} [price] - What it costs.
 * @property {?string} [priceRange] - A restaurant's, like "$$".
 * @property {?number} [servings] - How many a recipe serves.
 * @property {boolean} [soldOut] - Whether every offer is sold out.
 * @property {number} [soldOutSizeCount] - How many sizes are sold out.
 * @property {string} [soldOutSizes] - Those sizes, like "S or L".
 * @property {number} [stepCount] - How many steps a how-to has.
 * @property {string} [steps] - #id of the first step, or text to jump to.
 * @property {number} [stops] - How many stops a trip's itinerary has.
 * @property {boolean} [upcoming] - Whether an event is still to come.
 * @property {?string} [venue] - Where an event happens.
 * @property {?string} [version] - An app's version.
 * @property {?number} [year] - When a movie came out.
 */

/**
 * @param {StructuredMetadata} metadata - From the page, so untrusted.
 * @param {string} page - The page's URL without its fragment, from the parent
 *   rather than from what the page says.
 * @param {Map<string, string[]>} [declaredOn] - The paths of the page each
 *   item, the meta tags and the canonical address were first declared on in
 *   this document, by identity, updated here. The same ones on another path
 *   are left over from the page before, unless the item or a variant, like
 *   another color, gives this page's address.
 * @returns {?PageInfo} What the page declares it is about. Only a single
 *   top-level item of a kind counts. This excludes product variants, a trip's
 *   days, a paywall's subscription, lists of several items of one kind and
 *   anything on a page of search results.
 *   Null when what it declares is about another page instead, so out of
 *   date.
 */
export function declaredInfo(metadata, page, declaredOn = new Map()) {
  const reader = new lazy.StructuredMetadataReader(metadata);
  const pageUrls = [page, metadata.canonicalUrl]
    .map(url => URL.parse(url ?? ""))
    .filter(Boolean);
  const path = pagePath(URL.parse(page));
  const isLeftover = declared =>
    !(declaredOn.get(identity(declared)) ?? [path]).includes(path);
  // A site can change to the page's canonical address after declaring it. Some
  // give all their pages the home page's.
  const paths = isLeftover(metadata.canonicalUrl)
    ? [path]
    : [path, ...pageUrls.slice(1).map(pagePath).filter(Boolean)];
  const remember = declared => {
    const id = identity(declared);
    if (!declaredOn.get(id)?.includes(path)) {
      declaredOn.set(id, paths);
    }
  };
  if (!isLeftover(metadata.canonicalUrl)) {
    remember(metadata.canonicalUrl);
  }
  const isHere = item =>
    [item, ...reader.objects(item.hasVariant)].some(entry =>
      itemPaths(reader, entry).includes(path)
    );
  const oldTags = isLeftover(metadata.metaTags);
  if (!oldTags) {
    remember(metadata.metaTags);
  }
  let outOfDate = false;
  const isTopLevel = item => reader.depthOf(item) == 0;
  const isElsewhere = item =>
    (isLeftover(item) && !isHere(item)) ||
    isOnPage(reader, item, pageUrls) === false;
  const besideItem =
    main =>
    (...types) => {
      const others = new Map(
        reader
          .findItems(...types)
          .filter(
            item => item != main && isTopLevel(item) && !isElsewhere(item)
          )
          .map(item => [identity(item), item])
      );
      others.values().forEach(remember);
      return others.size == 1 ? [...others.values()] : [];
    };
  // Some search results declare one product, for the rating of all of them.
  const results = reader
    .findItems("SearchResultsPage")
    .filter(item => isTopLevel(item) && !isElsewhere(item));
  results.forEach(remember);
  for (const [kind, { facts, mainType, place, types }] of Object.entries(
    PAGE_KINDS
  )) {
    const found = reader.findItems(...types);
    let topItems = found.filter(isTopLevel);
    if (mainType) {
      const main = reader.findItems(mainType).filter(isTopLevel);
      topItems = main.length ? main : topItems;
    }
    if (place && !topItems.length) {
      const reviews = reader.findItems("Review").filter(isTopLevel);
      topItems =
        reviews.length == 1
          ? reader
              .objects(reviews[0].itemReviewed)
              .filter(item => found.includes(item))
          : [];
    }
    const items = topItems.filter(item => {
      const elsewhere = isElsewhere(item);
      // A business's site can describe it on all its pages.
      outOfDate ||= elsewhere && (!place || isLeftover(item));
      return !elsewhere;
    });
    if (items.length == 1) {
      remember(items[0]);
      if (results.length) {
        continue;
      }
      const variants = pageVariants(reader, items[0], pageUrls);
      return {
        kind,
        ...facts?.(
          reader,
          variants.length ? { ...items[0], hasVariant: variants } : items[0],
          page,
          besideItem(items[0])
        ),
      };
    }
  }
  if (outOfDate) {
    return null;
  }
  const ogType = reader.metaValues("og:type")[0] ?? "";
  // Its subtypes count, so product.item is a product.
  const kind = Object.keys(PAGE_KINDS).find(name =>
    PAGE_KINDS[name].ogTypes?.some(type => `${ogType}.`.startsWith(`${type}.`))
  );
  if (!kind) {
    return { kind: null };
  }
  if (oldTags) {
    return null;
  }
  if (results.length) {
    return { kind: null };
  }
  return { kind, ...PAGE_KINDS[kind].facts?.(reader, {}, page, besideItem()) };
}

/**
 * @param {StructuredMetadata} metadata - From a page of no kind.
 * @param {string} page - As for declaredInfo.
 * @param {Map<string, string[]>} declaredOn - As declaredInfo left it.
 * @returns {StructuredMetadata} It without what's about the page before.
 */
export function withoutLeftovers(metadata, page, declaredOn) {
  const ownTags = declaredOn
    .get(identity(metadata.metaTags))
    .includes(pagePath(URL.parse(page)));
  return {
    ...metadata,
    jsonLd: [],
    metaTags: ownTags ? metadata.metaTags : [],
  };
}
