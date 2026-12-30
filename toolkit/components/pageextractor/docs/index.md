(pageextractor-index)=

# Page Extractor

Page Extractor reads the useful content from a web page and hands it to other
Firefox features as text, links, optional canvas images, and page metadata. AI
features such as Smart Window use it to access the page the user is viewing.

Web pages mix their main content with navigation, layout markup, frames, PDF
viewers, and canvases. Page Extractor handles these cases in one place. It
reads the rendered DOM, runs Reader Mode to remove boilerplate, extracts PDF
text, and applies limited site-specific handling.

The code lives in `toolkit/components/pageextractor`. File bugs under
[Core :: Machine Learning: On Device](https://bugzilla.mozilla.org/enter_bug.cgi?product=Core&component=Machine%20Learning%3A%20On%20Device).
The meta bug is [bug 1990609](https://bugzilla.mozilla.org/show_bug.cgi?id=1990609).

## How extraction fits together

You can extract the current tab or load a URL in a hidden browser. The parent
actor coordinates the request and the child actor reads content from the page.
Site-specific extraction can run alongside the general DOM path.

```{mermaid}
flowchart TD
    feature(["Firefox feature"])
    tab["Use the open tab"]
    hidden["Load a URL in a<br/>hidden browser"]
    parent["Choose extraction path"]
    pdf["Read PDF text"]
    child["Select page or<br/>Reader Mode content"]
    dom["Read DOM content<br/>Text, links and canvases"]
    site["Site-specific extraction<br/>Optional, in parallel"]
    assemble["Assemble text, links<br/>and canvas snapshots"]
    result(["ExtractionResult"])

    feature -->|Open tab| tab
    feature -->|URL| hidden
    tab --> parent
    hidden --> parent
    parent -->|PDF| pdf
    parent -->|Web page| child
    child --> dom
    child -.-> site
    dom --> assemble
    site -.-> assemble
    pdf --> result
    assemble --> result
```

Page Extractor is a `JSWindowActor` pair. The parent actor is the entry point
for callers and handles privileged work, including hidden browsers and PDF
extraction. The child actor waits for page readiness, chooses an extraction
strategy, and reads the page.

The extractor picks a strategy from the document and the request. PDFs use the
PDF viewer's text. Reader Mode simplifies suitable articles, unless it leaves out
the page's main element or its beginning. The main element is then read from the
live DOM. Other pages use the live DOM. A few sites get extra handling where a
general DOM walk produces poor output. Keep your caller independent of the chosen
strategy, and handle an empty or unavailable result.

## Extract from an existing tab

In privileged Firefox code, get the actor from the tab's current window global
and call `getText`:

```javascript
const browser = gBrowser.selectedBrowser;
const actor = browser.browsingContext.currentWindowGlobal.getActor("PageExtractor");
const result = await actor.getText({
  sufficientLength: 4000,
  removeBoilerplate: true,
  sourceUrl: browser.currentURI.spec,
});
```

`getText` waits until the page is ready enough for extraction. It does not wait
for every network request or later dynamic update. It can return `null`, a
result with empty text, or reject if loading or extraction fails. A navigation
can replace the page while your request is pending, so handle all of these
outcomes.

The type definitions in the component list the options and result fields.
Options can request Reader Mode cleanup, viewport-only extraction, simple text,
early stopping, or canvas capture.

## Read the page's own metadata

`getStructuredMetadata` returns the metadata a page declares about itself,
separate from its text:

- `documentUrl`: the address of the document, or null when it is not http(s)
  or is too long. It is the only URL in the result that the page does not
  choose, so key on it.
- `baseUrl`: the URL that relative URLs resolve against, or null when it is
  not http(s) or is too long. A page sets it with `<base>`, so it can point
  at another site.
- `title`, `canonicalUrl` and `language`: the `<title>`, the resolved
  `<link rel="canonical">` when it is http(s), and the root element's `lang`
  as a normalized language tag. The canonical URL is the page's claim and can
  name another site.
- `metaTags`: description, keywords, author and robots tags, plus Open Graph
  and Twitter Card tags, in document order.
- `jsonLd`: each valid JSON-LD block, parsed. The extractor does not expand
  terms or fetch remote contexts.

Repeats and conflicts stay: an HTML description and an Open Graph description
come back separately, and so do two blocks that describe the same `@id`. The
extractor does not read Microdata or RDFa.

The result is bounded, so a hostile page cannot make it large, and `truncated`
is true when a limit left something out. A value missing from a truncated
result may still be on the page. A value over a limit is dropped, not cut,
because a cut URL still parses as a different URL. The bounds are for safety
and are not sized for a prompt, so a feature that gives the result to a model
sets its own budget. If extraction fails, `getStructuredMetadata` rejects.

### Build a feature on it

`StructuredMetadataReader.sys.mjs` gives a feature the tools to read the
result:

```js
const reader = new StructuredMetadataReader(
  await pageExtractor.getStructuredMetadata()
);
for (const event of reader.findItems("Event", "MusicEvent", "SportsEvent")) {
  const place = reader.resolve(event.location);
  const link = reader.resolveUrl(event.url);
}
const [description] = reader.metaValues("og:description");
```

- `items` lists every typed JSON-LD item in document order, nested ones
  included. A reference to an item the page has is not listed again.
- `findItems` matches types written as terms (`Recipe`), compact IRIs
  (`schema:Recipe`) or IRIs, nested items included, such as an `ItemList`'s
  events. It does not infer schema.org subtypes, so list the ones your feature
  handles.
- `depthOf(item)` counts the typed items an item sits inside, such as a
  product group's variants at 1. A page's `mainEntity` is as deep as the page.
- `resolve` follows a `{ "@id" }` reference to the item it names elsewhere on
  the page.
- `objects(value)` returns a property's items, whether the page wrote one, a
  list, or references.
- `text(value)` returns a property as text, whether the page wrote a string,
  a number or a `{ "@value" }` object. From a list it returns the first
  entry only.
- `schemaOrgName(name)`, exported next to the reader, strips the schema.org
  prefix from a type or an enumeration value like
  `https://schema.org/InStock`.
- `metaValues(name)` returns every value of a tag.
- `resolveUrl` turns a URL the page wrote into an absolute http(s) URL, or
  `null`. Pages write relative URLs and schemes like `javascript:`, so resolve
  a URL before you load or show it.

The reader does not pick the item a page is about, or which source wins when
its JSON-LD, Open Graph and HTML tags disagree. Those choices depend on the
pages a feature targets, so each feature makes its own.

#### Supported JSON-LD subset

Types match by term, compact IRI or IRI. `@id` references resolve by exact
string match. The reader does not support custom `@context` aliases, matching
relative to absolute `@id` values, or schema.org type inheritance. Grow the
subset only for a concrete consumer, with a fixture page in the tests, and not
for one site's quirks.

#### Example: read a product price

```js
const reader = new StructuredMetadataReader(
  await pageExtractor.getStructuredMetadata()
);
const [product] = reader.findItems("Product");
const price =
  reader
    .objects(product?.offers)
    .map(offer => reader.text(offer.price))
    .find(Boolean) ?? reader.metaValues("product:price:amount")[0];
```

Treat the values as untrusted hints. They can be long, missing, wrong, or
contradict the page's own content, so keep your feature working without them.

(pageextractor-hidden)=

## Extract in a hidden browser

`PageExtractorParent.getHeadlessExtractor` loads an HTTP or HTTPS URL in a
browser element the user does not see, then passes its actor to your callback.
The page runs JavaScript and makes network requests as usual. "Headless" here
means this hidden browser and has nothing to do with launching Firefox with
`--headless`.

```javascript
import { PageExtractorParent } from "resource://gre/actors/PageExtractorParent.sys.mjs";

const sourceUrl = "https://example.com/article";
const text = await PageExtractorParent.getHeadlessExtractor({
  urlString: sourceUrl,
  anonymousFetch: true,
  callback: async (actor, traceId) => {
    const result = await actor.getText(
      { sufficientLength: 4000, removeBoilerplate: true, sourceUrl },
      traceId
    );
    return result?.text ?? "";
  },
});
```

Do all work with the actor inside the callback and await it there. The helper
removes the hidden browser when the callback settles. Pass the callback's
`traceId` to `getText` so profiles and telemetry show loading and extraction as
one flow.

Hidden loads time out and restrict unexpected cross-host navigation. A site may
return a CAPTCHA, a challenge page, or different content from what a visible,
signed-in tab sees. Treat a successful extraction as untrusted text from the
host, and check separately that it holds the content you wanted.

### Anonymous mode

By default, hidden loads use the user's cookie jar. Setting `anonymousFetch`
suppresses cookies and HTTP authorization on requests and adds history, cache,
tracking-protection, and browser sandbox controls. It does not create an
isolated profile, hide the visit from the site, or block every form of page
storage. Anonymous loads require HTTPS except for loopback and local addresses.

You decide whether a URL is appropriate to fetch and apply any feature-specific
permission checks yourself.

## Privacy and security

Page Extractor has no PII detection, redaction, or masking. Extraction from a
tab can include logged-in content, account details, private messages, and text
the user cannot see on the page. Treat page content, links, and metadata as
untrusted input, and review where your feature stores or sends the result.

## Debugging

Set `browser.ml.logLevel` to `Debug` in `about:config` and open the Browser
Console. To investigate timing and failures across processes, capture a Firefox
profile and read the Page Extractor markers described in
[Observability](pageextractor-observability).

## Documentation

```{toctree}
:maxdepth: 1

observability
contributing
```

## See also

- [Firefox AI Runtime](/toolkit/components/ml/index.md), Firefox's inference
  platform.
- GeckoView exposes Page Extractor to Android through its own module in
  `mobile/shared`.
