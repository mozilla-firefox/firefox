/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

const { parseChallengeHeader } = ChromeUtils.importESModule(
  "chrome://remote/content/shared/ChallengeHeaderParser.sys.mjs"
);

add_task(async function test_single_scheme() {
  const TEST_HEADERS = [
    {
      // double quotes
      header: 'Basic realm="test"',
      params: [{ name: "realm", value: "test" }],
    },
    {
      // single quotes are not a valid quoting mechanism (RFC 9110)
      header: "Basic realm='test'",
      params: [{ name: "realm", value: "'test'" }],
    },
    {
      // escaped characters in a quoted string
      header: String.raw`Basic realm="a \"b, c\\d"`,
      params: [{ name: "realm", value: String.raw`a "b, c\d` }],
    },
    {
      // whitespace around the equals sign and tab after the scheme
      header: 'Basic\trealm = "test"',
      params: [{ name: "realm", value: "test" }],
    },
    {
      // an unfolded obs-fold header keeps the whitespace of continuation lines
      header: 'Basic    realm="test",\t charset="UTF-8"',
      params: [
        { name: "realm", value: "test" },
        { name: "charset", value: "UTF-8" },
      ],
    },
    {
      // with additional parameter.
      header: 'Basic realm="test", charset="UTF-8"',
      params: [
        { name: "realm", value: "test" },
        { name: "charset", value: "UTF-8" },
      ],
    },
  ];
  for (const { header, params } of TEST_HEADERS) {
    const challenges = parseChallengeHeader(header);
    equal(challenges.length, 1);
    equal(challenges[0].scheme, "Basic");
    deepEqual(challenges[0].params, params);
  }
});

add_task(async function test_case_preserved() {
  // Scheme and parameter names are case-insensitive (RFC 9110, section 11)
  // and are returned as sent.
  const challenges = parseChallengeHeader('bASIC REALM="Test"');
  equal(challenges.length, 1);
  equal(challenges[0].scheme, "bASIC");
  deepEqual(challenges[0].params, [{ name: "REALM", value: "Test" }]);
});

add_task(async function test_no_scheme() {
  deepEqual(parseChallengeHeader('"foo"'), []);
});

add_task(async function test_token68() {
  const challenges = parseChallengeHeader("Negotiate YII/Bhg==");
  equal(challenges.length, 1);
  equal(challenges[0].scheme, "Negotiate");
  deepEqual(challenges[0].params, []);
});

add_task(async function test_realmless_scheme() {
  const TEST_HEADERS = [
    {
      // no parameter
      header: "Custom",
      params: [],
    },
    {
      // one non-realm parameter
      header: `Custom charset="UTF-8"`,
      params: [{ name: "charset", value: "UTF-8" }],
    },
  ];

  for (const { header, params } of TEST_HEADERS) {
    const challenges = parseChallengeHeader(header);
    equal(challenges.length, 1);
    equal(challenges[0].scheme, "Custom");
    deepEqual(challenges[0].params, params);
  }
});

add_task(async function test_multiple_schemes() {
  const TEST_HEADERS = [
    {
      header: 'Scheme1 realm="foo", Scheme2 realm="bar"',
      params: [
        [{ name: "realm", value: "foo" }],
        [{ name: "realm", value: "bar" }],
      ],
    },
    {
      header: 'Scheme1 realm="foo", charset="UTF-8", Scheme2 realm="bar"',
      params: [
        [
          { name: "realm", value: "foo" },
          { name: "charset", value: "UTF-8" },
        ],
        [{ name: "realm", value: "bar" }],
      ],
    },
    {
      // Necko joins repeated authenticate headers with a newline, so a newline
      // always separates challenges.
      header: `Scheme1 realm="foo", charset="UTF-8"
               Scheme2 realm="bar"`,
      params: [
        [
          { name: "realm", value: "foo" },
          { name: "charset", value: "UTF-8" },
        ],
        [{ name: "realm", value: "bar" }],
      ],
    },
    {
      header: String.raw`Scheme1 realm="a \"b, c", Scheme2 realm="bar"`,
      params: [
        [{ name: "realm", value: `a "b, c` }],
        [{ name: "realm", value: "bar" }],
      ],
    },
  ];
  for (const { header, params } of TEST_HEADERS) {
    const challenges = parseChallengeHeader(header);
    equal(challenges.length, 2);
    equal(challenges[0].scheme, "Scheme1");
    deepEqual(challenges[0].params, params[0]);
    equal(challenges[1].scheme, "Scheme2");
    deepEqual(challenges[1].params, params[1]);
  }
});

add_task(async function test_digest_scheme() {
  // A newline separates challenges, so the parameters can't be split across
  // multiple lines of a template string.
  const header = [
    `Digest realm="http-auth@example.org"`,
    `qop="auth, auth-int"`,
    `algorithm=SHA-256`,
    `nonce="7ypf/xlj9XXwfDPEoM4URrv/xwf94BcCAzFZH4GiTo0v"`,
    `opaque="FQhe/qaU925kfnzjCev0ciny7QMkPqMAFRtzCUYo5tdS"`,
  ].join(", ");

  const challenges = parseChallengeHeader(header);
  equal(challenges.length, 1);
  equal(challenges[0].scheme, "Digest");

  deepEqual(challenges[0].params, [
    { name: "realm", value: "http-auth@example.org" },
    { name: "qop", value: "auth, auth-int" },
    { name: "algorithm", value: "SHA-256" },
    { name: "nonce", value: "7ypf/xlj9XXwfDPEoM4URrv/xwf94BcCAzFZH4GiTo0v" },
    { name: "opaque", value: "FQhe/qaU925kfnzjCev0ciny7QMkPqMAFRtzCUYo5tdS" },
  ]);
});
