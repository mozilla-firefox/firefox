/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * A generated surface before hydration.
 *
 * @typedef {import("../../models/aitab/AITabValidation.sys.mjs").A2UISurface} A2UISurface
 */

/**
 * A component with its catalog properties.
 *
 * @typedef {import("../../models/aitab/AITabValidation.sys.mjs").A2UIComponent &
 *   import("../../models/aitab/AITabValidation.sys.mjs").A2UIComponentProps} AITabComponent
 */

/**
 * A Smart Page prepared for rendering.
 *
 * @typedef {object} HydratedAITabData
 * @property {string} component - Root component type.
 * @property {AITabComponent[]} children - Hydrated header and content components.
 */

import {
  componentTypeName,
  httpUrl,
} from "chrome://browser/content/aiwindow/modules/AITabUtils.mjs";

const IMAGE_POLICY = Object.freeze({
  // Keep each available image, even when sibling items have no image.
  INDEPENDENT: "independent",
  // Show images only when every rendered item in this instance has one.
  ALL_OR_NONE: "all-or-none",
});

const IMAGE_POLICIES = Object.freeze({
  TextBlock: { policy: IMAGE_POLICY.INDEPENDENT },
  RankedTable: { policy: IMAGE_POLICY.ALL_OR_NONE, collection: "rows" },
  // A timeline also never shows the same image against two entries.
  Timeline: {
    policy: IMAGE_POLICY.ALL_OR_NONE,
    collection: "items",
    distinct: true,
  },
  Highlights: { policy: IMAGE_POLICY.ALL_OR_NONE, collection: "items" },
});

/**
 * @param {HydratedAITabData} page - Hydrated page with resolved image bindings.
 * @returns {Set<string>} Original image URLs selected for the page.
 */
export function getImageUrls(page) {
  const urls = page.children.flatMap(child => {
    const collection = IMAGE_POLICIES[child.component]?.collection;
    const items = collection ? child[collection] : [child];
    return items.map(item => item?.image?.src);
  });
  return new Set(urls.filter(Boolean));
}

/**
 * Parses A2UI JSON objects to prepare for rendering
 */
export class A2UI {
  #components;
  #conversions = [];
  #dataModel;
  #hydrators;
  #surface;

  /**
   * @param {A2UISurface} a2ui - Generated surface to hydrate.
   */
  constructor(a2ui) {
    this.#surface = structuredClone(a2ui);

    this.#hydrators = new Map();
    this.#hydrators.set("Highlights", this.#hydrateHighlights.bind(this));
    this.#hydrators.set("SourceLinks", this.#hydrateSourceLinks.bind(this));
    this.#hydrators.set("TextBlock", this.#hydrateTextBlock.bind(this));
    this.#hydrators.set("RankedTable", this.#hydrateRankedTable.bind(this));
    this.#hydrators.set("Cards", this.#hydrateCards.bind(this));
    this.#hydrators.set("Timeline", this.#hydrateTimeline.bind(this));
    this.#hydrators.set("List", this.#hydrateList.bind(this));
  }

  /**
   * Iterates the A2UI JSON and prepares for rendering
   *
   * @returns {HydratedAITabData} Page with hydrated child components.
   */
  toUI() {
    const surface = structuredClone(this.#surface);
    this.#dataModel = surface.dataModel;
    this.#conversions = [];
    this.#components = new Map();
    surface.components.forEach(component => {
      this.#components.set(component.id, component);
    });

    const root = this.#components.get("root");
    if (!root) {
      return {
        component: "Page",
        children: [],
      };
    }

    const page = {
      component: root.component,
      children: [],
    };

    this.#getHeader(root, page);
    this.#getChildren(root, page);
    this.#removeRepeatedTextBlockImages(page);

    return page;
  }

  /**
   * Replaces source images with local thumbnails and drops images without one.
   *
   * @param {HydratedAITabData} page - Render copy to update with local sources.
   * @param {Map<string, string>} thumbnails - Cached thumbnails by original URL.
   */
  replaceImagesWithThumbnails(page, thumbnails) {
    const useThumbnail = item => {
      if (!item?.image) {
        return item;
      }
      const { image, ...rest } = item;
      const src = thumbnails.get(image.src);
      return src ? { ...rest, image: { ...image, src } } : rest;
    };

    page.children = page.children.map(child => {
      const collection = IMAGE_POLICIES[child.component]?.collection;
      if (!collection) {
        return useThumbnail(child);
      }
      return this.#applyImagePolicy({
        ...child,
        [collection]: child[collection].map(useThumbnail),
      });
    });
  }

  /**
   * Keeps each image only on the first TextBlock that shows it.
   *
   * @param {HydratedAITabData} page - Updated in place.
   */
  #removeRepeatedTextBlockImages(page) {
    const seen = new Set();
    for (const child of page.children) {
      if (child.component != "TextBlock" || !child.image) {
        continue;
      }
      if (seen.has(child.image.src)) {
        delete child.image;
      } else {
        seen.add(child.image.src);
      }
    }
  }

  #hydrateList(component, dataModel = undefined) {
    if (component.title) {
      component.title = this.#resolveValue(component.title, "", dataModel);
    }

    if (component.description) {
      component.description = this.#resolveValue(
        component.description,
        "",
        dataModel
      );
    }

    component.groups = this.#resolveArray(component.groups, [], dataModel);

    // A single list sits beside its title rather than below it.
    // components_used in creation telemetry still reports the model's
    // layout, and components_converted reports the change.
    const groups = component.groups.filter(group => group?.items?.length);
    if (groups.length == 1 && !component.description) {
      component.layout = "row";
    }

    return component;
  }

  #hydrateTimeline(component, dataModel = undefined) {
    if (component.title) {
      component.title = this.#resolveValue(component.title, "", dataModel);
    }

    if (component.description) {
      component.description = this.#resolveValue(
        component.description,
        "",
        dataModel
      );
    }

    component.items = this.#resolveArray(component.items, [], dataModel);

    return component;
  }

  #hydrateCards(component, dataModel = undefined) {
    if (component.title) {
      component.title = this.#resolveValue(component.title, "", dataModel);
    }

    component.items = this.#resolveArray(component.items, [], dataModel);

    return component;
  }

  #hydrateRankedTable(component, dataModel = undefined) {
    if (component.title) {
      component.title = this.#resolveValue(component.title, "", dataModel);
    }

    if (component.description) {
      component.description = this.#resolveValue(
        component.description,
        "",
        dataModel
      );
    }

    component.rows = this.#resolveArray(component.rows, [], dataModel);

    return component;
  }

  #hydrateTextBlock(component, dataModel = undefined) {
    if (component.lead) {
      component.lead = this.#resolveValue(component.lead, "", dataModel);
    }

    if (component.paragraphs) {
      component.paragraphs = this.#resolveArray(
        component.paragraphs,
        [],
        dataModel
      );
    }

    if (component.image) {
      component.image = this.#resolveValue(
        component.image,
        undefined,
        dataModel
      );
    }

    return component;
  }

  #hydrateHighlights(component, dataModel = undefined) {
    component.title = component.title
      ? this.#resolveValue(component.title, "", dataModel)
      : undefined;

    component.items = this.#resolveArray(
      component.items,
      [],
      dataModel,
      highlightItem => this.#hydrateHighlightItem(highlightItem, dataModel)
    );

    return component;
  }

  #getHeader(root, page) {
    if (!root.header || !this.#components.has(root.header)) {
      return;
    }

    const header = this.#components.get(root.header);

    if (header.eyebrow) {
      header.eyebrow = this.#resolveValue(header.eyebrow, "");
    }

    if (header.title) {
      header.title = this.#resolveValue(header.title, "");
    }

    if (header.subhead) {
      header.subhead = this.#resolveValue(header.subhead, "");
    }

    if (header.references) {
      header.references = this.#hydrateSourceLinks(header.references);
    }

    page.children.push(header);
  }

  #hydrateSourceLinks(sourceLinks, dataModel = undefined) {
    if (sourceLinks.title) {
      sourceLinks.title = this.#resolveValue(sourceLinks.title, "", dataModel);
    }

    if (sourceLinks.items) {
      sourceLinks.items = this.#resolveArray(sourceLinks.items, [], dataModel);
    }

    return sourceLinks;
  }

  #getChildren(root, page) {
    if (!root.children) {
      return;
    }

    if (Array.isArray(root.children)) {
      for (const child of root.children) {
        if (!this.#components.has(child)) {
          continue;
        }

        const component = structuredClone(this.#components.get(child));
        this.#pushChild(page, component);
      }

      return;
    }

    const { componentId, path } = root.children;
    if (
      typeof componentId !== "string" ||
      typeof path !== "string" ||
      !this.#components.has(componentId)
    ) {
      return;
    }

    const dataModels = this.#resolvePath(path, []);
    if (!Array.isArray(dataModels)) {
      return;
    }

    const template = this.#components.get(componentId);
    for (const dataModel of dataModels) {
      const component = structuredClone(template);
      this.#pushChild(page, component, dataModel);
    }
  }

  /**
   * The body blocks that render as a different component from the one the
   * model sent, for creation telemetry. Each entry is `sent>rendered`, with
   * the names that componentTypeName gives, in render order. A block that is
   * dropped is `sent>none`.
   *
   * @returns {string[]} For example ["Highlights>TextBlock"].
   */
  conversions() {
    this.toUI();
    return [...this.#conversions];
  }

  /**
   * Hydrates a body block and adds it to the page as the component it
   * renders as. Every body block goes through here, so conversions() reports
   * a new conversion in a hydrator or in #normalize without more telemetry
   * code.
   *
   * @param {HydratedAITabData} page
   * @param {AITabComponent} component - A body component as the model sent it.
   * @param {object} [dataModel] - The data a template instance binds to.
   */
  #pushChild(page, component, dataModel = undefined) {
    const sent = componentTypeName(component);
    const child = this.#normalize(this.#hydrateComponent(component, dataModel));
    const rendered = child ? componentTypeName(child) : "none";
    if (sent && sent != rendered) {
      this.#conversions.push(`${sent}>${rendered}`);
    }
    if (child) {
      page.children.push(child);
    }
  }

  #applyImagePolicy(component) {
    const {
      policy,
      collection: property,
      distinct,
    } = IMAGE_POLICIES[component?.component] ?? {};

    if (policy !== IMAGE_POLICY.ALL_OR_NONE) {
      return component;
    }

    const collection = component[property];

    if (!Array.isArray(collection)) {
      return component;
    }

    const items = collection.filter(Boolean);
    const sources = items
      .filter(item => item.image)
      .map(item => item.image.src);
    const hasMixedImages = !!sources.length && sources.length < items.length;
    const hasRepeatedImages =
      distinct && new Set(sources).size < sources.length;

    if (!hasMixedImages && !hasRepeatedImages) {
      return component;
    }

    return {
      ...component,
      [property]: this.#removeImages(collection),
    };
  }

  #removeImages(items) {
    return items.map(item => {
      if (!item) {
        return item;
      }

      const copy = { ...item };
      delete copy.image;
      return copy;
    });
  }

  /**
   * Converts a block that the model sent in a shape that does not render
   * well. Add each new normalization step here.
   *
   * @param {AITabComponent} component - A hydrated body component.
   * @returns {AITabComponent|null} The component to render, or null to drop it.
   */
  #normalize(component) {
    return this.#normalizeHighlights(this.#applyImagePolicy(component));
  }

  /**
   * Drops a Highlights block with no statements. A titled block where any
   * statement lacks a title or a body becomes a List, and a block with a
   * single statement, or without a title, becomes a TextBlock. The stored
   * surface is not changed, so the block keeps its id.
   *
   * The List sits beside its title. Each statement with a title and a body
   * becomes a group headed by its title, and the rest follow as one group
   * without a heading. A List renders only plain text, so the statements'
   * eyebrows and sources are dropped, and a block left with no text is
   * dropped.
   * Link-click telemetry reports the converted block as the component it
   * renders as, and creation telemetry reports the conversion in
   * components_converted.
   *
   * @param {AITabComponent} component - A hydrated body component.
   * @returns {AITabComponent|null} The component to render, or null to drop it.
   */
  #normalizeHighlights(component) {
    if (component?.component != "Highlights") {
      return component;
    }
    const items = (component.items ?? []).filter(Boolean);
    if (!items.length) {
      return null;
    }
    if (component.title && !items.every(item => item.title && item.body)) {
      return this.#highlightsToList(component, items);
    }
    if (items.length > 1 && component.title) {
      return component;
    }
    const references = items
      .flatMap(item => item.sources?.items ?? [])
      .filter(
        (source, index, all) =>
          httpUrl(source?.href) &&
          all.findIndex(other => other?.href == source.href) == index
      );
    if (items.length > 1) {
      // A TextBlock has one lead, so every statement becomes plain text.
      return {
        id: component.id,
        component: "TextBlock",
        lead: "",
        paragraphs: items
          .flatMap(item => [item.title, item.body])
          .filter(Boolean),
        references,
      };
    }
    const [item] = items;
    return {
      id: component.id,
      component: "TextBlock",
      lead: item.title || item.eyebrow || "",
      paragraphs: item.body ? [item.body] : [],
      references,
      ...(item.image ? { image: item.image } : {}),
    };
  }

  #highlightsToList(component, items) {
    const groups = [];
    const rest = [];
    for (const item of items) {
      if (item.title && item.body) {
        groups.push({ heading: item.title, items: [{ text: item.body }] });
      } else if (item.title || item.body) {
        rest.push({ text: item.title || item.body });
      }
    }
    if (rest.length) {
      groups.push({ items: rest });
    }
    if (!groups.length) {
      return null;
    }
    return {
      id: component.id,
      component: "List",
      title: component.title,
      groups,
      layout: "row",
    };
  }

  #hydrateComponent(component, dataModel = undefined) {
    const hydrator = this.#hydrators.get(component?.component);
    if (component && typeof hydrator === "function") {
      return hydrator(component, dataModel);
    }

    return component;
  }

  #resolveValue(target, defaultValue = undefined, dataModel = undefined) {
    if (!target) {
      return null;
    }

    if (
      typeof target === "object" &&
      !Array.isArray(target) &&
      typeof target.path === "string"
    ) {
      return this.#resolvePath(target.path, defaultValue, dataModel);
    }

    return target;
  }

  #resolveArray(
    target,
    defaultValue = [],
    dataModel = undefined,
    itemMapper = undefined
  ) {
    const value = this.#resolveValue(target, defaultValue, dataModel);
    if (!Array.isArray(value)) {
      return defaultValue;
    }

    return itemMapper
      ? value.map(item => (item ? itemMapper(item) : item))
      : value;
  }

  #hydrateHighlightItem(highlightItem, dataModel = undefined) {
    if (highlightItem.sources) {
      highlightItem.sources = this.#hydrateSourceLinks(
        highlightItem.sources,
        dataModel
      );
    }

    return highlightItem;
  }

  #resolvePath(path, defaultValue = undefined, dataModel = undefined) {
    const absolutePath = path.startsWith("/");
    if (!absolutePath && !dataModel) {
      return defaultValue;
    }

    let value = absolutePath ? this.#dataModel : dataModel;
    const fieldPath = path.split("/");
    if (absolutePath) {
      fieldPath.shift();
    }

    while (fieldPath.length) {
      if (value == null || typeof value !== "object") {
        return undefined;
      }

      let key = fieldPath.shift();
      key = key.replace(/~1/g, "/").replace(/~0/g, "~");

      value = value[key];
    }

    return value;
  }
}
