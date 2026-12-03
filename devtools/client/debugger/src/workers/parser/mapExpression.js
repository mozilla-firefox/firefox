/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at <http://mozilla.org/MPL/2.0/>. */

import { parseConsoleScript } from "./utils/ast";
import mapOriginalExpression from "./mapOriginalExpression";
import mapExpressionBindings from "./mapBindings";
import mapTopLevelAwait from "./mapAwaitExpression";

export default function mapExpression(
  expression,
  mappings,
  bindings,
  shouldMapBindings = true,
  shouldMapAwait = true,
  wrapAwaitResult = false
) {
  const mapped = {
    await: false,
    bindings: false,
    originalExpression: false,
  };

  const ast = parseConsoleScript(expression);
  try {
    if (mappings && ast) {
      const beforeOriginalExpression = expression;
      expression = mapOriginalExpression(expression, ast, mappings);
      mapped.originalExpression = beforeOriginalExpression !== expression;
    }

    if (shouldMapBindings && ast) {
      const beforeBindings = expression;
      expression = mapExpressionBindings(expression, ast, bindings);
      mapped.bindings = beforeBindings !== expression;
    }

    if (shouldMapAwait) {
      const beforeAwait = expression;
      expression = mapTopLevelAwait(expression, ast, wrapAwaitResult);
      mapped.await = beforeAwait !== expression;
      if (mapped.await && wrapAwaitResult && ast) {
        // A non-expression final statement falls through to undefined,
        // with an example like `await 0; if (y) {}`.
        mapped.awaitResultWrapped = true;
      }
    }
  } catch (e) {
    console.warn(`Error when mapping ${expression} expression:`, e);
  }

  return {
    expression,
    mapped,
  };
}
