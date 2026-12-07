// |jit-test| --setpref=experimental.promise_ispromise

assertEq(Promise.isPromise(), false);
assertEq(Promise.isPromise(null), false);
assertEq(Promise.isPromise(123), false);
assertEq(Promise.isPromise({}), false);
assertEq(Promise.isPromise({ then() {} }), false);
const throwingThenable = {
  get then() {
    throw new Error("Promise.isPromise must not read then");
  },
};
assertEq(Promise.isPromise(throwingThenable), false);
assertEq(Promise.isPromise(Object.create(Promise.prototype)), false);

const promise = Promise.resolve();
assertEq(Promise.isPromise(promise), true);
assertEq(Promise.isPromise(new Proxy(promise, {})), false);

const rejected = Promise.reject();
rejected.catch(() => {});
assertEq(Promise.isPromise(rejected), true);
assertEq(Promise.isPromise(new Proxy(rejected, {})), false);

class PromiseSubclass extends Promise {}
assertEq(Promise.isPromise(PromiseSubclass.resolve()), true);

async function asyncFunction() {}
assertEq(Promise.isPromise(asyncFunction), false);
assertEq(Promise.isPromise(asyncFunction()), true);

const g = newGlobal({ newCompartment: true });
const wrapped = g.eval("Promise.resolve()");
assertEq(Promise.isPromise(wrapped), true);
nukeCCW(wrapped);
assertEq(Promise.isPromise(wrapped), false);
