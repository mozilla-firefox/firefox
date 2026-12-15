// |jit-test| --fuzzing-safe; --baseline-eager; --arm-hwcap=armv7,vfp
function f() {};
f();
f();
f();
try {
    print(disnative(f));
} catch (e) {}
