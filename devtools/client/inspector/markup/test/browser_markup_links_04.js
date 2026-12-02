/* Any copyright is dedicated to the Public Domain.
 http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Tests that the contextual menu shows the right items when clicking on a link
// in an attribute. Run the action to copy the link and check the clipboard.

const TEST_URL = URL_ROOT + "doc_markup_links.html";

// The test case array contains objects with the following properties:
// - selector: css selector for the node to select in the inspector
// - attributeName: name of the attribute to test
// - popupNodeSelector: css selector for the element inside the attribute
//   element to use as the contextual menu anchor
// - isLinkFollowItemVisible: is the follow-link item expected to be displayed
// - isLinkCopyItemVisible: is the copy-link item expected to be displayed
// - linkFollowItemL10nID: the expected l10n id of the follow-link item
// - linkFollowItemL10nArgs: the expected l10n args of the follow-link item
// - linkCopyItemL10nID: the expected l10n id of the copy-link item
const TEST_DATA = [
  {
    selector: "link",
    attributeName: "href",
    popupNodeSelector: ".link",
    isLinkFollowItemVisible: true,
    isLinkCopyItemVisible: true,
    linkFollowItemL10nID: "markup-context-menu-open-in-style-editor",
    linkCopyItemL10nID: "markup-context-menu-copy-link-address",
  },
  {
    selector: "link[rel=icon]",
    attributeName: "href",
    popupNodeSelector: ".link",
    isLinkFollowItemVisible: true,
    isLinkCopyItemVisible: true,
    linkFollowItemL10nID: "markup-context-menu-open-link-in-new-tab",
    linkCopyItemL10nID: "markup-context-menu-copy-link-address",
  },
  {
    selector: "link",
    attributeName: "rel",
    popupNodeSelector: ".attr-value",
    isLinkFollowItemVisible: false,
    isLinkCopyItemVisible: false,
  },
  {
    selector: "output",
    attributeName: "for",
    popupNodeSelector: ".link",
    isLinkFollowItemVisible: true,
    isLinkCopyItemVisible: false,
    linkFollowItemL10nID: "markup-context-menu-select-element",
    linkFollowItemL10nArgs: { id: "name" },
  },
  {
    selector: "script",
    attributeName: "src",
    popupNodeSelector: ".link",
    isLinkFollowItemVisible: true,
    isLinkCopyItemVisible: true,
    linkFollowItemL10nID: "markup-context-menu-open-in-debugger",
    linkCopyItemL10nID: "markup-context-menu-copy-link-address",
  },
  {
    selector: "p[for]",
    attributeName: "for",
    popupNodeSelector: ".attr-value",
    isLinkFollowItemVisible: false,
    isLinkCopyItemVisible: false,
  },
];

add_task(async function () {
  const { inspector } = await openInspectorForURL(TEST_URL);

  for (const test of TEST_DATA) {
    info("Selecting test node " + test.selector);
    await selectNode(test.selector, inspector);
    const nodeFront = inspector.selection.nodeFront;

    info("Finding the popupNode to anchor the context-menu to");
    const { editor } = await getContainerForSelector(test.selector, inspector);
    const popupNode = editor.attrElements
      .get(test.attributeName)
      .querySelector(test.popupNodeSelector);
    ok(popupNode, "Found the popupNode in attribute " + test.attributeName);

    info("Simulating a context click on the popupNode");
    const allMenuItems = openContextMenuAndGetAllItems(inspector, {
      target: popupNode,
    });

    const linkFollow = allMenuItems.find(i => i.id === "node-menu-link-follow");
    const linkCopy = allMenuItems.find(i => i.id === "node-menu-link-copy");

    is(
      linkFollow.visible,
      test.isLinkFollowItemVisible,
      "The follow-link item display is correct"
    );
    is(
      linkCopy.visible,
      test.isLinkCopyItemVisible,
      "The copy-link item display is correct"
    );

    if (test.isLinkFollowItemVisible) {
      is(
        linkFollow.l10nID,
        test.linkFollowItemL10nID,
        "the follow-link l10n id is correct"
      );
      Assert.deepEqual(
        linkFollow.l10nArgs,
        test.linkFollowItemL10nArgs ?? null,
        "the follow-link l10n args are correct"
      );
    }
    if (test.isLinkCopyItemVisible) {
      is(
        linkCopy.l10nID,
        test.linkCopyItemL10nID,
        "the copy-link l10n id is correct"
      );

      info("Get link from node attribute");
      const link = await nodeFront.getAttribute(test.attributeName);
      info("Resolve link to absolue URL");
      const expected = await inspector.inspectorFront.resolveRelativeURL(
        link,
        nodeFront
      );
      info("Check the clipboard to see if the correct URL was copied");
      await waitForClipboardPromise(() => linkCopy.click(), expected);
    }
  }
});
