// |jit-test| --no-avx; --no-blinterp

const duration = Reflect.construct(Temporal.Duration, [1], new Proxy(function () {}, {
  get() {
    /[acfhklmpqsuvxz]/.test("b".repeat(1024));
    return Temporal.Duration.prototype;
  }
}));
Temporal.Duration.from(duration);
