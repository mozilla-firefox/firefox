// |jit-test| skip-if: !wasmSimdEnabled() || !hasDisassembler() || wasmCompileMode() != "ion" || !getBuildConfiguration("loong64"); include:codegen-loong64-test.js

const cases = [
  ["i32x4 0 0 0 0",                                                 "vldi \\$vr0, 0x0",    "00000000".repeat(4)],
  ["i8x16 -1 -1 -1 -1 -1 -1 -1 -1 -1 -1 -1 -1 -1 -1 -1 -1",         "vldi \\$vr0, 0xff",   "ff".repeat(16)],
  ["i16x8 0x005a 0x005a 0x005a 0x005a 0x005a 0x005a 0x005a 0x005a", "vldi \\$vr0, 0x45a",  "5a00".repeat(8)],
  ["i16x8 0x0111 0x0111 0x0111 0x0111 0x0111 0x0111 0x0111 0x0111", "vldi \\$vr0, 0x511",  "1101".repeat(8)],
  ["i32x4 1 1 1 1",                                                 "vldi \\$vr0, 0x801",  "01000000".repeat(4)],
  ["i32x4 0x00000011 0x00000011 0x00000011 0x00000011",             "vldi \\$vr0, 0x811",  "11000000".repeat(4)],
  ["i64x2 -4 -4",                                                   "vldi \\$vr0, 0xffc",  "fcffffffffffffff".repeat(2)],
  ["i32x4 0x00001100 0x00001100 0x00001100 0x00001100",             "vldi \\$vr0, 0x1111", "00110000".repeat(4)],
  ["i32x4 0x00110000 0x00110000 0x00110000 0x00110000",             "vldi \\$vr0, 0x1211", "00001100".repeat(4)],
  ["i32x4 0x11000000 0x11000000 0x11000000 0x11000000",             "vldi \\$vr0, 0x1311", "00000011".repeat(4)],
  ["i16x8 0x1100 0x1100 0x1100 0x1100 0x1100 0x1100 0x1100 0x1100", "vldi \\$vr0, 0x1511", "0011".repeat(8)],
  ["i32x4 0x000011ff 0x000011ff 0x000011ff 0x000011ff",             "vldi \\$vr0, 0x1611", "ff110000".repeat(4)],
  ["i32x4 0x0011ffff 0x0011ffff 0x0011ffff 0x0011ffff",             "vldi \\$vr0, 0x1711", "ffff1100".repeat(4)],
  ["i16x8 0x00ff 0x00ff 0x00ff 0x00ff 0x00ff 0x00ff 0x00ff 0x00ff", "vldi \\$vr0, 0x1955", "ff00".repeat(8)],
  ["f32x4 0.25 0.25 0.25 0.25",                                     "vldi \\$vr0, 0x1a50", "0000803e".repeat(4)],
  ["i64x2 0x3e800000 0x3e800000",                                   "vldi \\$vr0, 0x1b50", "0000803e00000000".repeat(2)],
  ["f64x2 0.25 0.25",                                               "vldi \\$vr0, 0x1c50", "000000000000d03f".repeat(2)],
  ["i64x2 0x0123456789abcdef 0x0123456789abcdef",
    `lu12i\\.w      \\$t6, -484676
     ori            \\$t6, \\$t6, 0xdef
     lu32i\\.d      \\$t6, 214375
     lu52i\\.d      \\$t6, \\$t6, 18
     vreplgr2vr\\.d \\$vr0, \\$t6`,
    "efcdab8967452301efcdab8967452301"
  ],
  ["i64x2 0x0123456789abcdef 0x5555555555555555",
    `lu12i\\.w      \\$t6, -484676
     ori            \\$t6, \\$t6, 0xdef
     lu32i\\.d      \\$t6, 214375
     lu52i\\.d      \\$t6, \\$t6, 18
     vreplgr2vr\\.d \\$vr0, \\$t6
     lu12i\\.w      \\$t6, 349525
     ori            \\$t6, \\$t6, 0x555
     lu32i\\.d      \\$t6, 349525
     lu52i\\.d      \\$t6, \\$t6, 1365
     vinsgr2vr\\.d  \\$vr0, \\$t6, 0x1`,
    "efcdab89674523015555555555555555"
  ],
];

for (const [lanes, code, hex] of cases) {
  const wat = `
    (module
      (memory (export "mem") 1)
      (func (export "f")
        (v128.store (i32.const 0) (v128.const ${lanes}))))`;
  codegenTestLOONG64_adhoc(
    wat,
    "f",
    `${code}
     vst  \\$vr0, \\$s7, 0`,
    {no_prefix: true, no_suffix: true});
  const ins = wasmEvalText(wat);
  const mem = new Int8Array(ins.exports.mem.buffer);
  for (let i = 0; i < 16; i++) {
    mem[i] = -1 - i;
  }
  ins.exports.f();
  const got = Array.from(mem.slice(0, 16)).map(v => (v & 0xff).toString(16).padStart(2, "0")).join("");
  assertEq(got, hex);
}
