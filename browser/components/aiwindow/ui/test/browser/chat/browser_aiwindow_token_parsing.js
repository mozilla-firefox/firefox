/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const {
  TOKEN_CHARACTER,
  createParserState,
  parseToken,
  consumeStreamChunk,
  flushTokenRemainder,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/TokenStreamParser.sys.mjs"
);

describe("TokenStreamParser", () => {
  describe("parseToken", () => {
    it("uses § as the token character", () => {
      Assert.equal(TOKEN_CHARACTER, "§");
    });

    it("parses a key and its value", () => {
      Assert.deepEqual(parseToken("search: cats"), {
        key: "search",
        value: "cats",
      });
    });

    it("keeps colons in the value", () => {
      Assert.deepEqual(parseToken("search: https://a:b"), {
        key: "search",
        value: "https://a:b",
      });
    });

    it("returns null for a key that isn't approved", () => {
      Assert.deepEqual(parseToken("non_approved_key"), null);
    });

    it("returns null for an empty string", () => {
      Assert.equal(parseToken(""), null);
    });

    it("returns null for whitespace", () => {
      Assert.equal(parseToken("   "), null);
    });

    it("returns null for a value without a key", () => {
      Assert.equal(parseToken(": value"), null);
    });
  });

  describe("consumeStreamChunk", () => {
    let state;

    beforeEach(() => {
      state = createParserState();
    });

    it("parses a token split across chunks", () => {
      const r1 = consumeStreamChunk("Hello §search: ca", state);
      Assert.equal(r1.plainText, "Hello ");
      Assert.deepEqual(r1.tokens, []);
      Assert.equal(state.inToken, true);
      Assert.equal(state.tokenBuffer, "search: ca");

      const r2 = consumeStreamChunk("ts§ world", state);

      Assert.equal(r2.plainText, " world");
      Assert.deepEqual(r2.tokens, [{ key: "search", value: "cats" }]);
      Assert.equal(state.inToken, false);
      Assert.equal(state.tokenBuffer, "");
    });

    it("parses several tokens in one chunk", () => {
      const r = consumeStreamChunk(
        "A §search: dogs§ B §existing_memory: mem1§ C",
        state
      );

      Assert.equal(r.plainText, "A  B  C");
      Assert.deepEqual(r.tokens, [
        { key: "search", value: "dogs" },
        { key: "existing_memory", value: "mem1" },
      ]);
    });

    it("parses a followup token", () => {
      const r = consumeStreamChunk(
        "Reply §followup: Summarize this§ done.",
        state
      );

      Assert.equal(r.plainText, "Reply  done.");
      Assert.deepEqual(r.tokens, [
        { key: "followup", value: "Summarize this" },
      ]);
    });

    it("parses a kit token", () => {
      const r = consumeStreamChunk(
        "Yes, §kit: MENTION_DEFINITE§ Kit is our mascot.",
        state
      );

      Assert.equal(r.plainText, "Yes,  Kit is our mascot.");
      Assert.deepEqual(r.tokens, [{ key: "kit", value: "MENTION_DEFINITE" }]);
    });

    it("streams an unknown key as literal text", () => {
      // With allowed-start gating, this should NOT become a token; it should
      // stream as literal text.
      const r = consumeStreamChunk("§flag§", state);

      Assert.deepEqual(r.tokens, []);
      // Because the last '§' can be deferred (pendingOpen), assemble final
      // output like end-of-stream would.
      const out = r.plainText + flushTokenRemainder(state);
      Assert.equal(out, "§flag§");
      Assert.equal(state.inToken, false);
      Assert.equal(state.tokenBuffer, "");
    });

    it("streams an invalid token as literal text", () => {
      // Invalid token start (":") should not stall and should remain visible.
      const r = consumeStreamChunk("X §: value§ Y", state);

      Assert.deepEqual(r.tokens, []);
      const out = r.plainText + flushTokenRemainder(state);
      Assert.equal(out, "X §: value§ Y");
      Assert.equal(state.inToken, false);
      Assert.equal(state.tokenBuffer, "");
    });

    it("doesn't stall on a stray section symbol", () => {
      const r = consumeStreamChunk("in §123, text …", state);

      Assert.deepEqual(r.tokens, []);
      const out = r.plainText + flushTokenRemainder(state);
      Assert.equal(out, "in §123, text …");
      Assert.equal(state.inToken, false);
      Assert.equal(state.tokenBuffer, "");
    });
  });

  describe("flushTokenRemainder", () => {
    it("returns an unclosed valid token as text", () => {
      const state = createParserState();
      consumeStreamChunk("Hi §search: cats", state);
      Assert.equal(state.inToken, true);

      const remainder = flushTokenRemainder(state);

      Assert.equal(remainder, "§search: cats");
      Assert.equal(state.inToken, false);
      Assert.equal(state.tokenBuffer, "");
    });
  });
});
