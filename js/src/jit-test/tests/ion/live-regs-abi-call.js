// |jit-test| --ion-warmup-threshold=50

const proxy = new Proxy({}, {});
const fnProxy = new Proxy(function () {}, {});
const objects = [{}, proxy, fnProxy, function () {}, null];
const numbers = [1, 2.5, 2 ** 70, -(2 ** 64) - 2048, NaN, "7"];

function typeofLive(o, d, i) {
  let a = d * 1.5;
  let b = d + 0.25;
  let c = i + 1;
  let t = typeof o;
  return t + (a + b + c);
}

function typeofIsLive(o, d, i) {
  let a = d * 3;
  let c = i * 2;
  let r = typeof o === "object";
  let f = typeof o === "function";
  return [r, f, a + c];
}

function truncateLive(v, d, i) {
  let a = d / 4;
  let c = i - 3;
  let t = v | 0;
  return t + a + c;
}

function mapLive(m, d) {
  let a = d * 2;
  let s = 0;
  for (let [k, v] of m) {
    s += k.n + v.n + a;
  }
  return s;
}

const map = new Map();
for (let k = 0; k < 4; k++) {
  map.set({ n: k }, { n: k * 10 });
}

for (let i = 0; i < 300; i++) {
  const d = i + 0.5;
  for (const o of objects) {
    const type = o === null ? "object" : typeof o;
    assertEq(typeofLive(o, d, i), type + (d * 1.5 + (d + 0.25) + (i + 1)));
    const [r, f, sum] = typeofIsLive(o, d, i);
    assertEq(r, type === "object");
    assertEq(f, type === "function");
    assertEq(sum, d * 3 + i * 2);
  }
  for (const v of numbers) {
    assertEq(truncateLive(v, d, i), (v | 0) + d / 4 + (i - 3));
  }
  assertEq(mapLive(map, d), 6 + 60 + 4 * d * 2);
}
