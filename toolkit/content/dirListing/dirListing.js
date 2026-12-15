/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

var gTable, gOrderBy, gTBody, gRows, gUI_showHidden;

document.addEventListener("DOMContentLoaded", function () {
  gTable = document.getElementsByTagName("table")[0];
  gTBody = gTable.tBodies[0];
  if (gTBody.rows.length < 2) {
    return;
  }
  gUI_showHidden = document.getElementById("UI_showHidden");
  var headCells = gTable.tHead.rows[0].cells,
    hiddenObjects = false;
  function rowAction(i) {
    return function (event) {
      event.preventDefault();
      orderBy(i);
    };
  }
  for (var i = headCells.length - 1; i >= 0; i--) {
    var anchor = document.createElement("a");
    anchor.href = "";
    anchor.appendChild(headCells[i].firstChild);
    headCells[i].appendChild(anchor);
    headCells[i].addEventListener("click", rowAction(i), true);
  }
  if (gUI_showHidden) {
    gRows = Array.from(gTBody.rows);
    hiddenObjects = gRows.some(row => row.className == "hidden-object");
  }
  gTable.setAttribute("order", "");
  if (hiddenObjects) {
    gUI_showHidden.style.display = "block";
    gUI_showHidden
      .getElementsByTagName("input")[0]
      .addEventListener("change", updateHidden);
    updateHidden();
  }
});

function compareRows(rowA, rowB) {
  var a = rowA.cells[gOrderBy].getAttribute("sortable-data") || "";
  var b = rowB.cells[gOrderBy].getAttribute("sortable-data") || "";
  var intA = +a;
  var intB = +b;
  if (a == intA && b == intB) {
    a = intA;
    b = intB;
  } else {
    a = a.toLowerCase();
    b = b.toLowerCase();
  }
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function orderBy(column) {
  if (!gRows) {
    gRows = Array.from(gTBody.rows);
  }
  var order;
  if (gOrderBy == column) {
    order = gTable.getAttribute("order") == "asc" ? "desc" : "asc";
  } else {
    order = "asc";
    gOrderBy = column;
    gTable.setAttribute("order-by", column);
    gRows.sort(compareRows);
  }
  gTable.removeChild(gTBody);
  gTable.setAttribute("order", order);
  if (order == "asc") {
    for (let i = 0; i < gRows.length; i++) {
      gTBody.appendChild(gRows[i]);
    }
  } else {
    for (let i = gRows.length - 1; i >= 0; i--) {
      gTBody.appendChild(gRows[i]);
    }
  }
  gTable.appendChild(gTBody);
}

function updateHidden() {
  gTable.className = gUI_showHidden.getElementsByTagName("input")[0].checked
    ? ""
    : "remove-hidden";
}
