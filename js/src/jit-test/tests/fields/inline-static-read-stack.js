// |jit-test| --fast-warmup

// A static getter read by a field initializer runs in the constructor's frame,
// so there is no initializer frame between the getter and the constructor.

class A {
  static get g() {
    return new Error().stack;
  }
  y = A.g;
}

function stackFrames() {
  return new A().y.split("\n").filter(Boolean);
}

for (let i = 0; i < 100; i++) {
  const frames = stackFrames();
  assertEq(frames.length, 4);
  assertEq(frames[0].startsWith("get g@"), true);
  assertEq(frames[1].startsWith("A@"), true);
  assertEq(frames[2].startsWith("stackFrames@"), true);
}
