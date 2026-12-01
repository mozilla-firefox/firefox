for (var i = 0; i < 100; i++) {
  oomTest(function () {
    (function () {
      try {
        return Object.keys(function() {}).length;
      } catch (e) {}
    })();
  });
}
