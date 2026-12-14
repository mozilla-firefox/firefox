// |jit-test| skip-if: !wasmComponentsEnabled()

assertErrorMessage(() => new WebAssembly.Component(), TypeError, /1 argument required/);
assertErrorMessage(() => new WebAssembly.Component(42), TypeError, /first argument must be an ArrayBuffer/);

const bytes = wasmTextToBinary(`(component)`);
const c = new WebAssembly.Component(bytes);

let result;
WebAssembly.instantiate(c).then(r => result = r);
drainJobQueue();
assertEq(result instanceof WebAssembly.ComponentInstance, true);

WebAssembly.instantiate(bytes).then(r => result = r);
drainJobQueue();
assertEq(result.component instanceof WebAssembly.Component, true);
assertEq(result.instance instanceof WebAssembly.ComponentInstance, true);

WebAssembly.compile(bytes).then(r => result = r);
drainJobQueue();
assertEq(result instanceof WebAssembly.Component, true);

function assertDataProp(obj, key, value, writable, enumerable, configurable) {
  assertDeepEq(Object.getOwnPropertyDescriptor(obj, key),
               { value, writable, enumerable, configurable });
}

function settle(promise) {
  assertEq(Object.getPrototypeOf(promise), Promise.prototype);
  let outcome;
  promise.then(value => outcome = { value }, error => outcome = { error });
  drainJobQueue();
  return outcome;
}

function assertRejects(promise, ctor) {
  const { error } = settle(promise);
  assertEq(Object.getPrototypeOf(error), ctor.prototype);
}

const emptyModuleBytes = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
const emptyComponentBytes = new Uint8Array(bytes);

// A component whose only export is a core module with an "answer" export, so
// that the bytes it was compiled from are observable.
const answerBytes = wasmTextToBinary(`(component
  (core module $M (func (export "answer")))
  (export "m" (core module $M))
)`);
function assertAnswerComponent(component) {
  assertEq(Object.getPrototypeOf(component), WebAssembly.Component.prototype);
  const { m } = new WebAssembly.ComponentInstance(component).exports;
  assertEq(WebAssembly.Module.exports(m)[0].name, "answer");
}

// Interface objects.
for (const [name, length, parent, protoParent] of [
  ["Component", 1, Function.prototype, Object.prototype],
  ["ComponentInstance", 1, Function.prototype, Object.prototype],
  ["ComponentError", 0, Error, Error.prototype],
]) {
  const iface = WebAssembly[name];
  assertDataProp(WebAssembly, name, iface, true, false, true);
  assertEq(typeof iface, "function");
  assertEq(Object.getPrototypeOf(iface), parent);
  assertDataProp(iface, "name", name, false, false, true);
  assertDataProp(iface, "length", length, false, false, true);
  assertErrorMessage(() => iface(), TypeError, /without new is forbidden/);
  assertDataProp(iface, "prototype", iface.prototype, false, false, false);
  assertDataProp(iface.prototype, "constructor", iface, true, false, true);
  assertEq(Object.getPrototypeOf(iface.prototype), protoParent);
}
for (const name of ["Component", "ComponentInstance"]) {
  assertDataProp(WebAssembly[name].prototype, Symbol.toStringTag, `WebAssembly.${name}`,
                 false, false, true);
}
for (const name of ["validate", "compile", "instantiate"]) {
  assertDataProp(WebAssembly[name], "length", 1, false, false, true);
}

// ComponentInstance.prototype.exports
{
  const desc = Object.getOwnPropertyDescriptor(WebAssembly.ComponentInstance.prototype, "exports");
  assertEq(desc.enumerable, true);
  assertEq(desc.configurable, true);
  assertEq(desc.set, undefined);
  assertDataProp(desc.get, "name", "get exports", false, false, true);
  assertDataProp(desc.get, "length", 0, false, false, true);
  for (const thisValue of [undefined, null, {}, WebAssembly.ComponentInstance.prototype,
                           new WebAssembly.Instance(new WebAssembly.Module(emptyModuleBytes))]) {
    assertThrowsInstanceOf(() => desc.get.call(thisValue), TypeError);
  }
}

// Non-BufferSource arguments.
for (const argument of [undefined, null, true, "", Symbol(), 1, {}, [], WebAssembly.Module]) {
  assertThrowsInstanceOf(() => new WebAssembly.Component(argument), TypeError);
  assertThrowsInstanceOf(() => WebAssembly.validate(argument), TypeError);
  assertRejects(WebAssembly.compile(argument), TypeError);
}
for (const argument of [undefined, null, true, "", Symbol(), 1, {}, [],
                        WebAssembly.Component, WebAssembly.Component.prototype]) {
  assertRejects(WebAssembly.instantiate(argument), TypeError);
}

// Component bytes are not a core module and vice versa.
assertThrowsInstanceOf(() => new WebAssembly.Module(emptyComponentBytes), WebAssembly.CompileError);
assertEq(Object.getPrototypeOf(settle(WebAssembly.compile(emptyModuleBytes)).value),
         WebAssembly.Module.prototype);
{
  const { value } = settle(WebAssembly.instantiate(emptyModuleBytes));
  assertDeepEq(Object.keys(value).sort(), ["instance", "module"]);
  assertEq(Object.getPrototypeOf(value.module), WebAssembly.Module.prototype);
  assertEq(Object.getPrototypeOf(value.instance), WebAssembly.Instance.prototype);
}

// Malformed and empty bytes.
{
  const malformed = new Uint8Array([...emptyComponentBytes, 0xff, 0xff]);
  assertRejects(WebAssembly.compile(malformed), WebAssembly.CompileError);
  assertRejects(WebAssembly.instantiate(malformed), WebAssembly.CompileError);
  assertRejects(WebAssembly.compile(new Uint8Array()), WebAssembly.CompileError);
  assertThrowsInstanceOf(() => new WebAssembly.Component(new Uint8Array()), WebAssembly.CompileError);
}

// validate
assertEq(WebAssembly.validate(answerBytes), true);
assertEq(WebAssembly.validate(emptyComponentBytes), true);
assertEq(WebAssembly.validate(emptyModuleBytes), true);
for (const invalid of [
  [...emptyComponentBytes, 0xff, 0xff, 0xff],
  [0x00, 0x61, 0x73, 0x6d, 0x0d, 0x00, 0x02, 0x00],
  [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x01, 0x00],
  [],
  [0x00, 0x61, 0x73, 0x6d],
]) {
  assertEq(WebAssembly.validate(new Uint8Array(invalid)), false);
}

// Bytes are copied.
{
  let copy = new Uint8Array(answerBytes);
  const component = new WebAssembly.Component(copy);
  copy.fill(0);
  assertAnswerComponent(component);

  copy = new Uint8Array(answerBytes);
  const compiled = WebAssembly.compile(copy);
  copy.fill(0);
  assertAnswerComponent(settle(compiled).value);

  copy = new Uint8Array(answerBytes);
  const instantiated = WebAssembly.instantiate(copy);
  copy.fill(0);
  const { m } = settle(instantiated).value.instance.exports;
  assertEq(WebAssembly.Module.exports(m)[0].name, "answer");
}

// ArrayBuffer, any ArrayBufferView, resizable and shared buffers are accepted.
{
  const n = answerBytes.length;
  const sources = [
    answerBytes.buffer.slice(0),
    new DataView(answerBytes.buffer),
    new Int8Array(answerBytes.buffer),
  ];
  const resizable = new ArrayBuffer(n, { maxByteLength: n * 2 });
  new Uint8Array(resizable).set(answerBytes);
  sources.push(resizable, new Uint8Array(resizable));
  if (typeof SharedArrayBuffer !== "undefined") {
    const shared = new SharedArrayBuffer(n);
    new Uint8Array(shared).set(answerBytes);
    sources.push(shared, new Uint8Array(shared));
  }
  for (const source of sources) {
    assertEq(WebAssembly.validate(source), true);
    assertAnswerComponent(new WebAssembly.Component(source));
  }

  const component = new WebAssembly.Component(resizable);
  resizable.resize(n * 2);
  assertAnswerComponent(component);
}

// newTarget.prototype is used, with a fallback to Component.prototype.
{
  let component = Reflect.construct(WebAssembly.Component, [answerBytes], WebAssembly.Module);
  assertEq(Object.getPrototypeOf(component), WebAssembly.Module.prototype);
  assertEq(Object.getPrototypeOf(new WebAssembly.ComponentInstance(component).exports.m),
           WebAssembly.Module.prototype);

  component = Reflect.construct(WebAssembly.Component, [answerBytes], function () {}.bind());
  assertEq(Object.getPrototypeOf(component), WebAssembly.Component.prototype);
}

// Compile options.
for (const options of [undefined, null, {}, { builtins: [] }, { builtins: ["js/global"] },
                       { builtins: ["bogus", "js/global"] }, { unrelated: 1 }]) {
  assertEq(Object.getPrototypeOf(new WebAssembly.Component(answerBytes, options)),
           WebAssembly.Component.prototype);
  assertEq(WebAssembly.validate(answerBytes, options), true);
}
{
  const log = [];
  const options = {
    get builtins() {
      log.push("builtins");
      return { [Symbol.iterator]() { log.push("iterator"); return [][Symbol.iterator](); } };
    },
  };
  new WebAssembly.Component(answerBytes, options);
  assertDeepEq(log, ["builtins", "iterator"]);
}
{
  assertRejects(WebAssembly.compile(answerBytes, { builtins: 1 }), TypeError);
  assertRejects(WebAssembly.compile(answerBytes, 1), TypeError);
  assertAnswerComponent(settle(WebAssembly.compile(answerBytes, { builtins: ["js/global"] })).value);

  assertRejects(WebAssembly.instantiate(answerBytes, undefined, { builtins: 1 }), TypeError);
  assertRejects(WebAssembly.instantiate(answerBytes, undefined, 1), TypeError);
  const { value } = settle(WebAssembly.instantiate(answerBytes, undefined, { builtins: ["js/global"] }));
  assertEq(value.instance instanceof WebAssembly.ComponentInstance, true);
}

// instantiate(bytes) resolves to a plain { component, instance } object.
for (const imports of [undefined, {}]) {
  const { value } = settle(WebAssembly.instantiate(answerBytes, imports));
  assertEq(Object.getPrototypeOf(value), Object.prototype);
  assertEq(Object.isExtensible(value), true);
  assertDataProp(value, "component", value.component, true, true, true);
  assertDataProp(value, "instance", value.instance, true, true, true);
  assertDeepEq(Object.keys(value).sort(), ["component", "instance"]);
  assertEq(Object.getPrototypeOf(value.component), WebAssembly.Component.prototype);
  assertEq(Object.getPrototypeOf(value.instance), WebAssembly.ComponentInstance.prototype);
}

// instantiate(Component) resolves to a fresh ComponentInstance each time.
{
  const component = new WebAssembly.Component(answerBytes);
  const a = settle(WebAssembly.instantiate(component)).value;
  const b = settle(WebAssembly.instantiate(component)).value;
  assertEq(Object.getPrototypeOf(a), WebAssembly.ComponentInstance.prototype);
  assertEq(a !== b, true);
  assertEq(a.exports !== b.exports, true);
}

// The imports object is read after instantiate(bytes) returns.
{
  const echoBytes = wasmTextToBinary(`(component (import "echo" (func)))`);
  const log = [];
  const promise = WebAssembly.instantiate(echoBytes, { get echo() { log.push("echo"); return () => {}; } });
  log.push("returned");
  settle(promise);
  assertDeepEq(log, ["returned", "echo"]);
}

// Bad imports reject instead of throwing.
{
  const echoBytes = wasmTextToBinary(`(component (import "echo" (func)))`);
  const echo = new WebAssembly.Component(echoBytes);
  assertRejects(WebAssembly.instantiate(echoBytes), TypeError);
  assertRejects(WebAssembly.instantiate(echoBytes, 42), TypeError);
  assertRejects(WebAssembly.instantiate(echo), TypeError);
  assertRejects(WebAssembly.instantiate(echo, 42), TypeError);
}

// ComponentError
{
  const { ComponentError } = WebAssembly;
  assertDataProp(ComponentError.prototype, "name", "ComponentError", true, false, true);
  assertEq(Object.hasOwn(ComponentError.prototype, Symbol.toStringTag), false);

  const desc = Object.getOwnPropertyDescriptor(ComponentError.prototype, "data");
  assertEq(desc.enumerable, true);
  assertEq(desc.configurable, true);
  assertEq(desc.set, undefined);
  assertDataProp(desc.get, "name", "get data", false, false, true);
  assertDataProp(desc.get, "length", 0, false, false, true);
  for (const thisValue of [undefined, null, {}, new Error(), new WebAssembly.RuntimeError()]) {
    assertThrowsInstanceOf(() => desc.get.call(thisValue), TypeError);
  }

  let error = new ComponentError();
  assertEq(Object.getPrototypeOf(error), ComponentError.prototype);
  assertEq(error.message, "");
  assertEq(error.data, undefined);
  assertEq(Object.hasOwn(error, "data"), false);

  const payload = { a: 1 };
  error = new ComponentError("failed", payload);
  assertEq(error.message, "failed");
  assertEq(error.data, payload);
  assertEq(String(error), "ComponentError: failed");

  error = new ComponentError({ toString() { return "coerced"; } }, 42);
  assertEq(error.message, "coerced");
  assertEq(error.data, 42);
  assertThrowsInstanceOf(() => new ComponentError(Symbol()), TypeError);

  // `data` is not an options object, so `cause` is never read from it.
  const data = { get cause() { throw new Error("cause read"); } };
  error = new ComponentError("message", data);
  assertEq(error.data, data);
  assertEq(Object.hasOwn(error, "cause"), false);

  // `data` and the argument after it are not the non-standard fileName and
  // lineNumber arguments.
  const [error2, line] = [new ComponentError("message", "data", 42), new Error().lineNumber];
  assertEq(error2.data, "data");
  assertEq(error2.fileName.endsWith("js-api.js"), true);
  assertEq(error2.lineNumber, line);

  assertEq(Error.isError(error2), true);
}
