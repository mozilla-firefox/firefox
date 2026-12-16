// A valid 320x240 VP9 keyframe.
const reinitKey = decodeBase64(
  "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"
);
// A valid inter frame referencing reinitKey.
const reinitFirstInter = decodeBase64(
  "hgBAkmCBegAAEGDVQABZp3gx3RtBXi2NiVfVapDPOY/5DRQApSC25bixSNQV5mw5MEITfwA="
);
// A crafted inter frame whose references become stale after flush.
const reinitInter = decodeBase64(
  "hgBAkogAVqAAA2AAAG2sOP/3eJOFIKNl7KlCENYnZ2aoZbwdpgT4VOb4hOITwhEuSZXvSJW2osd6ZMST2lJV2FMxa5wO5or2gpoYnwHoW7fbaVCY58IYpwAupxkRa717ahcybQv0vfsNctLxS2fXaDKcyI4wFCPYQGqk5+4P3IaURvCYL71TyJJubW8P6N9J7Kc1Ybld8Et9YRZXCKeIZ1QukqsBCLza2xWp9A5adAXQ9dCgnsPoXJTyW7aUW55GSGpgR+a1DCnKjt+x5qIJVRzDp5BFSCZSb6cscL7pzotauGmLUYOw5/O8wrrQshaBfmfz/aIBT1iQjsQw5fMqkeff14LiK1nF+fAcPwp2R4/k71isnaOUp1uXPsj3Q6fKiFyeeigS2WVtkKTYYs6pbsX6VizQFfVX9Fy2MoTS36dPiH8KVLQH7Ur02AWqGIAw7miGzH0LgsmYzhPlpr9VXiFEyx1Wxc2hEw9yJPhdmMpfpgUwDXIMA4sqR5h09Ph5RLzc92qdfuP6Mj82kqJieGS3V3tHFQfbDyQFZDg21EJ4mlGkDlBHEz55Yc+ZHClF3T9nh2E+/eQmnYl+0ubsPBwwXs1aO2VsOVUeVSM4yUMW7FX9NT1w4N3wioQCkX/Ud2GJslKm8xzfOqSxBtEbPJZERq5PI2SWoBtMYXCVYhCtCMtyJvXo/RhixIcjLLfBR8E6iqjqjpIIGrD7gSDVmqOLCFXYPEGwjyQGlaaE7p0RUkhepDnrW/F366s0n/iGCsSLMEAy3PnJ6HwqEM1kqu6kKbVGAnXTwE3UHaMYd50IkYLTTAUx7vHvDJ0Wfld735x8oeKEG93mfyF7YraGSigutTAq390SbN058uSncRwOD4kQVH4LgKNCdxUTt6GcNm5BuWSGwJ+Rd2YdQlBAfRTt2FVEnBFtgXt1bF0t1glvSm3nVJ2k+s2zw7j0uMt55flYVKNtSJNLppUCpmM0+aKLAbLup2A7SnXaN0UIJDN4gpYuR2TQ/gaRMDqCKYfDsR/HC4rKK5CX4XmTk7dRv75wiYu6NfvppqCnP1ZZ7Fd6HOFurP7Y6+VJRGTn7QAA"
);

// A large displayAspectWidth makes the decoder decode on several frame
// threads, which the flush path under test needs. The thread count is capped
// by the number of CPUs, so a machine with too few CPUs uses a single thread.
const config = {
  codec: "vp09.00.10.08",
  codedWidth: 320,
  codedHeight: 240,
  displayAspectWidth: 2560,
  displayAspectHeight: 240,
  hardwareAcceleration: "prefer-software",
};

function decodeBase64(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, byte => byte.charCodeAt(0));
}

function chunk(type, timestamp, data) {
  return new EncodedVideoChunk({ type, timestamp, data });
}

// Runs attempt() `count` times, then ends the test. An attempt rejects only if
// the decoder fails before it reaches the flush path under test. Keep
// reftest-wait set then, so that the test fails by timeout instead of passing.
async function runAttempts(attempt, count) {
  try {
    for (let i = 0; i < count; ++i) {
      await attempt();
    }
  } catch (e) {
    dump(`${document.URL}: attempt failed: ${e}\n`);
    return;
  }
  document.documentElement.removeAttribute("class");
}
