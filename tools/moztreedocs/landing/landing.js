/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

function showBuildInstructions(os) {
  const blocks = [...document.querySelectorAll(".build .os")];
  const others = [];
  for (const block of blocks) {
    block.hidden = block.dataset.os !== os;
    if (block.hidden) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = block.dataset.label;
      button.addEventListener("click", () => {
        showBuildInstructions(block.dataset.os);
        document.querySelector(".os-switch button").focus();
      });
      others.push(button);
    }
  }
  const switcher = document.querySelector(".os-switch");
  switcher.replaceChildren("Show the instructions for ");
  others.forEach((button, i) => {
    if (i) {
      switcher.append(i == others.length - 1 ? " or " : ", ");
    }
    switcher.append(button);
  });
  switcher.append(".");
  switcher.hidden = false;
}

function detectOS() {
  if (/Android/.test(navigator.userAgent)) {
    return "android";
  }
  const platform = navigator.userAgentData?.platform || navigator.platform;
  return /^win/i.test(platform) ? "windows" : "unix";
}

showBuildInstructions(detectOS());
