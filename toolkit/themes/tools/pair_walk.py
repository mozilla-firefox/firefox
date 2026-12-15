#!/usr/bin/env python3
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.
"""List the foregrounds that leave their background's system-color pair.

For each --state, locks the pseudo-classes on the --element through
InspectorUtils, which chrome and a system-principal page (e.g. about:preferences)
expose and an ordinary web page does not; :hover and :active also lock on every flat-tree
ancestor, as a real pointer sets them, as contrast.py does. It finishes the
transitions the lock starts, then walks the element and its visible descendants.
For each one it finds the surface behind it (the nearest ancestor-or-self with
a background, else the canvas as Canvas), maps that background to the system
colors it equals, resolved inside the subject so its color-scheme applies, and
checks the element's text color (`-webkit-text-fill-color`, which paints the
glyphs over `color`), an image's fill, an SVG's stroke, and its border and
outline colors against the foregrounds that pair allows. A value outside the
pair is a finding. When `(forced-colors)` does not match, an opaque value that
equals no system color is not, and neither is AccentColor, which stands in for
such a color in the native theme: the design chose it, with the color scheme.
Text or a fill that equals its own surface is a finding even then. A surface
that is translucent or equals no system color is listed as not judged, since a
pair check means nothing there. When `(forced-colors)` matches, in the active
state or chrome's requested one, an opaque one is judged the other way round,
and a foreground that equals a system foreground color on it is a finding,
with `problem` saying so. Colors are matched by value, so a literal that
resolves to a system color counts as that color: a fixed white or black
foreground on such a background is reported where the palette has a white or
black foreground, and a surface that equals SelectedItemText or ButtonText
also takes the inverted pair of a forced-colors button.

Text means a direct text-node child (for a slot, the text nodes assigned to it;
a shadow host paints none of its own), the value of an input or textarea, and
the `value` of a XUL label or description. Other generated content
(`::before`, `::after`, `::marker`), `::placeholder`, `::selection`, text
decorations, shadows, the caret and the pixels of a raster image or canvas are
not checked.

`-moz-context-properties` does not read back from getComputedStyle, so every
image (an img, a XUL image, a background-image) has its fill checked unless the
fill is the initial black while no system color is black; an image that ignores
fill, such as a favicon, can show up as a false finding.

Launches through probelib.py, headless, on a throwaway
profile, in the high contrast regime unless you pass other prefs:

  ./mach theme check-hcm-colors --binary <objdir>/dist/bin/firefox \\
    --setup-file open-urlbar.js --element '.urlbarView-row[type=history]' \\
    --state default --state :hover

On macOS the binary is <objdir>/dist/*.app/Contents/MacOS/firefox.

Off Windows those prefs give chrome prefers-contrast, not forced colors; a
--setup-file with `window.browsingContext.forcedColorsOverride = "active";`
puts the window's chrome under the filter, and adding
`document.documentElement.style.setProperty("forced-color-adjust", "none");`
approximates Windows chrome, where the filter does not run.

--setup-file holds the body of an async function run in the same context
first, to bring the UI into the state under test (populate a view, open a
panel, toggle an attribute state). It may set globalThis.pairWalkSubjects to
an array of elements instead of passing --element. The launch flags, --url,
--window-size, --chrome-setup* and --steps work as in firefox-probe.py.

--element takes `host >>> inner` to reach into a shadow root, one `>>>` per
boundary.

The walk judges colors only: it does not read `opacity`, so a state that fades
instead of switching pairs walks clean. Read it computed.

stdout is the JSON result; the mozversion lines go to stderr, so keep the two
streams apart (`2>/dev/null`, or `2>file`) before parsing. A throw in the setup
or the walk exits 1 with its message and stack and prints no JSON. The exit
status is also 1 when the result has an error: no subject, a --surface that
matches nothing, or a state that cannot be locked (any pseudo-class where
InspectorUtils is missing, as on an ordinary web page in --realm content, or a
name InspectorUtils does not know); and when an entry
judged nothing (`checked: 0`, with a `warning`): no foreground sat on a surface
that equals a system color, which in Linux or macOS chrome usually means the
chrome is not under forced colors (the setup above).

In the active state, a border off its surface's pair whose authored color is
transparent says so in `problem` (a spacer border reverts to the element color;
the authored colors are read with `forced-color-adjust: none` set temporarily
on each bordered element). A border equal to its own surface is listed under
`invisibleBorders`, not judged against the pair.

--print-js prints the probe as an `async () => {...}` function for the devtools
MCP's evaluate_privileged_script (or evaluate_script in content, where a state
other than default needs InspectorUtils, so a system-principal page) and exits;
pass the setup to it the same way.

The surface is the nearest ancestor with a background. Where a positioned
sibling paints it instead, the walk climbs past it to an outer ancestor;
--surface names the elements that paint behind their siblings. Climbing from a
child to its parent, a sibling that matches and paints is the surface, so
`.tab-background` gives each tab its own. Failing that, a match outside the
subject stands in once the walk leaves the subject, unless it paints nothing:
the one beside the subject's nearest ancestor, else the first. It takes `>>>`
like --element.
"""

import argparse
import json
import sys
from pathlib import Path

import probelib

PROG = "pair-walk"

HC_PREFS = ["ui.useAccessibilityTheme=1", "browser.display.document_color_use=0"]

WALK_JS = (Path(__file__).parent / "pair-walk.js").read_text(encoding="utf-8")

BODY_TEMPLATE = r"""
  await (async () => {
%(setup)s
  })();
%(core)s
"""

FUNCTION_TEMPLATE = "async () => {%s}"


def get_parser(prog=None):
    ap = argparse.ArgumentParser(
        prog=prog,
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    probelib.add_launch_arguments(ap, binary_required=False)
    probelib.add_page_arguments(ap)
    ap.add_argument(
        "--element",
        action="append",
        default=None,
        help="selector for the subject(s), repeatable; every match is walked",
    )
    ap.add_argument(
        "--state",
        action="append",
        default=None,
        help='"default" or pseudo-classes like ":hover:active", repeatable; '
        ":hover and :active also lock on every flat-tree ancestor",
    )
    ap.add_argument(
        "--surface",
        default=None,
        help="selector for the surface behind the subject when a positioned sibling paints it",
    )
    ap.add_argument(
        "--setup-file", default=None, help="body of an async function run first"
    )
    ap.add_argument("--realm", choices=["chrome", "content"], default="chrome")
    ap.add_argument(
        "--no-hc-prefs",
        action="store_true",
        help="do not add ui.useAccessibilityTheme=1 and document_color_use=0 "
        "ahead of the --setpref values",
    )
    ap.add_argument(
        "--print-js",
        action="store_true",
        help="print an async function for the Firefox MCP and exit",
    )
    return ap


def run(ap, args):
    states = args.state or ["default", ":hover"]
    setup = Path(args.setup_file).read_text(encoding="utf-8") if args.setup_file else ""
    options = json.dumps({
        "selectors": args.element,
        "states": states,
        "surfaceSelector": args.surface,
    })
    call = f"return pairWalk(window, {options});"
    body_js = (
        probelib.PRELUDE + WALK_JS + BODY_TEMPLATE % {"setup": setup, "core": call}
    )
    if args.print_js:
        print(FUNCTION_TEMPLATE % body_js)
        return 0
    if not args.binary:
        ap.error("--binary is required unless --print-js")
    probelib.check_page_arguments(ap, args)
    if not args.no_hc_prefs:
        args.setpref = HC_PREFS + args.setpref

    def body(client):
        probelib.open_page(client, args, args.realm)
        steps_out = None
        if args.steps:
            steps_out = probelib.run_steps(
                client,
                args.steps,
                PROG,
                headless=args.headless,
                grab_any_display=args.grab_any_display,
            )
            if steps_out and "error" in steps_out[-1]:
                print(probelib.dump({"steps": steps_out}, indent=2))
                return 1
        result = probelib.evaluate(
            client, body_js, is_async=True, timeout_ms=args.timeout_ms
        )
        shown = result if steps_out is None else {"steps": steps_out, "result": result}
        print(probelib.dump(shown, indent=2))
        errors = [result["error"]] if result.get("error") else []
        for entry in result.get("subjects", []):
            label = f"{entry['subject']} {entry['state']}"
            if entry.get("error"):
                errors.append(f"{label}: {entry['error']}")
            elif not entry["checked"]:
                errors.append(f"{label}: {entry['warning']}")
        for e in errors:
            print(f"{PROG}: error: {e}", file=sys.stderr)
        return 1 if errors else 0

    return probelib.run(args, PROG, body)


def main():
    ap = get_parser()
    return run(ap, ap.parse_args())


if __name__ == "__main__":
    sys.exit(main())
