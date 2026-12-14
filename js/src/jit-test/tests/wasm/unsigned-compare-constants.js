// Unsigned greater-than and less-or-equal against constants at the boundaries
// of the immediate encodings, as a boolean and as a select condition.

const i32Constants = [
  0, 1, 2, 126, 127, 128, 129, 255, 256, 0x7ffffffe, 0x7fffffff, -0x80000000,
  -0x7fffffff, -130, -129, -128, -127, -2, -1,
];

const i64Constants = [
  ...i32Constants.map(BigInt),
  0x80000000n, 0xfffffffen, 0xffffffffn, 0x100000000n, 0x100000001n,
  0x7ffffffffffffffen, 0x7fffffffffffffffn, -0x8000000000000000n,
  -0x7fffffffffffffffn, -0x80000001n, -0x100000000n,
];

function moduleText(type, constants) {
  let funcs = "";
  for (let i = 0; i < constants.length; i++) {
    const c = `(${type}.const ${constants[i]})`;
    for (const op of ["gt_u", "le_u"]) {
      funcs += `
        (func (export "set_${op}_${i}") (param ${type}) (result i32)
          (${type}.${op} (local.get 0) ${c}))
        (func (export "sel_${op}_${i}") (param ${type} ${type} ${type})
            (result ${type})
          (select (local.get 1) (local.get 2)
                  (${type}.${op} (local.get 0) ${c})))
        (func (export "sel32_${op}_${i}") (param ${type} i32 i32) (result i32)
          (select (local.get 1) (local.get 2)
                  (${type}.${op} (local.get 0) ${c})))`;
    }
  }
  for (const op of ["gt_u", "le_u"]) {
    funcs += `
      (func (export "set_${op}") (param ${type} ${type}) (result i32)
        (${type}.${op} (local.get 0) (local.get 1)))
      (func (export "sel_${op}") (param ${type} ${type} ${type} ${type})
          (result ${type})
        (select (local.get 2) (local.get 3)
                (${type}.${op} (local.get 0) (local.get 1))))`;
  }
  return `(module ${funcs})`;
}

function test(type, constants, bits, toValue) {
  const exports = wasmEvalText(moduleText(type, constants)).exports;
  const unsigned = v => BigInt.asUintN(bits, BigInt(v));
  const a = toValue(11), b = toValue(22);

  for (let i = 0; i < constants.length; i++) {
    const c = constants[i];
    for (const d of [-1n, 0n, 1n]) {
      const inputs = [toValue(BigInt.asIntN(bits, BigInt(c) + d)), ...constants];
      for (const x of inputs) {
        const gt = unsigned(x) > unsigned(c);
        assertEq(exports[`set_gt_u_${i}`](x), gt ? 1 : 0);
        assertEq(exports[`set_le_u_${i}`](x), gt ? 0 : 1);
        assertEq(exports[`sel_gt_u_${i}`](x, a, b), gt ? a : b);
        assertEq(exports[`sel_le_u_${i}`](x, a, b), gt ? b : a);
        assertEq(exports[`sel32_gt_u_${i}`](x, 11, 22), gt ? 11 : 22);
        assertEq(exports[`sel32_le_u_${i}`](x, 11, 22), gt ? 22 : 11);

        assertEq(exports.set_gt_u(x, c), gt ? 1 : 0);
        assertEq(exports.set_le_u(x, c), gt ? 0 : 1);
        assertEq(exports.sel_gt_u(x, c, a, b), gt ? a : b);
        assertEq(exports.sel_le_u(x, c, a, b), gt ? b : a);
      }
    }
  }
}

test("i32", i32Constants, 32, Number);
test("i64", i64Constants, 64, BigInt);
