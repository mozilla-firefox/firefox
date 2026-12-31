"use strict";

add_task(function test_isWindowsDomainMember() {
  Assert.equal(typeof ChromeUtils.isWindowsDomainMember(), "boolean");
});
