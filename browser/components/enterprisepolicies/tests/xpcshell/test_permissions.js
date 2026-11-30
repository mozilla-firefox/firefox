/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

function URI(str) {
  return Services.io.newURI(str);
}

add_task(async function test_setup_preexisting_permissions() {
  // Pre-existing ALLOW permissions that should be overridden
  // with DENY.

  // No ALLOW -> DENY override for popup and install permissions,
  // because their policies only supports the Allow parameter.

  PermissionTestUtils.add(
    "https://www.pre-existing-allow.com",
    "camera",
    Ci.nsIPermissionManager.ALLOW_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-allow.com",
    "microphone",
    Ci.nsIPermissionManager.ALLOW_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-allow.com",
    "geo",
    Ci.nsIPermissionManager.ALLOW_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-allow.com",
    "desktop-notification",
    Ci.nsIPermissionManager.ALLOW_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-allow.com",
    "autoplay-media",
    Ci.nsIPermissionManager.ALLOW_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-allow.com",
    "xr",
    Ci.nsIPermissionManager.ALLOW_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-allow.com",
    "clipboard-read",
    Ci.nsIPermissionManager.ALLOW_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );

  // Pre-existing DENY permissions that should be overridden
  // with ALLOW.

  PermissionTestUtils.add(
    "https://www.pre-existing-deny.com",
    "camera",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-deny.com",
    "microphone",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-deny.com",
    "geo",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-deny.com",
    "desktop-notification",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-deny.com",
    "autoplay-media",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-deny.com",
    "xr",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.pre-existing-deny.com",
    "clipboard-read",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
});

add_task(async function test_setup_activate_policies() {
  await setupPolicyEngineWithJson({
    policies: {
      Permissions: {
        Camera: {
          Allow: ["https://www.allow.com", "https://www.pre-existing-deny.com"],
          Block: ["https://www.deny.com", "https://www.pre-existing-allow.com"],
        },
        Microphone: {
          Allow: ["https://www.allow.com", "https://www.pre-existing-deny.com"],
          Block: ["https://www.deny.com", "https://www.pre-existing-allow.com"],
        },
        Location: {
          Allow: ["https://www.allow.com", "https://www.pre-existing-deny.com"],
          Block: ["https://www.deny.com", "https://www.pre-existing-allow.com"],
        },
        Notifications: {
          Allow: ["https://www.allow.com", "https://www.pre-existing-deny.com"],
          Block: ["https://www.deny.com", "https://www.pre-existing-allow.com"],
        },
        Autoplay: {
          Allow: ["https://www.allow.com", "https://www.pre-existing-deny.com"],
          Block: ["https://www.deny.com", "https://www.pre-existing-allow.com"],
        },
        VirtualReality: {
          Allow: ["https://www.allow.com", "https://www.pre-existing-deny.com"],
          Block: ["https://www.deny.com", "https://www.pre-existing-allow.com"],
        },
        ScreenShare: {
          Allow: ["https://www.allow.com", "https://www.pre-existing-deny.com"],
          Block: ["https://www.deny.com", "https://www.pre-existing-allow.com"],
        },
        Clipboard: {
          Allow: ["https://www.allow.com", "https://www.pre-existing-deny.com"],
          Block: ["https://www.deny.com", "https://www.pre-existing-allow.com"],
        },
      },
    },
  });
  equal(
    Services.policies.status,
    Ci.nsIEnterprisePolicies.ACTIVE,
    "Engine is active"
  );
});

function checkPermission(url, expected, permissionName) {
  let expectedValue = Ci.nsIPermissionManager[`${expected}_ACTION`];
  let uri = Services.io.newURI(`https://www.${url}`);

  equal(
    PermissionTestUtils.testPermission(uri, permissionName),
    expectedValue,
    `Correct (${permissionName}=${expected}) for URL ${url}`
  );

  if (expected != "UNKNOWN") {
    let permission = PermissionTestUtils.getPermissionObject(
      uri,
      permissionName,
      true
    );
    ok(permission, "Permission object exists");
    equal(
      permission.expireType,
      Ci.nsIPermissionManager.EXPIRE_POLICY,
      "Permission expireType is correct"
    );
  }
}

function checkAllPermissionsForType(type, typeSupportsDeny = true) {
  checkPermission("allow.com", "ALLOW", type);
  checkPermission("unknown.com", "UNKNOWN", type);
  checkPermission("pre-existing-deny.com", "ALLOW", type);

  if (typeSupportsDeny) {
    checkPermission("deny.com", "DENY", type);
    checkPermission("pre-existing-allow.com", "DENY", type);
  }
}

add_task(async function test_camera_policy() {
  checkAllPermissionsForType("camera");
});

add_task(async function test_microphone_policy() {
  checkAllPermissionsForType("microphone");
});

add_task(async function test_location_policy() {
  checkAllPermissionsForType("geo");
});

add_task(async function test_notifications_policy() {
  checkAllPermissionsForType("desktop-notification");
});

add_task(async function test_autoplay_policy() {
  checkAllPermissionsForType("autoplay-media");
});

add_task(async function test_xr_policy() {
  checkAllPermissionsForType("xr");
});

add_task(async function test_clipboard_policy() {
  checkAllPermissionsForType("clipboard-read");
});

add_task(async function test_change_permission() {
  // Checks that changing a permission will still retain the
  // value set through the engine.
  PermissionTestUtils.add(
    "https://www.allow.com",
    "camera",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.allow.com",
    "microphone",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.allow.com",
    "geo",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.allow.com",
    "desktop-notification",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.allow.com",
    "autoplay-media",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.allow.com",
    "xr",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.allow.com",
    "screen",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.allow.com",
    "clipboard-read",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );

  checkPermission("allow.com", "ALLOW", "camera");
  checkPermission("allow.com", "ALLOW", "microphone");
  checkPermission("allow.com", "ALLOW", "geo");
  checkPermission("allow.com", "ALLOW", "desktop-notification");
  checkPermission("allow.com", "ALLOW", "autoplay-media");
  checkPermission("allow.com", "ALLOW", "xr");
  checkPermission("allow.com", "ALLOW", "screen");
  checkPermission("allow.com", "ALLOW", "clipboard-read");

  // Also change one un-managed permission to make sure it doesn't
  // cause any problems to the policy engine or the permission manager.
  PermissionTestUtils.add(
    "https://www.unmanaged.com",
    "camera",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.unmanaged.com",
    "microphone",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.unmanaged.com",
    "geo",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.unmanaged.com",
    "desktop-notification",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.unmanaged.com",
    "autoplay-media",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.unmanaged.com",
    "xr",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.unmanaged.com",
    "screen",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
  PermissionTestUtils.add(
    "https://www.unmanaged.com",
    "clipboard-read",
    Ci.nsIPermissionManager.DENY_ACTION,
    Ci.nsIPermissionManager.EXPIRE_SESSION
  );
});

add_task(async function test_setup_trackingprotection() {
  await setupPolicyEngineWithJson({
    policies: {
      EnableTrackingProtection: {
        Exceptions: ["https://www.allow.com"],
      },
    },
  });
  equal(
    Services.policies.status,
    Ci.nsIEnterprisePolicies.ACTIVE,
    "Engine is active"
  );
});

add_task(async function test_trackingprotection() {
  checkPermission("allow.com", "ALLOW", "trackingprotection");
});

// This seems a little out of place, but it's really a cookie
// permission, not cookies per say.
add_task(async function test_cookie_allow_session() {
  await setupPolicyEngineWithJson({
    policies: {
      Cookies: {
        AllowSession: ["https://allowsession.example.com"],
      },
    },
  });
  equal(
    PermissionTestUtils.testPermission(
      URI("https://allowsession.example.com"),
      "cookie"
    ),
    Ci.nsICookiePermission.ACCESS_SESSION
  );
});

// This again seems out of place, but AutoLaunchProtocolsFromOrigins
// is all permissions.
add_task(async function test_autolaunchprotocolsfromorigins() {
  await setupPolicyEngineWithJson({
    policies: {
      AutoLaunchProtocolsFromOrigins: [
        {
          allowed_origins: ["https://allowsession.example.com"],
          protocol: "test-protocol",
        },
      ],
    },
  });
  equal(
    PermissionTestUtils.testPermission(
      URI("https://allowsession.example.com"),
      "open-protocol-handler^test-protocol"
    ),
    Ci.nsIPermissionManager.ALLOW_ACTION
  );
});

// This again seems out of place, but PasswordManagerExceptions
// is all permissions.
add_task(async function test_passwordmanagerexceptions() {
  await setupPolicyEngineWithJson({
    policies: {
      PasswordManagerExceptions: ["https://pwexception.example.com"],
    },
  });
  equal(
    PermissionTestUtils.testPermission(
      URI("https://pwexception.example.com"),
      "login-saving"
    ),
    Ci.nsIPermissionManager.DENY_ACTION
  );
});

// This again seems out of place, but HttpAllowlist
// is all permissions.
add_task(async function test_httpsonly_exceptions() {
  await setupPolicyEngineWithJson({
    policies: {
      HttpAllowlist: ["https://http.example.com"],
    },
  });
  equal(
    PermissionTestUtils.testPermission(
      URI("https://http.example.com"),
      "https-only-load-insecure"
    ),
    Ci.nsIPermissionManager.ALLOW_ACTION
  );
});

// SanitizeOnShutdown.Exceptions sets the persist-data-on-shutdown permission
// that exempts a site from clear-on-shutdown (Bug 2049937).
add_task(async function test_sanitizeonshutdown_exceptions() {
  await setupPolicyEngineWithJson({
    policies: {
      SanitizeOnShutdown: {
        Cookies: true,
        Exceptions: ["https://persist.example.com"],
      },
    },
  });
  equal(
    Services.policies.status,
    Ci.nsIEnterprisePolicies.ACTIVE,
    "Engine is active"
  );

  let uri = URI("https://persist.example.com");
  equal(
    PermissionTestUtils.testPermission(uri, "persist-data-on-shutdown"),
    Ci.nsIPermissionManager.ALLOW_ACTION,
    "Exception site has a persist-data-on-shutdown ALLOW permission"
  );
  let permission = PermissionTestUtils.getPermissionObject(
    uri,
    "persist-data-on-shutdown",
    true
  );
  ok(permission, "Permission object exists");
  equal(
    permission.expireType,
    Ci.nsIPermissionManager.EXPIRE_POLICY,
    "Permission expireType is EXPIRE_POLICY"
  );
});

// Backwards-compat shim (Bug 2051574): when SanitizeOnShutdown.Exceptions is
// not set, Cookies.Allow also grants persist-data-on-shutdown so legacy
// configurations keep exempting sites from clear-on-shutdown.
add_task(async function test_cookies_allow_persists_on_shutdown_compat() {
  await setupPolicyEngineWithJson({
    policies: {
      Cookies: {
        Allow: ["https://cookieallow.example.com"],
      },
    },
  });
  let uri = URI("https://cookieallow.example.com");
  equal(
    PermissionTestUtils.testPermission(uri, "cookie"),
    Ci.nsIPermissionManager.ALLOW_ACTION,
    "Cookies.Allow sets the cookie permission"
  );
  equal(
    PermissionTestUtils.testPermission(uri, "persist-data-on-shutdown"),
    Ci.nsIPermissionManager.ALLOW_ACTION,
    "Cookies.Allow also sets persist-data-on-shutdown for backwards compat"
  );
  let permission = PermissionTestUtils.getPermissionObject(
    uri,
    "persist-data-on-shutdown",
    true
  );
  ok(permission, "Permission object exists");
  equal(
    permission.expireType,
    Ci.nsIPermissionManager.EXPIRE_POLICY,
    "Permission expireType is EXPIRE_POLICY"
  );
});

// Once SanitizeOnShutdown.Exceptions is set, the admin has adopted the new
// mechanism, so the Cookies.Allow compat shim must not also write
// persist-data-on-shutdown (Bug 2051574).
add_task(async function test_cookies_allow_no_persist_when_exceptions_set() {
  await setupPolicyEngineWithJson({
    policies: {
      Cookies: {
        Allow: ["https://cookieonly.example.com"],
      },
      SanitizeOnShutdown: {
        Cookies: true,
        Exceptions: ["https://persist.example.com"],
      },
    },
  });
  let cookieUri = URI("https://cookieonly.example.com");
  equal(
    PermissionTestUtils.testPermission(cookieUri, "cookie"),
    Ci.nsIPermissionManager.ALLOW_ACTION,
    "Cookies.Allow still sets the cookie permission"
  );
  equal(
    PermissionTestUtils.testPermission(cookieUri, "persist-data-on-shutdown"),
    Ci.nsIPermissionManager.UNKNOWN_ACTION,
    "Cookies.Allow does not set persist-data-on-shutdown when " +
      "SanitizeOnShutdown.Exceptions is present"
  );
  let exceptionUri = URI("https://persist.example.com");
  equal(
    PermissionTestUtils.testPermission(
      exceptionUri,
      "persist-data-on-shutdown"
    ),
    Ci.nsIPermissionManager.ALLOW_ACTION,
    "SanitizeOnShutdown.Exceptions sets persist-data-on-shutdown"
  );
});

// A host and its trailing dot form are distinct permission origins.
add_task(async function test_trailing_dot_host() {
  await setupPolicyEngineWithJson({
    policies: {
      Permissions: {
        Notifications: {
          Allow: ["https://dot-allow.example.com."],
          Block: ["https://dot-block.example.com"],
        },
        Camera: {
          Block: ["https://127.0.0.1"],
        },
      },
    },
  });

  equal(
    PermissionTestUtils.testPermission(
      URI("https://dot-block.example.com."),
      "desktop-notification"
    ),
    Ci.nsIPermissionManager.DENY_ACTION,
    "A blocked bare host is also denied on its trailing dot form"
  );

  equal(
    PermissionTestUtils.testPermission(
      URI("https://dot-allow.example.com"),
      "desktop-notification"
    ),
    Ci.nsIPermissionManager.ALLOW_ACTION,
    "An allowed trailing dot host is also allowed on its bare form"
  );

  equal(
    PermissionTestUtils.testPermission(URI("https://127.0.0.1"), "camera"),
    Ci.nsIPermissionManager.DENY_ACTION,
    "An IP address site list entry still gets its permission"
  );

  let { isTrailingDotPolicyDuplicate } = ChromeUtils.importESModule(
    "resource://gre/modules/PoliciesHelpers.sys.mjs"
  );
  for (let [origin, expected] of [
    ["https://dot-block.example.com.", true],
    ["https://dot-block.example.com", false],
  ]) {
    equal(
      isTrailingDotPolicyDuplicate(
        PermissionTestUtils.getPermissionObject(
          URI(origin),
          "desktop-notification",
          true
        )
      ),
      expected,
      `A permission list skips ${origin}: ${expected}`
    );
  }
});
