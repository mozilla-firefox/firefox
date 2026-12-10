/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Report each `this.#name` where the nearest non-arrow function is not a class
// method, and that sits outside a field initializer or static block, e.g. a
// method of an object literal stored in a class field. tsc accepts those. At
// runtime they throw "object is not the right class" unless the function is
// called on an instance of the class, e.g. installed on its prototype or bound
// to an instance. Run from a mozilla-central checkout:
//
//   ./mach node .claude/skills/typescript-fix-errors/scripts/check-private-this.mjs FILE...
//
// Exits 1 when it reports a hit, 2 when a file could not be checked.
/* eslint-disable no-console */

import { createRequire } from "module";
import process from "process";
import fs from "fs";

const espree = createRequire(process.cwd() + "/")("espree");

/**
 * Parses a file as a module, or as a script if it does not parse as one.
 *
 * @param {string} file
 * @returns {object}
 *   The file's ESTree AST.
 */
function parse(file) {
  const text = fs.readFileSync(file, "utf8");
  try {
    return espree.parse(text, {
      ecmaVersion: "latest",
      sourceType: "module",
      loc: true,
    });
  } catch {
    return espree.parse(text, {
      ecmaVersion: "latest",
      sourceType: "script",
      loc: true,
    });
  }
}

/**
 * @param {string} file
 * @returns {string[]}
 *   A `file:line: this.#name` line for each `this.#name` the file reaches
 *   outside the class's own methods.
 */
function check(file) {
  const ast = parse(file);
  const bad = [];
  /**
   * @param {object} node
   * @param {object[]} fns
   *   The non-arrow functions enclosing `node`, innermost last.
   * @param {boolean} inField
   *   Whether `node` is in a field initializer or static block, outside any
   *   function nested in it.
   */
  const walk = (node, fns, inField) => {
    if (!node || typeof node.type != "string") {
      return;
    }
    if (
      node.type == "FunctionExpression" ||
      node.type == "FunctionDeclaration"
    ) {
      fns = [...fns, node];
      inField = false;
    }
    if (
      node.type == "MemberExpression" &&
      node.object.type == "ThisExpression" &&
      node.property.type == "PrivateIdentifier"
    ) {
      const fn = fns.at(-1);
      if (fn ? !fn.classMember : !inField) {
        bad.push(`${file}:${node.loc.start.line}: this.#${node.property.name}`);
      }
    }
    if (node.type == "MethodDefinition") {
      node.value.classMember = true;
    }
    for (const [key, v] of Object.entries(node)) {
      if (key == "loc") {
        continue;
      }
      const field =
        (node.type == "PropertyDefinition" && key == "value") ||
        node.type == "StaticBlock";
      for (const c of Array.isArray(v) ? v : [v]) {
        if (c && typeof c.type == "string") {
          walk(c, field ? [] : fns, field || inField);
        }
      }
    }
  };
  walk(ast, [], false);
  return bad;
}

const files = process.argv.slice(2);
if (files[0] == "--help") {
  console.log("usage: check-private-this.mjs FILE...");
  process.exit(0);
}
if (!files.length) {
  console.error("usage: check-private-this.mjs FILE...");
  process.exit(2);
}
const bad = [];
let failed = false;
for (const file of files) {
  try {
    bad.push(...check(file));
  } catch (e) {
    failed = true;
    console.error(`${file}: not checked: ${e.code ?? e.message}`);
  }
}
if (bad.length) {
  console.log(bad.join("\n"));
} else if (!failed) {
  console.log("none");
}
process.exitCode = failed ? 2 : +!!bad.length;
