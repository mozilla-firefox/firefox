/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Smart actions toolbar suggested features", () => {
  const page = useToolbarWindow();

  describe("with a prompt reading the page's metadata", () => {
    usePrefs([customPrompt("Declares:\n{page_metadata}")]);

    it("tells the model what the page declares", async () => {
      await loadInTab(page.tab, kindUrl("recipe"));

      const { content } = await askForSuggestions(page);

      Assert.stringMatches(
        content,
        /^Declares:\n\{"@type":"Recipe",.*\}$/,
        "Has the page's item"
      );
    });

    it("sends the page's own item first, without what it points to", async () => {
      await loadInTab(page.tab, kindUrl("busy"));

      const { content } = await askForSuggestions(page);

      Assert.equal(
        content,
        [
          "Declares:",
          JSON.stringify({
            "@type": "Recipe",
            name: "Chili",
            description: `${"x".repeat(300)}…`,
            recipeIngredient: ["beans", "onion", "garlic", "+2 more"],
          }),
          JSON.stringify({ "@type": "Organization", name: "Example Kitchen" }),
          "description: Chili with beans",
          "og:type: article",
        ].join("\n"),
        "Sends each item on its own, the site's last, and leaves out reviews, images and repeated tags"
      );
    });
  });

  describe("with a metadata limit shorter than a block", () => {
    usePrefs([customPrompt("Declares:\n{page_metadata|40}")]);

    it("leaves out a block that doesn't fit the limit", async () => {
      await loadInTab(page.tab, kindUrl("recipe"));

      const { content } = await askForSuggestions(page);

      Assert.equal(content, "Declares:\n", "Leaves the block out whole");
    });
  });
});
