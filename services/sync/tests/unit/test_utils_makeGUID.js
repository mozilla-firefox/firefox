function run_test() {
  _("Make sure makeGUID makes guids of the right length/characters");
  _("Create a bunch of guids to make sure they don't conflict");
  // One assertion per property over all the GUIDs keeps the log small.
  let guids = Array.from({ length: 1000 }, () => Utils.makeGUID());

  // Verify that each GUID is 12 base64url characters, which URL encoding
  // leaves unchanged.
  Assert.deepEqual(
    guids.filter(g => !/^[a-zA-Z0-9_-]{12}$/.test(g)),
    []
  );

  // Verify that Utils.checkGUID() correctly identifies them as valid.
  Assert.deepEqual(
    guids.filter(g => !Utils.checkGUID(g)),
    []
  );

  // Verify uniqueness within our sample of 1000. This could cause random
  // failures, but they should be extremely rare. Otherwise we'd have a
  // problem with GUID collisions.
  Assert.equal(new Set(guids).size, guids.length);

  _("Make sure checkGUID fails for invalid GUIDs");
  Assert.ok(!Utils.checkGUID(undefined));
  Assert.ok(!Utils.checkGUID(null));
  Assert.ok(!Utils.checkGUID(""));
  Assert.ok(!Utils.checkGUID("blergh"));
  Assert.ok(!Utils.checkGUID("ThisGUIDisWayTooLong"));
  Assert.ok(!Utils.checkGUID("Invalid!!!!!"));
}
