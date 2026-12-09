# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import sys
from pathlib import Path

from marionette_driver import Wait

sys.path.append(os.fspath(Path(__file__).parents[0]))
from quota_test_case import QuotaTestCase

BACKGROUND_TASK_PREF = "dom.quotaManager.backgroundTask.enabled"
QM_TESTING_PREF = "dom.quotaManager.testing"
ORIGIN = "https://example.com"

"""
    Origin directories removed once shutdown teardown has begun are moved to
    storage/to-be-removed instead of being deleted. This test ensures that the
    quota manager itself cleans that directory up at the end of its shutdown,
    independently of the Sanitizer, which runs earlier at profile-change-teardown.
"""


class ToBeRemovedDirectoryCleanup(QuotaTestCase):
    def setUp(self):
        super().setUp()

        self.marionette.set_pref(QM_TESTING_PREF, True)
        self.marionette.restart(in_app=True)

        assert self.initStorage()
        assert self.initTemporaryStorage()
        assert self.initTemporaryOrigin("default", ORIGIN)

        self.origin_directory = Path(
            self.getStoragePath(
                self.marionette.instance.profile.profile, ORIGIN, "default", ""
            )
        )
        assert self.origin_directory.exists()

        self.to_be_removed_directory = (
            Path(self.marionette.instance.profile.profile) / "storage" / "to-be-removed"
        )
        assert not self.to_be_removed_directory.exists()

        # Clear the origin only once shutdown has progressed past
        # profile-change-teardown, so that the origin directory is moved to
        # to-be-removed rather than removed directly.
        with self.marionette.using_context(self.marionette.CONTEXT_CHROME):
            self.marionette.execute_script(
                """
                const [origin] = arguments;
                const { AsyncShutdown } = ChromeUtils.importESModule(
                  "resource://gre/modules/AsyncShutdown.sys.mjs"
                );
                AsyncShutdown.profileBeforeChange.addBlocker(
                  "test_to_be_removed_directory_cleanup: clear origin",
                  async () => {
                    const principal =
                      Services.scriptSecurityManager.createContentPrincipalFromOrigin(
                        origin
                      );
                    const request = Services.qms.clearStoragesForPrincipal(principal);
                    await new Promise(resolve => {
                      request.callback = resolve;
                    });
                  }
                );
                """,
                script_args=(ORIGIN,),
            )

    def tearDown(self):
        self.marionette.clear_pref(BACKGROUND_TASK_PREF)
        self.marionette.clear_pref(QM_TESTING_PREF)
        super().tearDown()

    def hasChildren(self, directory):
        return directory.exists() and any(directory.iterdir())

    def test_ensure_cleanup_by_quit(self):
        self.marionette.set_pref(BACKGROUND_TASK_PREF, False)

        self.marionette.quit(in_app=True)

        self.assertFalse(
            self.origin_directory.exists(), "origin directory must disappear"
        )
        self.assertFalse(
            self.hasChildren(self.to_be_removed_directory),
            "to-be-removed must be empty",
        )

        self.marionette.start_session()

    def test_ensure_cleanup_by_quit_with_background_task(self):
        self.marionette.set_pref(BACKGROUND_TASK_PREF, True)

        self.marionette.quit(in_app=True)

        self.assertFalse(
            self.origin_directory.exists(), "origin directory must disappear"
        )
        self.assertTrue(
            self.to_be_removed_directory.exists(),
            "origin directory must have been moved to to-be-removed",
        )
        Wait(self.marionette, timeout=30).until(
            lambda _: not self.hasChildren(self.to_be_removed_directory),
            message="to-be-removed must become empty",
        )

        self.marionette.start_session()
