# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import importlib.util
import io
import os
import shutil
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from textwrap import dedent

import mozunit

TOPSRCDIR = Path(__file__).resolve().parents[5]
SCRIPT = TOPSRCDIR / "browser/locales/generate_ini.py"

spec = importlib.util.spec_from_file_location("generate_ini", SCRIPT)
generate_ini = importlib.util.module_from_spec(spec)
spec.loader.exec_module(generate_ini)

VARIABLES = {"BrandShortName": "Firefox Nightly"}

EN_US = """
updater-window-title = { $BrandShortName } Update
updater-installing-message = { $BrandShortName } is installing your updates
updater-maintenance-service-description = The Mozilla Maintenance Service
"""


class TestGenerateUpdaterIni(unittest.TestCase):
    """
    Unit tests for generate_ini.py, converting updater.ftl to updater.ini.
    """

    def setUp(self):
        self.tmpdir = tempfile.mkdtemp()
        self.en_us = os.path.join(self.tmpdir, "en-US.ftl")
        self.locale = os.path.join(self.tmpdir, "locale.ftl")

    def tearDown(self):
        shutil.rmtree(self.tmpdir)

    def write(self, path, content):
        with open(path, "w", encoding="utf-8") as fp:
            fp.write(dedent(content))

    def convert(self, locale=None, en_us=EN_US):
        """
        Returns a (dict of INI values by key, warnings) tuple.
        """
        self.write(self.en_us, en_us)
        if locale is not None:
            self.write(self.locale, locale)
        stderr = io.StringIO()
        with redirect_stderr(stderr):
            output = generate_ini.generate_ini_section(
                self.locale, self.en_us, VARIABLES
            )
        lines = output.splitlines()
        self.assertEqual(lines[0], "[Strings]")
        strings = dict(line.split("=", 1) for line in lines[1:])
        self.assertEqual(list(strings), list(generate_ini.INI_KEYS))
        return strings, stderr.getvalue()

    def test_translation(self):
        strings, warnings = self.convert(
            """
            updater-window-title = Aggiornamento di { $BrandShortName }
            updater-installing-message =
                { $BrandShortName } sta installando
                gli aggiornamenti{ " " }
            updater-maintenance-service-description = Il servizio { "{" }Mozilla{ "}" }
            """
        )
        self.assertEqual(strings["Title"], "Aggiornamento di Firefox Nightly")
        self.assertEqual(
            strings["Info"], "Firefox Nightly sta installando gli aggiornamenti"
        )
        self.assertEqual(
            strings["MozillaMaintenanceDescription"], "Il servizio {Mozilla}"
        )
        self.assertEqual(warnings, "")

    def test_whitespace(self):
        strings, warnings = self.convert(
            """
            updater-window-title = Mise à jour  de { $BrandShortName } !
            updater-installing-message =
                { $BrandShortName } installe :
                    les mises à jour
            updater-maintenance-service-description =
                Première ligne

                deuxième ligne
            """
        )
        # ASCII whitespace is collapsed, but non-breaking spaces are preserved.
        self.assertEqual(strings["Title"], "Mise à jour de Firefox Nightly !")
        self.assertEqual(strings["Info"], "Firefox Nightly installe : les mises à jour")
        # A blank line is replaced with a single space too.
        self.assertEqual(
            strings["MozillaMaintenanceDescription"], "Première ligne deuxième ligne"
        )
        self.assertEqual(warnings, "")

    def test_missing_file_and_messages(self):
        strings, warnings = self.convert()
        self.assertEqual(strings["Title"], "Firefox Nightly Update")
        self.assertEqual(
            strings["MozillaMaintenanceDescription"], "The Mozilla Maintenance Service"
        )

        strings, warnings = self.convert(
            "updater-window-title = Aggiornamento di { $BrandShortName }\n"
        )
        self.assertEqual(strings["Title"], "Aggiornamento di Firefox Nightly")
        self.assertEqual(strings["Info"], "Firefox Nightly is installing your updates")
        # Missing messages fall back silently, like in any other Fluent file.
        self.assertEqual(warnings, "")

    def test_complex_messages_fallback(self):
        cases = {
            "selector": (
                """
                updater-window-title =
                    { $count ->
                       *[other] Aggiornamento
                    }
                """,
                "updater-window-title uses unsupported syntax: SelectExpression",
            ),
            "unknown variable": (
                "updater-window-title = Aggiornamento di { $AppName }\n",
                "updater-window-title uses unsupported syntax: VariableReference",
            ),
            "term": (
                "updater-window-title = Aggiornamento di { -brand-short-name }\n",
                "updater-window-title uses unsupported syntax: TermReference",
            ),
            "message reference": (
                "updater-window-title = { other-message }\n",
                "updater-window-title uses unsupported syntax: MessageReference",
            ),
            "attribute only": (
                """
                updater-window-title =
                    .label = Aggiornamento
                """,
                "updater-window-title has no value",
            ),
            "empty": (
                'updater-window-title = { "" }\n',
                "updater-window-title is empty",
            ),
        }
        for name, (locale, warning) in cases.items():
            with self.subTest(name):
                strings, warnings = self.convert(locale)
                self.assertEqual(strings["Title"], "Firefox Nightly Update")
                self.assertIn(warning, warnings)

    def test_control_characters(self):
        strings, warnings = self.convert(
            """
            updater-window-title = Aggiornamento{ "\\u000D" }di{ "\\u000D\\u000A" }Firefox
            updater-installing-message = Firefox{ "\\u0000" }sta installando
            """
        )
        # CR is a line break for the updater, so it's replaced like LF.
        self.assertEqual(strings["Title"], "Aggiornamento di Firefox")
        # Other control characters, e.g. NUL, fall back to en-US.
        self.assertEqual(strings["Info"], "Firefox Nightly is installing your updates")
        self.assertIn(
            "updater-installing-message contains control characters", warnings
        )

    def test_invalid_reference(self):
        with self.assertRaisesRegex(
            generate_ini.InvalidReference, "Missing en-US file"
        ):
            generate_ini.generate_ini_section(self.locale, self.en_us, VARIABLES)
        with self.assertRaisesRegex(generate_ini.InvalidReference, "Invalid syntax"):
            self.convert(en_us=EN_US + "updater-broken = { $BrandShortName\n")
        with self.assertRaisesRegex(
            generate_ini.InvalidReference, "Missing updater-installing-message"
        ):
            self.convert(en_us="updater-window-title = Update\n")
        with self.assertRaisesRegex(
            generate_ini.InvalidReference, "unsupported syntax: TermReference"
        ):
            self.convert(
                en_us=EN_US.replace("{ $BrandShortName } Update", "{ -brand-name }")
            )

    def test_in_tree_file(self):
        output = generate_ini.generate_ini_section(
            generate_ini.EN_US_FTL, generate_ini.EN_US_FTL, VARIABLES
        )
        self.assertNotIn("{", output)
        self.assertIn("Title=Firefox Nightly Update\n", output)
        self.assertIn(
            " version of Mozilla Firefox on your computer. Keeping Firefox ", output
        )
        self.assertEqual(len(output.splitlines()), len(generate_ini.INI_KEYS) + 1)


if __name__ == "__main__":
    mozunit.main()
