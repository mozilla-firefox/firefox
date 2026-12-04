/* Any copyright is dedicated to the Public Domain.
 http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Test for variables in rule view.

const TEST_URI = URL_ROOT + "doc_variables_2.html";

add_task(async function () {
  await addTab(TEST_URI);
  const { inspector, view } = await openRuleView();

  await testBasic(inspector, view);
  await testNestedCssFunctions(inspector, view);
  await testBorderShorthandAndInheritance(inspector, view);
  await testSingleLevelVariable(inspector, view);
  await testDoubleLevelVariable(inspector, view);
  await testTripleLevelVariable(inspector, view);
});

async function testBasic(inspector, view) {
  info(
    "Test support for basic variable functionality for var() with 2 variables." +
      "Format: var(--var1, var(--var2))"
  );

  await selectNode("#a", inspector);
  const fontSizeValueSpan = getRuleViewProperty(
    view,
    "#a",
    "font-size"
  ).valueSpan;
  const unsetVar = fontSizeValueSpan.querySelector(".inspector-unmatched");
  const setVar = fontSizeValueSpan.querySelector(".inspector-variable");
  const setVarParent = setVar.parentElement;
  is(
    unsetVar.textContent,
    "--var-not-defined",
    "got expected text for unset var"
  );
  is(
    unsetVar.dataset.variable,
    "--var-not-defined is not set",
    "--var-not-defined's dataset.variable is not set"
  );
  is(
    setVarParent.textContent,
    "var(--var-defined-font-size)",
    "got expected text for var in fallback parent"
  );
  is(
    setVar.textContent,
    "--var-defined-font-size",
    "got expected text for var in fallback"
  );
  is(
    setVar.dataset.variable,
    "60px",
    "--var-defined-font-size dataset.variable has expected value"
  );
}

async function testNestedCssFunctions(inspector, view) {
  info(
    "Test support for variable functionality for a var() nested inside " +
      "another CSS function. Format: rgb(0, 0, var(--var1, var(--var2)))"
  );

  await selectNode("#b", inspector);
  const [r1Var, r2Var] = Array.from(
    getRuleViewProperty(view, "#b", "color").valueSpan.querySelectorAll(
      ".inspector-variable"
    )
  );

  is(r1Var.textContent, "--var-defined-r-1", "got expected text for first var");
  is(
    r1Var.dataset.variable,
    "255",
    "--var-defined-r-1's dataset.variable has expected value"
  );

  is(
    r2Var.parentElement.textContent,
    "var(--var-defined-r-2)",
    "got expected text for first var parent"
  );
  is(
    r2Var.textContent,
    "--var-defined-r-2",
    "got expected text for second var"
  );
  is(
    r2Var.dataset.variable,
    "0",
    "--var-defined-r-2's dataset.variable has expected value"
  );
}

async function testBorderShorthandAndInheritance(inspector, view) {
  info(
    "Test support for variable functionality for shorthands/CSS styles with spaces " +
      'like "margin: w x y z". Also tests functionality for inherticance of CSS' +
      " variables. Format: var(l, var(m)) var(x) rgb(var(r) var(g) var(b))"
  );

  await selectNode("#c", inspector);
  const [
    varUndefined,
    varBorderPx,
    varBorderStyle,
    varBorderR,
    varBorderG,
    varBorderB,
  ] = Array.from(
    getRuleViewProperty(view, "#c", "border").valueSpan.querySelectorAll(
      ".inspector-unmatched, .inspector-variable"
    )
  );

  is(varUndefined.textContent, "--var-undefined", "--var-undefined is not set");
  is(
    varUndefined.dataset.variable,
    "--var-undefined is not set",
    "--var-undefined's dataset.variable has expected value"
  );

  is(
    varBorderPx.textContent,
    "--var-border-px",
    "got expected text for varBorderPx"
  );
  is(
    varBorderPx.dataset.variable,
    "10px",
    "--var-border-px's dataset.variable has expected value"
  );

  is(
    varBorderStyle.textContent,
    "--var-border-style",
    "got expected text for varBorderStyle"
  );
  is(
    varBorderStyle.dataset.variable,
    "solid",
    "var-border-style's dataset.variable has expected value"
  );

  is(
    varBorderR.textContent,
    "--var-border-r",
    "got expected text for varBorderR"
  );
  is(
    varBorderR.dataset.variable,
    "255",
    "--var-defined-r's dataset.variable has expected value"
  );

  is(
    varBorderG.textContent,
    "--var-border-g",
    "got expected text for varBorderG"
  );
  is(
    varBorderG.dataset.variable,
    "0",
    "--var-defined-g's dataset.variable has expected value"
  );

  is(
    varBorderB.textContent,
    "--var-border-b",
    "got expected text for varBorderB"
  );
  is(
    varBorderB.dataset.variable,
    "0",
    "--var-defined-b's dataset.variable has expected value"
  );
}

async function testSingleLevelVariable(inspector, view) {
  info(
    "Test support for variable functionality of a single level of " +
      "undefined variables. Format: var(x, constant)"
  );

  await selectNode("#d", inspector);
  const unsetVar = getRuleViewProperty(
    view,
    "#d",
    "font-size"
  ).valueSpan.querySelector(".inspector-unmatched");

  is(
    unsetVar.textContent,
    "--var-undefined",
    "--var-undefined is not set correctly"
  );
  is(
    unsetVar.dataset.variable,
    "--var-undefined is not set",
    "--var-undefined's dataset.variable is not set correctly"
  );
}

async function testDoubleLevelVariable(inspector, view) {
  info(
    "Test support for variable functionality of double level of " +
      "undefined variables. Format: var(x, var(y, constant))"
  );

  await selectNode("#e", inspector);
  const allUnsetVars = getRuleViewProperty(
    view,
    "#e",
    "color"
  ).valueSpan.querySelectorAll(".inspector-unmatched");

  is(allUnsetVars.length, 2, "The number of unset variables is mismatched.");

  const unsetVar1 = allUnsetVars[0];
  const unsetVar2 = allUnsetVars[1];

  is(
    unsetVar1.textContent,
    "--var-undefined",
    "--var-undefined is not set correctly"
  );
  is(
    unsetVar1.dataset.variable,
    "--var-undefined is not set",
    "--var-undefined's dataset.variable is not set correctly"
  );

  is(
    unsetVar2.textContent,
    "--var-undefined-2",
    "--var-undefined is not set correctly"
  );
  is(
    unsetVar2.dataset.variable,
    "--var-undefined-2 is not set",
    "--var-undefined-2's dataset.variable is not set correctly"
  );
}

async function testTripleLevelVariable(inspector, view) {
  info(
    "Test support for variable functionality of triple level of " +
      "undefined variables. Format: var(x, var(y, var(z, constant)))"
  );

  await selectNode("#f", inspector);
  const allUnsetVars = getRuleViewProperty(
    view,
    "#f",
    "border-style"
  ).valueSpan.querySelectorAll(".inspector-unmatched");

  is(allUnsetVars.length, 3, "The number of unset variables is mismatched.");

  const unsetVar1 = allUnsetVars[0];
  const unsetVar2 = allUnsetVars[1];
  const unsetVar3 = allUnsetVars[2];

  is(
    unsetVar1.textContent,
    "--var-undefined",
    "--var-undefined is not set correctly"
  );
  is(
    unsetVar1.dataset.variable,
    "--var-undefined is not set",
    "--var-undefined's dataset.variable is not set correctly"
  );

  is(
    unsetVar2.textContent,
    "--var-undefined-2",
    "--var-undefined-2 is not set correctly"
  );
  is(
    unsetVar2.dataset.variable,
    "--var-undefined-2 is not set",
    "--var-defined-r-2's dataset.variable is not set correctly"
  );

  is(
    unsetVar3.textContent,
    "--var-undefined-3",
    "--var-undefined-3 is not set correctly"
  );
  is(
    unsetVar3.dataset.variable,
    "--var-undefined-3 is not set",
    "--var-defined-r-3's dataset.variable is not set correctly"
  );
}
