"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);

function parse(header) {
  const parser = Cc["@mozilla.org/network/http-challenge-parser;1"].getService(
    Ci.nsIHttpChallengeParser
  );
  return parser.parseChallengeHeader(header).map(c => ({
    challenge: c.challenge,
    scheme: c.scheme,
    params: c.params.map(({ name, value }) => ({ name, value })),
  }));
}

add_task(async function test_single_basic_challenge() {
  Assert.deepEqual(parse('Basic realm="test"'), [
    {
      challenge: 'Basic realm="test"',
      scheme: "Basic",
      params: [{ name: "realm", value: "test" }],
    },
  ]);
});

add_task(async function test_single_challenge_no_params() {
  Assert.deepEqual(parse("Negotiate"), [
    { challenge: "Negotiate", scheme: "Negotiate", params: [] },
  ]);
});

add_task(async function test_multiple_challenges() {
  Assert.deepEqual(parse('Basic realm="foo", Digest realm="bar"'), [
    {
      challenge: 'Basic realm="foo"',
      scheme: "Basic",
      params: [{ name: "realm", value: "foo" }],
    },
    {
      challenge: 'Digest realm="bar"',
      scheme: "Digest",
      params: [{ name: "realm", value: "bar" }],
    },
  ]);
});

add_task(async function test_challenge_with_multiple_params() {
  Assert.deepEqual(parse('Basic realm="test", charset="UTF-8"'), [
    {
      challenge: 'Basic realm="test", charset="UTF-8"',
      scheme: "Basic",
      params: [
        { name: "realm", value: "test" },
        { name: "charset", value: "UTF-8" },
      ],
    },
  ]);
});

add_task(async function test_comma_inside_quotes() {
  const header =
    'Digest realm="example.org", qop="auth, auth-int", algorithm=SHA-256, stale=FALSE';
  Assert.deepEqual(parse(header), [
    {
      challenge: header,
      scheme: "Digest",
      params: [
        { name: "realm", value: "example.org" },
        { name: "qop", value: "auth, auth-int" },
        { name: "algorithm", value: "SHA-256" },
        { name: "stale", value: "FALSE" },
      ],
    },
  ]);
});

add_task(async function test_multiple_challenges_with_params() {
  Assert.deepEqual(
    parse('Scheme1 realm="foo", charset="UTF-8", Scheme2 realm="bar"'),
    [
      {
        challenge: 'Scheme1 realm="foo", charset="UTF-8"',
        scheme: "Scheme1",
        params: [
          { name: "realm", value: "foo" },
          { name: "charset", value: "UTF-8" },
        ],
      },
      {
        challenge: 'Scheme2 realm="bar"',
        scheme: "Scheme2",
        params: [{ name: "realm", value: "bar" }],
      },
    ]
  );
});

add_task(async function test_param_names_with_token_chars() {
  Assert.deepEqual(
    parse(
      'Bearer realm="x", error="invalid_token", x-error-description="expired", Basic realm="y"'
    ),
    [
      {
        challenge:
          'Bearer realm="x", error="invalid_token", x-error-description="expired"',
        scheme: "Bearer",
        params: [
          { name: "realm", value: "x" },
          { name: "error", value: "invalid_token" },
          { name: "x-error-description", value: "expired" },
        ],
      },
      {
        challenge: 'Basic realm="y"',
        scheme: "Basic",
        params: [{ name: "realm", value: "y" }],
      },
    ]
  );
});

add_task(async function test_escaped_quote_inside_quotes() {
  Assert.deepEqual(
    parse(String.raw`Basic realm="a \"b, c", Digest realm="x"`),
    [
      {
        challenge: String.raw`Basic realm="a \"b, c"`,
        scheme: "Basic",
        params: [{ name: "realm", value: `a "b, c` }],
      },
      {
        challenge: 'Digest realm="x"',
        scheme: "Digest",
        params: [{ name: "realm", value: "x" }],
      },
    ]
  );
});

add_task(async function test_escaped_backslash_inside_quotes() {
  Assert.deepEqual(parse(String.raw`Basic realm="a\\", charset="UTF-8"`), [
    {
      challenge: String.raw`Basic realm="a\\", charset="UTF-8"`,
      scheme: "Basic",
      params: [
        { name: "realm", value: "a\\" },
        { name: "charset", value: "UTF-8" },
      ],
    },
  ]);
});

add_task(async function test_single_quotes_are_not_quoting() {
  Assert.deepEqual(parse("Basic realm='test'"), [
    {
      challenge: "Basic realm='test'",
      scheme: "Basic",
      params: [{ name: "realm", value: "'test'" }],
    },
  ]);
});

add_task(async function test_newline_separates_challenges() {
  Assert.deepEqual(
    parse('Basic realm="foo", charset="UTF-8"\nDigest realm="bar"'),
    [
      {
        challenge: 'Basic realm="foo", charset="UTF-8"',
        scheme: "Basic",
        params: [
          { name: "realm", value: "foo" },
          { name: "charset", value: "UTF-8" },
        ],
      },
      {
        challenge: 'Digest realm="bar"',
        scheme: "Digest",
        params: [{ name: "realm", value: "bar" }],
      },
    ]
  );
});

add_task(async function test_obs_fold_header_from_network() {
  const server = new HttpServer();
  server.registerPathHandler("/", (metadata, response) => {
    response.seizePower();
    response.write("HTTP/1.1 401 Unauthorized\r\n");
    response.write("WWW-Authenticate: Digest\r\n");
    response.write('    realm="foo",\r\n');
    response.write('\tqop="auth, auth-int"\r\n');
    response.write('WWW-Authenticate: Basic realm="bar"\r\n');
    response.write("Content-Length: 0\r\n");
    response.write("\r\n");
    response.finish();
  });
  server.start(-1);
  registerCleanupFunction(async () => {
    await new Promise(resolve => server.stop(resolve));
  });

  const chan = NetUtil.newChannel({
    uri: `http://localhost:${server.identity.primaryPort}/`,
    loadUsingSystemPrincipal: true,
  }).QueryInterface(Ci.nsIHttpChannel);
  await new Promise(resolve => {
    chan.asyncOpen(new ChannelListener(resolve));
  });

  Assert.deepEqual(parse(chan.getResponseHeader("WWW-Authenticate")), [
    {
      challenge: 'Digest    realm="foo",\tqop="auth, auth-int"',
      scheme: "Digest",
      params: [
        { name: "realm", value: "foo" },
        { name: "qop", value: "auth, auth-int" },
      ],
    },
    {
      challenge: 'Basic realm="bar"',
      scheme: "Basic",
      params: [{ name: "realm", value: "bar" }],
    },
  ]);
});

add_task(async function test_token68_is_not_a_param() {
  for (const challenge of [
    "Negotiate YIIB",
    "Negotiate YII/Bhg==",
    "Negotiate abc+def==",
    "Negotiate abcd=",
  ]) {
    Assert.deepEqual(
      parse(challenge),
      [{ challenge, scheme: "Negotiate", params: [] }],
      challenge
    );
  }
});

add_task(async function test_challenge_without_scheme_is_skipped() {
  Assert.deepEqual(parse('"foo", Basic realm="x"'), [
    {
      challenge: 'Basic realm="x"',
      scheme: "Basic",
      params: [{ name: "realm", value: "x" }],
    },
  ]);
  Assert.deepEqual(parse('"foo"'), []);
});

add_task(async function test_empty_header() {
  Assert.deepEqual(parse(""), []);
});
