#!/usr/bin/env python
#
# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/
#
# Unit tests for xpidl.py

import io
import json
import os
import sys
import tempfile

# Hack: the first entry in sys.path is the directory containing the script.
# This messes things up because that directory is the xpidl module, and that
# which conflicts with the xpidl submodule in the imports further below.
sys.path.pop(0)

import unittest

import mozunit

from xpidl import generate_java_constants, header, rust, typescript, xpidl


class TestParser(unittest.TestCase):
    def setUp(self):
        self.p = xpidl.IDLParser()

    def testEmpty(self):
        i = self.p.parse("", filename="f")
        self.assertTrue(isinstance(i, xpidl.IDL))
        self.assertEqual([], i.productions)

    def testForwardInterface(self):
        i = self.p.parse("interface foo;", filename="f")
        self.assertTrue(isinstance(i, xpidl.IDL))
        self.assertTrue(isinstance(i.productions[0], xpidl.Forward))
        self.assertEqual("foo", i.productions[0].name)

    def testInterface(self):
        i = self.p.parse("[uuid(abc)] interface foo {};", filename="f")
        self.assertTrue(isinstance(i, xpidl.IDL))
        self.assertTrue(isinstance(i.productions[0], xpidl.Interface))
        self.assertEqual("foo", i.productions[0].name)

    def testAttributes(self):
        i = self.p.parse(
            "[scriptable, builtinclass, function, uuid(abc)] interface foo {};",
            filename="f",
        )
        self.assertTrue(isinstance(i, xpidl.IDL))
        self.assertTrue(isinstance(i.productions[0], xpidl.Interface))
        iface = i.productions[0]
        self.assertEqual("foo", iface.name)
        self.assertTrue(iface.attributes.scriptable)
        self.assertTrue(iface.attributes.builtinclass)
        self.assertTrue(iface.attributes.function)

        i = self.p.parse("[uuid(abc)] interface foo {};", filename="f")
        self.assertTrue(isinstance(i, xpidl.IDL))
        self.assertTrue(isinstance(i.productions[0], xpidl.Interface))
        iface = i.productions[0]
        self.assertEqual("foo", iface.name)
        self.assertFalse(iface.attributes.scriptable)

    def testMethod(self):
        i = self.p.parse(
            """[uuid(abc)] interface foo {
void bar();
};""",
            filename="f",
        )
        self.assertTrue(isinstance(i, xpidl.IDL))
        self.assertTrue(isinstance(i.productions[0], xpidl.Interface))
        iface = i.productions[0]
        m = iface.members[0]
        self.assertTrue(isinstance(m, xpidl.Method))
        self.assertEqual("bar", m.name)
        self.assertEqual(xpidl.TypeId("void"), m.type)

    def testMethodParams(self):
        i = self.p.parse(
            """
        [scriptable, uuid(aaa)] interface nsISupports {};
        [uuid(abc)] interface foo : nsISupports {
          long bar(in long a, in float b, [array] in long c);
        };""",
            filename="f",
        )
        i.resolve([], self.p, {})
        self.assertTrue(isinstance(i, xpidl.IDL))
        self.assertTrue(isinstance(i.productions[1], xpidl.Interface))
        iface = i.productions[1]
        m = iface.members[0]
        self.assertTrue(isinstance(m, xpidl.Method))
        self.assertEqual("bar", m.name)
        self.assertEqual(xpidl.TypeId("long"), m.type)
        self.assertEqual(3, len(m.params))
        self.assertEqual(xpidl.TypeId("long"), m.params[0].type)
        self.assertEqual("in", m.params[0].paramtype)
        self.assertEqual(xpidl.TypeId("float"), m.params[1].type)
        self.assertEqual("in", m.params[1].paramtype)
        self.assertEqual(xpidl.TypeId("long"), m.params[2].type)
        self.assertEqual("in", m.params[2].paramtype)
        self.assertTrue(isinstance(m.params[2].realtype, xpidl.LegacyArray))
        self.assertEqual("int32_t", m.params[2].realtype.type.name)

    def testAttribute(self):
        i = self.p.parse(
            """[uuid(abc)] interface foo {
attribute long bar;
};""",
            filename="f",
        )
        self.assertTrue(isinstance(i, xpidl.IDL))
        self.assertTrue(isinstance(i.productions[0], xpidl.Interface))
        iface = i.productions[0]
        a = iface.members[0]
        self.assertTrue(isinstance(a, xpidl.Attribute))
        self.assertEqual("bar", a.name)
        self.assertEqual(xpidl.TypeId("long"), a.type)

    def testOverloadedVirtual(self):
        i = self.p.parse(
            """
        [scriptable, uuid(00000000-0000-0000-0000-000000000000)] interface nsISupports {};
        [uuid(abc)] interface foo : nsISupports {
          attribute long bar;
          void getBar();
        };""",
            filename="f",
        )
        self.assertTrue(isinstance(i, xpidl.IDL))
        i.resolve([], self.p, {})

        class FdMock:
            def write(self, s):
                pass

        try:
            header.print_header(i, FdMock(), filename="f", relpath="f")
            self.assertTrue(False, "Header printing failed to fail")
        except Exception as e:
            self.assertEqual(
                e.args[0],
                "Unexpected overloaded virtual method GetBar in interface foo",
            )

    def testNotISupports(self):
        i = self.p.parse(
            """
        [uuid(abc)] interface foo {};
        """,
            filename="f",
        )
        self.assertTrue(isinstance(i, xpidl.IDL))
        try:
            i.resolve([], self.p, {})
            self.assertTrue(
                False, "Must check that interfaces inherit from nsISupports"
            )
        except xpidl.IDLError as e:
            self.assertEqual(e.args[0], "Interface 'foo' must inherit from nsISupports")

    def testBuiltinClassParent(self):
        i = self.p.parse(
            """
        [scriptable, uuid(aaa)] interface nsISupports {};
        [scriptable, builtinclass, uuid(abc)] interface foo : nsISupports {};
        [scriptable, uuid(def)] interface bar : foo {};
        """,
            filename="f",
        )
        self.assertTrue(isinstance(i, xpidl.IDL))
        try:
            i.resolve([], self.p, {})
            self.assertTrue(
                False, "non-builtinclasses can't inherit from builtinclasses"
            )
        except xpidl.IDLError as e:
            self.assertEqual(
                e.args[0],
                "interface 'bar' is not builtinclass but derives from builtinclass 'foo'",
            )

    def testScriptableNotXPCOM(self):
        # notxpcom method requires builtinclass on the interface
        i = self.p.parse(
            """
        [scriptable, uuid(aaa)] interface nsISupports {};
        [scriptable, uuid(abc)] interface nsIScriptableWithNotXPCOM : nsISupports {
          [notxpcom] void method2();
        };
        """,
            filename="f",
        )
        self.assertTrue(isinstance(i, xpidl.IDL))
        try:
            i.resolve([], self.p, {})
            self.assertTrue(
                False,
                "Resolve should fail for non-builtinclasses with notxpcom methods",
            )
        except xpidl.IDLError as e:
            self.assertEqual(
                e.args[0],
                (
                    "scriptable interface 'nsIScriptableWithNotXPCOM' "
                    "must be marked [builtinclass] because it contains a [notxpcom] "
                    "method 'method2'"
                ),
            )

        # notxpcom attribute requires builtinclass on the interface
        i = self.p.parse(
            """
        interface nsISomeInterface;
        [scriptable, uuid(aaa)] interface nsISupports {};
        [scriptable, uuid(abc)] interface nsIScriptableWithNotXPCOM : nsISupports {
          [notxpcom] attribute nsISomeInterface attrib;
        };
        """,
            filename="f",
        )
        self.assertTrue(isinstance(i, xpidl.IDL))
        try:
            i.resolve([], self.p, {})
            self.assertTrue(
                False,
                "Resolve should fail for non-builtinclasses with notxpcom attributes",
            )
        except xpidl.IDLError as e:
            self.assertEqual(
                e.args[0],
                (
                    "scriptable interface 'nsIScriptableWithNotXPCOM' must be marked "
                    "[builtinclass] because it contains a [notxpcom] attribute 'attrib'"
                ),
            )

    def testUndefinedConst(self):
        i = self.p.parse(
            """
        [scriptable, uuid(aaa)] interface nsISupports {};
        [scriptable, uuid(abc)] interface foo : nsISupports {
          const unsigned long X = Y + 1;
        };
        """,
            filename="f",
        )
        self.assertTrue(isinstance(i, xpidl.IDL))
        try:
            i.resolve([], self.p, {})
            self.assertTrue(False, "Must detect undefined symbols")
        except xpidl.IDLError as e:
            self.assertEqual(e.args[0], ("cannot find symbol 'Y'"))

    def test64BitConstIn32BitRange(self):
        for idl_type, value, expected in [
            ("int64_t", "2147483647", 2147483647),
            ("int64_t", "-2147483648", -2147483648),
            ("int64_t", "(1 << 31) - 1", 2147483647),
            ("int64_t", "-(1 << 31)", -2147483648),
            ("uint64_t", "4294967295", 4294967295),
            ("uint64_t", "0", 0),
            ("uint64_t", "(1 << 32) - 1", 4294967295),
            ("long long", "2147483647", 2147483647),
            ("long long", "-2147483648", -2147483648),
            ("long long", "(1 << 31) - 1", 2147483647),
            ("long long", "-(1 << 31)", -2147483648),
            ("unsigned long long", "4294967295", 4294967295),
            ("unsigned long long", "0xffffffff", 4294967295),
            ("unsigned long long", "0", 0),
            ("unsigned long long", "(1 << 32) - 1", 4294967295),
        ]:
            i = self.p.parse(
                f"""
                [scriptable, uuid(aaa)] interface nsISupports {{}};
                [uuid(abc)] interface foo : nsISupports {{
                  const {idl_type} X = {value};
                }};
                """,
                filename="f",
            )
            i.resolve([], self.p, {})
            self.assertEqual(i.productions[1].members[0].getValue(), expected)

    def test64BitConstOutOf32BitRange(self):
        for idl_type, value, xpt_range_type in [
            ("int64_t", "2147483648", "int32_t"),
            ("int64_t", "-2147483649", "int32_t"),
            ("int64_t", "1 << 32", "int32_t"),
            ("int64_t", "-(1 << 32)", "int32_t"),
            ("uint64_t", "4294967296", "uint32_t"),
            ("uint64_t", "-1", "uint32_t"),
            ("uint64_t", "1 << 32", "uint32_t"),
            ("long long", "2147483648", "int32_t"),
            ("long long", "-2147483649", "int32_t"),
            ("long long", "1 << 31", "int32_t"),
            ("long long", "-(1 << 31) - 1", "int32_t"),
            ("unsigned long long", "4294967296", "uint32_t"),
            ("unsigned long long", "0x100000000", "uint32_t"),
            ("unsigned long long", "-1", "uint32_t"),
            ("unsigned long long", "1 << 32", "uint32_t"),
        ]:
            i = self.p.parse(
                f"""
                [scriptable, uuid(aaa)] interface nsISupports {{}};
                [uuid(abc)] interface foo : nsISupports {{
                  const {idl_type} X = {value};
                }};
                """,
                filename="f",
            )
            with self.assertRaises(xpidl.IDLError) as cm:
                i.resolve([], self.p, {})
            self.assertEqual(
                cm.exception.args[0],
                f"xpidl constants must fit within {xpt_range_type}",
            )


def parse_constants_fixture():
    parser = xpidl.IDLParser()
    idl = parser.parse(
        """
        typedef unsigned long Flags;
        typedef unsigned long long WideFlags;
        [scriptable, uuid(00000000-0000-0000-0000-000000000000)]
        interface nsISupports {};
        [uuid(11111111-1111-1111-1111-111111111111)]
        interface nsITest : nsISupports {
          const unsigned long ZERO = 0;
          const Flags HIGH_BIT = 1 << 31;
          const unsigned long MAX_UNSIGNED = 0xffffffff;
          const long MIN_SIGNED = -2147483648;
          const long MAX_SIGNED = 2147483647;
          const short NEGATIVE = -1;
          const unsigned short SHORT = 65535;
          const int64_t WIDE_SIGNED = -1;
          const WideFlags WIDE_UNSIGNED = 0xffffffff;
          void method();
          const unsigned long COMBINED = HIGH_BIT | SHORT;
        };
        """,
        filename="f",
    )
    idl.resolve([], parser, {})
    return idl


class TestHeader(unittest.TestCase):
    def testConstants(self):
        idl = parse_constants_fixture()
        output = io.StringIO()
        header.print_header(idl, output, filename="f", relpath="f")
        result = output.getvalue()

        for name, native_type, value in [
            ("ZERO", "uint32_t", "0U"),
            ("HIGH_BIT", "Flags", "2147483648U"),
            ("MAX_UNSIGNED", "uint32_t", "4294967295U"),
            ("MIN_SIGNED", "int32_t", "-2147483648"),
            ("MAX_SIGNED", "int32_t", "2147483647"),
            ("NEGATIVE", "int16_t", "-1"),
            ("SHORT", "uint16_t", "65535U"),
            ("WIDE_SIGNED", "int64_t", "-1"),
            ("WIDE_UNSIGNED", "WideFlags", "4294967295U"),
            ("COMBINED", "uint32_t", "2147549183U"),
        ]:
            self.assertRegex(
                result, rf"static constexpr {native_type} {name} .*= {value};\n"
            )


class TestRust(unittest.TestCase):
    def testConstants(self):
        idl = parse_constants_fixture()
        output = io.StringIO()
        rust.print_rust_bindings(idl, output, relpath="f")
        result = output.getvalue()

        self.assertIn("pub type Flags = u32;\n", result)
        self.assertIn("pub type WideFlags = u64;\n", result)
        for name, rust_type, value in [
            ("ZERO", "u32", 0),
            ("HIGH_BIT", "Flags", 2147483648),
            ("MAX_UNSIGNED", "u32", 4294967295),
            ("MIN_SIGNED", "i32", -2147483648),
            ("MAX_SIGNED", "i32", 2147483647),
            ("NEGATIVE", "i16", -1),
            ("SHORT", "u16", 65535),
            ("WIDE_SIGNED", "i64", -1),
            ("WIDE_UNSIGNED", "WideFlags", 4294967295),
            ("COMBINED", "u32", 2147549183),
        ]:
            self.assertIn(f"pub const {name}: {rust_type} = {value};\n", result)


class TestTypescript(unittest.TestCase):
    """A few basic smoke tests for typescript generation."""

    dir = os.path.dirname(__file__)
    src = os.path.join(dir, "..", "..", "..")

    # We use the xpctest.xpt *.idl files from:
    tests_dir = os.path.join(src, "js/xpconnect/tests/idl")
    files = [
        "xpctest_attributes.idl",
        "xpctest_bug809674.idl",
        "xpctest_cenums.idl",
        "xpctest_interfaces.idl",
        "xpctest_params.idl",
        "xpctest_returncode.idl",
        "xpctest_utils.idl",
    ]

    fixtures = os.path.join(dir, "fixtures")
    inc_dirs = [os.path.join(src, "xpcom/base")]

    def setUp(self):
        self.parser = xpidl.IDLParser()

    def test_d_json(self):
        mods = []
        for file in self.files:
            path = os.path.join(self.tests_dir, file)
            idl = self.parser.parse(open(path).read(), path)
            idl.resolve(self.inc_dirs, self.parser, {})
            mods.append(typescript.ts_source(idl))

        # Add a trailing newline, so that it matches the additional newline
        # in xpctest.d.json. This makes it simpler for editors which automatically
        # add a newline.
        result = json.dumps(mods, indent=2, sort_keys=True) + "\n"
        expected = open(os.path.join(self.fixtures, "xpctest.d.json")).read()
        self.assertEqual(result, expected, "types data json does not match")


class TestJava(unittest.TestCase):
    def test_java_constants(self):
        p = xpidl.IDLParser()
        idl = p.parse(
            """
        [scriptable, uuid(aaa)] interface nsISupports {};
        /** The foo. */
        [scriptable, uuid(abc)] interface nsIFoo : nsISupports {
          /** Negative. */
          const long NEGATIVE = -1;
          const unsigned short SHIFTED = 1 << 3;
          const unsigned long HIGH_BIT = 0x80000000;
          /** Kinds. */
          cenum Kind : 8 {
            KIND_A,
            KIND_B = 5,
          };
          /** Not a constant. */
          void bar();
        };
        """,
            filename="f",
        )
        idl.resolve([], p, {})

        fd = io.StringIO()
        generate_java_constants.print_java_constants(
            idl.productions[1], "org.mozilla.gecko.xpidl", "foo/nsIFoo.idl", fd
        )
        self.assertEqual(
            fd.getvalue(),
            """\
/*
 * DO NOT EDIT.  THIS FILE IS GENERATED FROM $SRCDIR/foo/nsIFoo.idl
 */

package org.mozilla.gecko.xpidl;

/** The foo. */
public interface nsIFoo extends nsISupports {
  /** Negative. */
  int NEGATIVE = -1;
  int SHIFTED = 8;
  long HIGH_BIT = 2147483648L;
  /** Kinds. */
  int KIND_A = 0;
  int KIND_B = 5;
}
""",
        )

        fd = io.StringIO()
        generate_java_constants.print_java_constants(
            idl.productions[0], "org.mozilla.gecko.xpidl", "foo/nsISupports.idl", fd
        )
        self.assertEqual(
            fd.getvalue(),
            """\
/*
 * DO NOT EDIT.  THIS FILE IS GENERATED FROM $SRCDIR/foo/nsISupports.idl
 */

package org.mozilla.gecko.xpidl;

public interface nsISupports {
}
""",
        )

    def test_java_write(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            srcdir = tmpdir.replace(os.sep, "/")
            files = {
                "xpcom/base/nsISupports.idl": (
                    "[scriptable, uuid(aaa)] interface nsISupports {};"
                ),
                "b/nsIBar.idl": (
                    '#include "nsISupports.idl"\n'
                    "[scriptable, uuid(bbb)] interface nsIBar : nsISupports {\n"
                    "  const long BAR = 1;\n"
                    "};"
                ),
                "a/nsIFoo.idl": (
                    '#include "nsIBar.idl"\n'
                    "[scriptable, uuid(ccc)] interface nsIFoo : nsIBar {\n"
                    "  const long FOO = 2;\n"
                    "};"
                ),
                "a/nsIMissing.idl": '#include "nsIBar.idl"\n',
            }
            for name, content in files.items():
                os.makedirs(os.path.dirname(f"{srcdir}/{name}"), exist_ok=True)
                with open(f"{srcdir}/{name}", "w", encoding="utf-8") as fh:
                    fh.write(content)
            idl = f"{srcdir}/a/nsIFoo.idl"

            fd = io.StringIO()
            deps = generate_java_constants.write_java(
                fd, idl, "org.example", srcdir, ["b"]
            )
            self.assertEqual(
                deps,
                {
                    idl,
                    f"{srcdir}/b/nsIBar.idl",
                    f"{srcdir}/xpcom/base/nsISupports.idl",
                },
            )
            self.assertEqual(
                fd.getvalue(),
                """\
/*
 * DO NOT EDIT.  THIS FILE IS GENERATED FROM $SRCDIR/a/nsIFoo.idl
 */

package org.example;

public interface nsIFoo extends nsIBar {
  int FOO = 2;
}
""",
            )
            self.assertEqual(
                generate_java_constants.write_java(
                    io.StringIO(), idl, "org.example", srcdir, [f"{srcdir}/b"]
                ),
                deps,
            )

            with self.assertRaisesRegex(xpidl.IDLError, "nsIBar.idl' not found"):
                generate_java_constants.write_java(
                    io.StringIO(), idl, "org.example", srcdir, []
                )
            with self.assertRaisesRegex(Exception, "has no interface nsIMissing"):
                generate_java_constants.write_java(
                    io.StringIO(),
                    f"{srcdir}/a/nsIMissing.idl",
                    "org.example",
                    srcdir,
                    ["b"],
                )


if __name__ == "__main__":
    mozunit.main(runwith="unittest")
