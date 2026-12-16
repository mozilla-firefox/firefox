/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/* import-globals-from ../../mochitest/selectable.js */
/* import-globals-from ../../mochitest/states.js */

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["dom.select.customizable_select.enabled", true]],
  });
});

const BASE_SELECT_MARKUP = `
    <style>
      select {
        appearance: base-select;
      }
      #misconfigured {
        display: none;
      }
      ::picker(select) {
        height: 4rem;
      }
      @supports not (appearance: base-select) {
        #misconfigured {
          display: block;
        }
      }
    </style>
    <select id="combobox">
      <button>
        Selected: <selectedcontent></selectedcontent>
      </button>
     <option id="item1" selected>option1</option>
     <option id="item2">option2</option>
     <option id="item3">option3</option>
     <option id="item4">option5</option>
     <option id="item5">option5</option>
     <option id="item6">option6</option>
     <option id="item7">option7</option>
     <option id="item8">option8</option>
     <option id="item9">option9</option>
   </select>
   <div id="misconfigured">Customizable select is not supported</div>`;

addAccessibleTask(
  BASE_SELECT_MARKUP,
  async function testBaseSelectValues(browser, docAcc) {
    ok(
      !findAccessibleChildByID(docAcc, "misconfigured"),
      "Customizable select is supported"
    );
    let combobox = findAccessibleChildByID(docAcc, "combobox");
    is(combobox.role, ROLE_COMBOBOX);
    is(combobox.childCount, 0);

    is(combobox.value, "Selected: option1");

    let focused = waitForEvent(EVENT_FOCUS, "combobox");
    combobox.takeFocus();
    await focused;

    // select 2nd item
    let evt = waitForEvent(EVENT_TEXT_VALUE_CHANGE, "combobox");
    await invokeContentTask(browser, [], function () {
      content.document.querySelector("#combobox").selectedIndex = 1;
    });
    await evt;

    is(combobox.value, "Selected: option2");

    evt = waitForEvent(EVENT_TEXT_VALUE_CHANGE, "combobox");

    // Tweaking the text in the button will make the calculated value change.
    await invokeContentTask(browser, [], function () {
      content.document.querySelector("#combobox > button").firstChild.data =
        "Chosen: ";
    });

    await evt;

    is(combobox.value, "Chosen: option2");

    evt = waitForEvent(EVENT_TEXT_VALUE_CHANGE, "combobox");

    // Changing the select to a standard non customizable select will make
    // the calculated value change.
    await invokeContentTask(browser, [], function () {
      content.document.querySelector("#combobox").style.appearance = "none";
    });

    await evt;

    is(combobox.value, "option2");

    evt = waitForEvent(EVENT_TEXT_VALUE_CHANGE, "combobox");

    // Changing the select to a standard back to a customizable select will make
    // the calculated value change.
    await invokeContentTask(browser, [], function () {
      content.document.querySelector("#combobox").style.appearance =
        "base-select";
    });

    await evt;

    is(combobox.value, "Chosen: option2");

    evt = waitForEvent(EVENT_TEXT_VALUE_CHANGE, "combobox");

    // Removing the button will make the value change.
    await invokeContentTask(browser, [], function () {
      content.document.querySelector("#combobox > button").remove();
    });

    await evt;
    info("get value");
    is(combobox.value, "option2");
  },
  {
    chrome: false,
    topLevel: true,
    iframe: false,
    remoteIframe: false,
  }
);

addAccessibleTask(
  BASE_SELECT_MARKUP,
  async function testBaseSelectSelection(browser, docAcc) {
    ok(
      !findAccessibleChildByID(docAcc, "misconfigured"),
      "Customizable select is supported"
    );
    let combobox = findAccessibleChildByID(docAcc, "combobox");
    is(combobox.role, ROLE_COMBOBOX);
    is(combobox.childCount, 0);
    is(combobox.value, "Selected: option1");

    let expanded = waitForEvents([
      stateChangeEventArgs("combobox", STATE_EXPANDED, true),
      [EVENT_REORDER, "combobox"],
    ]);

    combobox.doAction(0);

    await expanded;

    testStates(findAccessibleChildByID(docAcc, "item1"), 0, 0, STATE_OFFSCREEN);

    testStates(findAccessibleChildByID(docAcc, "item9"), STATE_OFFSCREEN);

    testAccessibleTree(combobox, {
      COMBOBOX: [
        {
          COMBOBOX_LIST: [
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
          ],
        },
      ],
    });

    let comboboxList = combobox.firstChild;
    ok(
      isAccessible(comboboxList, [nsIAccessibleSelectable]),
      "No selectable accessible for combobox"
    );

    let focused = waitForEvents([[EVENT_FOCUS, "item2"]]);

    EventUtils.synthesizeKey("KEY_ArrowDown");

    await focused;

    const collapsed = waitForEvents([
      [EVENT_TEXT_VALUE_CHANGE, "combobox"],
      stateChangeEventArgs("combobox", STATE_EXPANDED, false),
      [EVENT_REORDER, "combobox"],
    ]);

    EventUtils.synthesizeKey("VK_SPACE");

    await collapsed;

    await invokeContentTask(browser, [], function () {
      let btn = content.document.createElement("button");
      btn.textContent = "hello";
      btn.id = "btn";
      content.document.querySelector("#combobox").appendChild(btn);
    });

    expanded = waitForEvents([
      stateChangeEventArgs("combobox", STATE_EXPANDED, true),
      [EVENT_REORDER, "combobox"],
    ]);

    combobox.doAction(0);

    await expanded;

    testAccessibleTree(combobox, {
      COMBOBOX: [
        {
          DIALOG: [
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { COMBOBOX_OPTION: [{ TEXT_LEAF: [] }] },
            { PUSHBUTTON: [{ TEXT_LEAF: [] }] },
          ],
        },
      ],
    });
  },
  {
    chrome: true,
    topLevel: true,
    iframe: true,
    remoteIframe: true,
  }
);
