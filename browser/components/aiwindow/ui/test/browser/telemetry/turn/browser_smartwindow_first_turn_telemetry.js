/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("First-turn completion telemetry in the full page", () => {
  const turn = useTurnCompletion("home");

  it("records each turn's completion without tool use, excluding retries", async () => {
    await testTurnCompletion(turn, { useTool: false });
  });

  it("records each turn's completion with tool use, excluding retries", async () => {
    await testTurnCompletion(turn, { useTool: true });
  });
});
