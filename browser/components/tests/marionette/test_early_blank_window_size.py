# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import json
import os

from marionette_harness import MarionetteTestCase

BROWSER_DOC = "chrome://browser/content/browser.xhtml"
PERSISTED_SIZE = [900, 700]


class TestEarlyBlankWindowSize(MarionetteTestCase):
    def tearDown(self):
        self.marionette.quit(in_app=False, clean=True)
        super().tearDown()

    def test_persisted_size_is_restored(self):
        profile_path = self.marionette.profile_path
        self.marionette.quit()

        # Write the size while Firefox is closed, so that no open window can
        # overwrite it.
        width, height = PERSISTED_SIZE
        window = {"width": str(width), "height": str(height), "sizemode": "normal"}
        with open(os.path.join(profile_path, "xulstore.json"), "w") as f:
            json.dump({BROWSER_DOC: {"main-window": window}}, f)

        self.marionette.start_session()

        # The persisted size is the outer size, except on GTK where it is the
        # inner size and these differences are 0.
        with self.marionette.using_context("chrome"):
            size = self.marionette.execute_script(
                """
                const appWin = window.docShell.treeOwner
                  .QueryInterface(Ci.nsIInterfaceRequestor)
                  .getInterface(Ci.nsIAppWindow);
                return [
                  window.innerWidth + appWin.outerToInnerWidthDifferenceInCSSPixels,
                  window.innerHeight + appWin.outerToInnerHeightDifferenceInCSSPixels,
                ];
                """
            )
        self.assertEqual(size, PERSISTED_SIZE)
