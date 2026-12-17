# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import os
import sys
import unittest

import buildconfig
from mozpack.unify import merge_license_credits
from mozunit import main

sys.path.append(os.path.join(buildconfig.topsrcdir, "toolkit", "content"))

from gen_license_html import credits, render  # noqa: E402

TEMPLATE = os.path.join(
    buildconfig.topsrcdir, "toolkit", "content", "license.html.mako"
)


def component(name, purl=None, **fields):
    return {"bom-ref": name, "name": name, "purl": purl, **fields}


SBOM = {
    "components": [
        component(
            "dav1d",
            "pkg:generic/dav1d@38b9354076e9a1e3a8277a0a79ca5fac5f059b36",
            version="38b9354076e9a1e3a8277a0a79ca5fac5f059b36",
            licenses=[{"license": {"id": "BSD-2-Clause"}}],
            externalReferences=[
                {"type": "vcs", "url": "https://code.videolan.org/videolan/dav1d"}
            ],
        ),
        component(
            "Skia",
            "pkg:github/google/skia@m148",
            version="m148",
            licenses=[{"license": {"name": "Skia License"}}],
        ),
        component(
            "serde",
            "pkg:cargo/serde@1.0.228",
            version="1.0.228",
            licenses=[{"expression": "MIT OR Apache-2.0"}],
            externalReferences=[
                {"type": "vcs", "url": "https://github.com/serde-rs/serde"},
                {"type": "website", "url": "https://serde.rs"},
            ],
        ),
        component("redux", "pkg:npm/redux@4.1.2", version="4.1.2"),
        component(
            "androidx.core:core",
            "pkg:maven/androidx.core/core@1.15.0",
            version="1.15.0",
        ),
        component("Acorn License"),
        component("<b>", "pkg:cargo/%3Cb%3E@1", version="1"),
    ]
}


class TestCredits(unittest.TestCase):
    def setUp(self):
        self.groups = {group["id"]: group for group in credits(SBOM)}

    def names(self, group):
        return [c["name"] for c in self.groups[group]["components"]]

    def test_grouped_by_package_url_type(self):
        self.assertEqual(
            list(self.groups),
            ["credits-libraries", "credits-cargo", "credits-npm", "credits-maven"],
        )
        self.assertEqual(self.names("credits-libraries"), ["dav1d", "Skia"])
        self.assertEqual(self.names("credits-cargo"), ["&lt;b&gt;", "serde"])
        self.assertEqual(self.names("credits-npm"), ["redux"])
        self.assertEqual(self.names("credits-maven"), ["androidx.core:core"])

    def test_components_without_package_url_are_left_out(self):
        names = {c["name"] for g in self.groups.values() for c in g["components"]}
        self.assertNotIn("Acorn License", names)

    def test_fields(self):
        dav1d, skia = self.groups["credits-libraries"]["components"]
        self.assertEqual(
            dav1d,
            {
                "name": "dav1d",
                "version": "38b9354076e9",
                "license": "BSD-2-Clause",
                "url": "https://code.videolan.org/videolan/dav1d",
            },
        )
        self.assertEqual(skia["version"], "m148")
        self.assertEqual(skia["license"], "Skia License")
        self.assertEqual(skia["url"], "")
        serde = self.groups["credits-cargo"]["components"][1]
        self.assertEqual(serde["url"], "https://serde.rs")
        self.assertEqual(serde["license"], "MIT OR Apache-2.0")

    def test_empty_sbom_has_no_groups(self):
        self.assertEqual(credits({}), [])


class TestEntryPoints(unittest.TestCase):
    def test_main_with_credits_takes_the_sbom_after_licenses_json(self):
        import inspect

        import gen_license_html

        plain = list(inspect.signature(gen_license_html.main).parameters)
        with_credits = list(
            inspect.signature(gen_license_html.main_with_credits).parameters
        )
        self.assertEqual(plain[:3], ["output", "template_path", "licenses_path"])
        self.assertEqual(with_credits[:4], [*plain[:3], "sbom_path"])
        self.assertEqual(with_credits[4:], plain[3:])


class TestRender(unittest.TestCase):
    def test_section_only_with_credits(self):
        page = render(TEMPLATE, [], {})
        self.assertNotIn("open-source-software", page)

        page = render(TEMPLATE, [], {}, credit_groups=credits(SBOM))
        self.assertIn('<a href="#open-source-software">', page)
        self.assertIn(
            '<td><a href="https://serde.rs">serde</a></td>\n'
            "          <td>1.0.228</td>\n"
            "          <td><code>MIT OR Apache-2.0</code></td>",
            page,
        )
        self.assertIn(
            "<td>redux</td>\n          <td>4.1.2</td>\n          <td></td>", page
        )


class TestUnify(unittest.TestCase):
    def page(self, *excluded):
        sbom = {
            "components": [c for c in SBOM["components"] if c["name"] not in excluded]
        }
        return render(TEMPLATE, [], {}, credit_groups=credits(sbom)).encode()

    def test_merges_the_credits_of_both_architectures(self):
        x64 = self.page("serde")
        aarch64 = self.page("<b>", "Skia")
        self.assertNotEqual(x64, aarch64)
        for pages in ((x64, aarch64), (aarch64, x64)):
            self.assertEqual(merge_license_credits(*pages), self.page())

    def test_differences_outside_the_credits_are_not_merged(self):
        other = self.page().replace(b"Trademarks", b"Trade marks")
        self.assertIsNone(merge_license_credits(self.page("serde"), other))
        self.assertIsNone(merge_license_credits(b"a", b"b"))

    def test_different_groups_are_not_merged(self):
        self.assertIsNone(
            merge_license_credits(self.page("redux"), self.page("androidx.core:core"))
        )


if __name__ == "__main__":
    main()
