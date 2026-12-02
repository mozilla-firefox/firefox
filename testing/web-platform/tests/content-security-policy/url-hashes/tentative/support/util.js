// Url hashes allow a script by the hash of the URL string it's requested with,
// e.g. the value of the src attribute. Tests get the url hash source of a URL
// string from url_hash() and check reports with assert_url_hash_report(), so
// that the syntax is only in these two functions.

// How tests with variants deliver the policy: "header" or "metatag".
const test_type = location.search.substring(1);

// Returns the SHA-256 hash of the UTF-8 encoding of |url_string|.
async function sha256_of(url_string) {
  const data = new TextEncoder().encode(url_string);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data));
}

// Returns the url hash source which allows |url_string|.
async function url_hash(url_string) {
  const hash = await sha256_of(url_string);
  return `'url-sha256-${hash.toBase64({alphabet: "base64url"})}'`;
}

// A tag for template literals of policies, which waits for the url hash
// sources from url_hash() in them, e.g.
// policy`script-src ${url_hash("externalScript.js")}`.
async function policy(strings, ...values) {
  const sources = await Promise.all(values);
  return strings.reduce(
      (result, string, i) => result + sources[i - 1] + string);
}

// Checks that |violation|, i.e. a SecurityPolicyViolationEvent or the data
// copied from it, has the url hash which allows the script requested with
// |url|. The urlHash member is in standard base64 with padding.
async function assert_url_hash_report(violation, url) {
  assert_equals(violation.urlHash,
                `url-sha256-${(await sha256_of(url)).toBase64()}`);
}

// Returns the URL of the support document |file|, with |policy| delivered
// either in the response header (|test_type| "header") or in a meta tag
// (|test_type| "metatag"), and the additional query parameters |params|. The
// document is served by document.py, which adds the meta tag. For |file| in a
// subdirectory, e.g. "child_dir/iframe", the document.py there serves
// support/iframe.sub.html at a URL in the subdirectory.
function get_support_url(test_type, file, policy, params = {}) {
  const query = new URLSearchParams(params);
  if (test_type == "header") {
    query.set("pipe", `header(Content-Security-Policy,${policy})`);
  } else if (test_type == "metatag") {
    query.set("policy", policy);
  } else {
    throw new Error(`Unknown test type "${test_type}"`);
  }
  const dir = file.slice(0, file.lastIndexOf("/") + 1);
  query.set("file", file.slice(dir.length));
  return `support/${dir}document.py?${query}`;
}

// Loads |src| in an iframe and resolves with the first message the iframe
// posts: "SCRIPT_RAN", a violation from support/frame.js, or "LOAD_FAILED" if
// the script failed to load. If |expected| is "CSP_VIOLATION", "LOAD_FAILED" is
// skipped, as the violation may be reported after the failure.
function load_frame(t, src, {expected} = {}) {
  const frame = document.createElement('iframe');
  frame.src = src;
  t.add_cleanup(() => frame.remove());
  const result = new Promise(resolve => {
    window.onmessage = e => {
      if (e.source === frame.contentWindow &&
          !(expected == "CSP_VIOLATION" && e.data == "LOAD_FAILED")) {
        resolve(e.data);
      }
    };
  });
  document.body.appendChild(frame);
  return result;
}

// Checks that |result|, the message of a support document, is |expected|:
// "SCRIPT_RAN", or "CSP_VIOLATION" for a violation of |directive| by the script
// requested with |blocked_url|, by default the <script> element being tested,
// so that a test can't pass because something else was blocked.
function assert_result(result, expected,
                       {blocked_url, directive = "script-src-elem"} = {}) {
  const actual = typeof result == "string" ? result :
      `CSP_VIOLATION ${result.directive} ${result.blockedURI}`;
  if (expected == "CSP_VIOLATION") {
    blocked_url ??= result.scriptURL ?? "<the script being tested>";
    expected = `CSP_VIOLATION ${directive} ${blocked_url}`;
  }
  assert_equals(actual, expected);
}

// Returns |policy| with 'nonce-forinlinescript' added to its first directive,
// for the scripts of the support document.
function with_nonce(policy) {
  const [first, ...rest] = policy.split(";");
  return [`${first} 'nonce-forinlinescript'`, ...rest].join(";");
}

// Tests whether a script requested with |script_url|, e.g. the value of the
// src attribute, is allowed by the policy |csp|, a string or a promise of one,
// e.g. from policy``. 'nonce-forinlinescript' is added to its first directive,
// for the script of the support document. The policy is delivered as given by
// the variant of the test, see get_support_url(). Loads |script_url| in the
// support document |frame|, after inserting a <base> for |base_url| if given,
// and checks that it posts |expected|, see assert_result(), with |blocked_url|
// if the blocked script isn't the one requested with |script_url|. Violations
// of |ignored_violation_directive|, e.g. "base-uri" for a <base> it blocks,
// aren't the result.
function url_string_test({name, csp, script_url, expected, frame = "iframe",
                          blocked_url, base_url,
                          ignored_violation_directive = ""}) {
  promise_test(async t => {
    const params = [["script_url", script_url],
                    ["ignored_violation_directive",
                     ignored_violation_directive]];
    if (base_url) {
      params.push(["base_url", base_url]);
    }

    const result = await load_frame(t, get_support_url(test_type, frame,
        with_nonce(await csp), params));
    assert_result(result, expected, {blocked_url});
  }, name);
}

// The support scripts which import the URL string given in their script_url
// parameter, for each way of importing it (|imported_with| below).
const IMPORTERS = {
  importScripts: "import_scripts_worker.js",
};

// Returns the absolute URL of the support script which imports |url_string|
// with |imported_with|, with the additional query parameters |params|.
function get_importer_url(imported_with, url_string, params = {}) {
  if (!(imported_with in IMPORTERS)) {
    throw new Error(`Unknown way of importing "${imported_with}"`);
  }
  const query = new URLSearchParams({script_url: url_string, ...params});
  return new URL(`support/${IMPORTERS[imported_with]}?${query}`,
                 location.href).href;
}

// Returns |url_string| resolved against |base|, without its fragment, like the
// blocked URL of a violation.
function resolve_url(url_string, base) {
  const url = new URL(url_string, base);
  url.hash = '';
  return url.href;
}

// Tests whether a script requested with |script_url| for a |worker_type|
// ("dedicated", "shared" or "service") worker is allowed by the policy |csp|,
// like url_string_test(), and checks that the worker posts |expected|, see
// assert_result().
//
// Without |imported_with|, |script_url| is the URL of the worker's script, i.e.
// the URL passed to the Worker or SharedWorker constructor or to
// navigator.serviceWorker.register(), which is checked against the policy of
// the document. The worker is created in worker.sub.html, which has the
// policy. A blocked worker is a violation of worker-src, which the document
// reports.
//
// With |imported_with| "importScripts", the worker's script imports
// |script_url| with importScripts() instead, which is checked against the
// policy of the worker, delivered with its script, and reported by the worker.
// The policy of the document doesn't apply, so the worker is created by this
// document, which has none. This needs support/create_worker.js. A worker's
// own policy can only be delivered in a header, so these tests only run in the
// ?header variant.
function url_string_worker_test({name, worker_type, csp, script_url, expected,
                                 imported_with}) {
  if (imported_with) {
    if (test_type != "header") {
      return;
    }
    promise_test(async t => {
      const importer = get_importer_url(imported_with, script_url, {
        pipe: `header(Content-Security-Policy,${await csp})`,
      });
      if (worker_type == "service") {
        // Unregisters the service worker also if it doesn't reply, e.g. if the
        // import fails without the violation which is expected.
        t.add_cleanup(async () => {
          const registration =
              await navigator.serviceWorker.getRegistration(importer);
          await registration?.unregister();
        });
      }
      // The URL of the worker's script is unique to the test, so a shared
      // worker from another test isn't reused, also without a name.
      const result = await create_worker(worker_type, importer,
                                         {reply: true, expected});
      assert_result(result, expected,
                    {blocked_url: resolve_url(script_url, importer)});
    }, name);
    return;
  }

  promise_test(async t => {
    const result = await load_frame(t, get_support_url(test_type, "worker",
        with_nonce(await csp), {worker_type, script_url}),
        {expected});
    assert_result(result, expected, {directive: "worker-src"});
  }, name);
}
