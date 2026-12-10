/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Compare a hand-written element interface with the class it describes,
// member by member, as tsc sees both in one project. Run from the root of a
// mozilla-central checkout once the top-level node_modules exists
// (install with `./mach eslint --setup`):
//
//   ./mach node <skill>/scripts/compare-interface-class.mjs PROJECT_DIR
//       INTERFACE CLASS_FILE [CLASS_NAME]
//
// INTERFACE is a global type the project declares (e.g. in its types/*.ts).
// CLASS_FILE defines CLASS_NAME (default: INTERFACE), as a module (exported or
// not) or as a subscript that wraps it in a top-level `{ }` block. The script
// builds the project's program in-process with the TypeScript API, adding an
// in-memory copy of CLASS_FILE that unwraps the block and exports the class,
// and an in-memory probe that compares the two types. It writes no file.
//
// The copy renames the class, so a JSDoc type naming CLASS_NAME inside it
// resolves to INTERFACE, as it will on both sides once the interface is an
// alias of the class.
//
// It prints:
// - the interface members whose type differs from the class member's, with
//   both types,
// - those whose readonly or optional modifier differs (a getter without a
//   setter is readonly),
// - those that differ only where the class names itself, which the alias swap
//   makes equal,
// - the interface members the class lacks, and
// - the members the class adds.
//
// Members keyed by a symbol or an index signature are not compared. Exit
// status: 0 when nothing differs and nothing is missing, 1 when something is,
// 2 on a usage or setup error.
//
// An identical error set before and after an alias swap does not show a
// member the class leaves `any` or types more loosely; this does. Run it in
// every project that includes the interface, since a JSDoc type name that
// only one project declares resolves to `any` in the others.
/* eslint-disable no-console */

import fs from "fs";
import { createRequire } from "module";
import path from "path";
import process from "process";

/**
 * Prints a message and exits with 2.
 *
 * @param {string} msg
 */
function fail(msg) {
  console.error(msg);
  process.exit(2);
}

if (process.argv[2] == "--help") {
  console.log(
    "usage: compare-interface-class.mjs PROJECT_DIR INTERFACE CLASS_FILE [CLASS_NAME]"
  );
  process.exit(0);
}
const [project, iface, classFile, className = iface] = process.argv.slice(2);
if (!project || !iface || !classFile) {
  fail(
    "usage: compare-interface-class.mjs PROJECT_DIR INTERFACE CLASS_FILE [CLASS_NAME]"
  );
}
if (!fs.existsSync(path.join("node_modules", "typescript"))) {
  fail(
    "node_modules/typescript not found: run from the checkout root, after" +
      " `./mach eslint --setup`"
  );
}
const ts = createRequire(path.resolve("package.json"))("typescript");

/**
 * @param {import("typescript").Diagnostic} diag
 * @returns {string}
 *   The diagnostic's text, after its `file:line: TSnnnn` location when it has
 *   one.
 */
function message(diag) {
  const text = ts.flattenDiagnosticMessageText(diag.messageText, "\n");
  if (!diag.file) {
    return text;
  }
  const { line } = diag.file.getLineAndCharacterOfPosition(diag.start);
  return `${diag.file.fileName}:${line + 1}: TS${diag.code} ${text}`;
}

process.on("uncaughtException", e => fail(e.stack));

const parsed = ts.getParsedCommandLineOfConfigFile(
  path.resolve(project, "tsconfig.json"),
  {},
  { ...ts.sys, onUnRecoverableConfigFileDiagnostic: d => fail(message(d)) }
);
if (parsed.errors.length) {
  fail(parsed.errors.map(message).join("\n"));
}
delete parsed.options.rootDir;

// The copy: the class renamed, unwrapped from a subscript's block if it sits
// in one, and exported under a fixed name.
const RENAMED = "CmpClass__";
const EXPORTED = "CmpExport__";
const src = fs.readFileSync(classFile, "utf8");
const sf = ts.createSourceFile(classFile, src, ts.ScriptTarget.Latest, true);
let decl = null;
let wrapper = null;
for (const stmt of sf.statements) {
  if (ts.isClassDeclaration(stmt) && stmt.name?.text == className) {
    decl = stmt;
  } else if (ts.isBlock(stmt)) {
    decl = stmt.statements.find(
      s => ts.isClassDeclaration(s) && s.name?.text == className
    );
    wrapper = decl ? stmt : null;
  }
  if (decl) {
    break;
  }
}
if (!decl) {
  fail(
    `${classFile}: no \`class ${className}\` at the top level or in a` +
      " top-level { } block"
  );
}
const edits = [];
if (wrapper) {
  edits.push([wrapper.getStart(sf), 1, " "], [wrapper.end - 1, 1, " "]);
}
/**
 * Whether an identifier names a property rather than referring to a binding,
 * so that renaming the class must leave it alone.
 *
 * @param {import("typescript").Identifier} node
 */
function isPropertyName(node) {
  const p = node.parent;
  return (
    ((ts.isPropertyAccessExpression(p) ||
      ts.isPropertyAssignment(p) ||
      ts.isMethodDeclaration(p) ||
      ts.isPropertyDeclaration(p) ||
      ts.isAccessor(p)) &&
      p.name == node) ||
    ((ts.isImportSpecifier(p) || ts.isBindingElement(p)) &&
      p.propertyName == node) ||
    (ts.isExportSpecifier(p) && p.propertyName && p.name == node)
  );
}
(function rename(node) {
  if (ts.isIdentifier(node) && node.text == className && !isPropertyName(node)) {
    const shorthand =
      ts.isShorthandPropertyAssignment(node.parent) ||
      (ts.isBindingElement(node.parent) && !node.parent.propertyName);
    edits.push([
      node.getStart(sf),
      node.text.length,
      shorthand ? `${className}: ${RENAMED}` : RENAMED,
    ]);
  }
  ts.forEachChild(node, rename);
})(sf);
edits.sort((a, b) => b[0] - a[0]);
let copyText = src;
for (const [pos, len, text] of edits) {
  copyText = copyText.slice(0, pos) + text + copyText.slice(pos + len);
}
copyText += `\nexport { ${RENAMED} as ${EXPORTED} };\n`;
if (className != iface) {
  copyText += `/** @typedef {${iface}} ${className} */\n`;
}

const copyPath = path.resolve(
  path.dirname(classFile),
  path.basename(classFile).replace(/(\.sys)?\.m?js$/, "") +
    ".compare-probe.mjs"
);
const probePath = path.resolve(project, "compare-probe.ts");
let spec = path.relative(project, copyPath).split(path.sep).join("/");
if (!spec.startsWith(".")) {
  spec = "./" + spec;
}
const probeHead = `type CmpEq<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
type CmpI = ${iface};
type CmpC = import(${JSON.stringify(spec)}).${EXPORTED};
type CmpRI = Required<CmpI>;
type CmpRC = Required<CmpC>;
type CmpMods<T> = { [P in keyof T]: 0 };
type CmpRo<T, K extends keyof T> = CmpEq<Pick<T, K>, Readonly<Pick<T, K>>>;
type CmpOpt<T, K extends keyof T> = {} extends Pick<T, K> ? true : false;
type CmpRow<K> = K extends keyof CmpI & keyof CmpC
  ? [
      CmpEq<CmpRI[K], CmpRC[K]>,
      CmpEq<Pick<CmpMods<CmpI>, K>, Pick<CmpMods<CmpC>, K>> extends true
        ? true
        : [CmpRo<CmpI, K>, CmpRo<CmpC, K>, CmpOpt<CmpI, K>, CmpOpt<CmpC, K>],
    ]
  : "hidden";
`;

const virtual = new Map([[copyPath, copyText]]);
const host = ts.createCompilerHost(parsed.options, true);
const cache = new Map();
const { getSourceFile, fileExists, readFile } = host;
host.fileExists = f => virtual.has(path.resolve(f)) || fileExists.call(host, f);
host.readFile = f => virtual.get(path.resolve(f)) ?? readFile.call(host, f);
host.getSourceFile = (f, lang, ...rest) => {
  const key = path.resolve(f);
  if (virtual.has(key)) {
    return ts.createSourceFile(f, virtual.get(key), lang, true);
  }
  if (!cache.has(key)) {
    cache.set(key, getSourceFile.call(host, f, lang, ...rest));
  }
  return cache.get(key);
};

/**
 * Builds the project's program with the copy of the class file and a probe,
 * and exits with 2 if either does not type-check.
 *
 * @param {string} probeText
 *   The probe's TypeScript source.
 * @returns {{program: import("typescript").Program, checker: import("typescript").TypeChecker,
 *   alias: (aliasName: string) => import("typescript").Type}}
 *   The program, its type checker, and a function that returns the type a
 *   type alias in the probe declares.
 */
function build(probeText) {
  virtual.set(probePath, probeText);
  const program = ts.createProgram(
    [...parsed.fileNames, probePath],
    parsed.options,
    host
  );
  const copy = program.getSourceFile(copyPath);
  const probe = program.getSourceFile(probePath);
  const diags = [
    ...(copy ? program.getSyntacticDiagnostics(copy) : []),
    ...program.getSemanticDiagnostics(probe),
  ];
  if (!copy || diags.length) {
    fail(
      "The probe did not type-check:\n" +
        (diags.length
          ? diags.map(message).join("\n")
          : `${copyPath} was not loaded`)
    );
  }
  const checker = program.getTypeChecker();
  const alias = aliasName => {
    const node = probe.statements.find(
      s => ts.isTypeAliasDeclaration(s) && s.name.text == aliasName
    );
    return checker.getDeclaredTypeOfSymbol(
      checker.getSymbolAtLocation(node.name)
    );
  };
  return { program, checker, alias };
}

/**
 * Whether a member is compared: members keyed by a symbol are not.
 *
 * @param {import("typescript").Symbol} s
 */
const compared = s => !String(s.escapedName).startsWith("__@");
const first = build(probeHead);
const propsI = first.checker
  .getPropertiesOfType(first.alias("CmpI"))
  .filter(compared);
const propsC = first.checker
  .getPropertiesOfType(first.alias("CmpC"))
  .filter(compared);
const namesC = new Set(propsC.map(s => s.name));
const namesI = new Set(propsI.map(s => s.name));
const shared = propsI.map(s => s.name).filter(n => namesC.has(n));
const missing = propsI.map(s => s.name).filter(n => !namesC.has(n));
const extra = propsC
  .map(s => s.name)
  .filter(n => !namesI.has(n) && !n.startsWith("#"));

/**
 * @param {string} n
 * @returns {string}
 *   The probe line that computes the verdict for the member named `n`.
 */
const row = n => `  ${JSON.stringify(n)}: CmpRow<${JSON.stringify(n)}>;`;
const second = build(
  `${probeHead}type CmpR = {\n${shared.map(row).join("\n")}\n};\n`
);
const { checker } = second;
const verdicts = second.alias("CmpR");
const RI = second.alias("CmpRI");
const RC = second.alias("CmpRC");
const str = t =>
  checker.typeToString(t, undefined, ts.TypeFormatFlags.NoTruncation);
const show = t => str(t).replaceAll(RENAMED, className);
const elem = (t, i) => checker.getTypeOfPropertyOfType(t, String(i));
const isTrue = t => checker.typeToString(t) == "true";
const mods = (t, i) =>
  [isTrue(elem(t, i)) && "readonly", isTrue(elem(t, i + 2)) && "optional"]
    .filter(Boolean)
    .join(" ") || "-";

const typeRows = [];
const modRows = [];
const selfRows = [];
for (const n of shared) {
  const verdict = checker.getTypeOfPropertyOfType(verdicts, n);
  if (!checker.getPropertyOfType(verdict, "0")) {
    modRows.push(`  ${n}: [-, not public]`);
    continue;
  }
  if (!isTrue(elem(verdict, 0))) {
    const a = show(checker.getTypeOfPropertyOfType(RI, n));
    const raw = str(checker.getTypeOfPropertyOfType(RC, n));
    const b = raw.replaceAll(RENAMED, className);
    if (raw.includes(RENAMED) && raw.replaceAll(RENAMED, iface) == a) {
      selfRows.push(`  ${n}: ${a}`);
    } else {
      typeRows.push(
        `  ${n}: [${a}, ${b}]` +
          (a == b
            ? "  (prints the same: a name only one side resolves, e.g. one" +
              " the project does not declare and so `any`)"
            : "")
      );
    }
  }
  /**
   * @param {import("typescript").Type} t
   * @returns {string | undefined}
   *   The type the member's setter on `t` accepts, if the member has a setter.
   */
  const written = t => {
    const set = checker
      .getPropertyOfType(t, n)
      .declarations?.find(ts.isSetAccessorDeclaration);
    return set && show(checker.getTypeAtLocation(set.parameters[0]));
  };
  const [wi, wc] = [written(second.alias("CmpI")), written(second.alias("CmpC"))];
  if ((wi || wc) && isTrue(elem(verdict, 0))) {
    const read = show(checker.getTypeOfPropertyOfType(RI, n));
    if ((wi ?? read) != (wc ?? read)) {
      typeRows.push(`  ${n} (written): [${wi ?? read}, ${wc ?? read}]`);
    }
  }
  const m = elem(verdict, 1);
  if (!isTrue(m)) {
    modRows.push(`  ${n}: [${mods(m, 0)}, ${mods(m, 1)}]`);
  }
}

console.log(
  `Members whose type differs ([interface type, class type]): ${typeRows.length}`
);
typeRows.forEach(r => console.log(r));
console.log(
  `Members whose modifiers differ ([interface, class]): ${modRows.length}`
);
modRows.forEach(r => console.log(r));
console.log(
  "Members that differ only where the class names itself (`this`, `new`," +
    ` \`instanceof\`), which the swap makes equal: ${selfRows.length}`
);
selfRows.forEach(r => console.log(r));
console.log(`Interface members the class lacks: ${missing.length}`);
missing.forEach(n => console.log(`  ${n}`));
console.log(`Members the class adds: ${extra.length}`);
if (extra.length) {
  console.log(`  ${extra.join(", ")}`);
}
process.exit(typeRows.length || modRows.length || missing.length ? 1 : 0);
