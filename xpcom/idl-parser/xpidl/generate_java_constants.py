# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

from mozpack import path as mozpath

from xpidl import xpidl

HEADER = """\
/*
 * DO NOT EDIT.  THIS FILE IS GENERATED FROM $SRCDIR/{relpath}
 */

package {package};

"""


def print_comments(fd, clist, indent):
    for c in clist:
        fd.write(f"{indent}{c}\n")


def print_constant(fd, name, value):
    if value > 2**31 - 1:
        fd.write(f"  long {name} = {value}L;\n")
    else:
        fd.write(f"  int {name} = {value};\n")


def print_java_constants(iface, package, relpath, fd):
    fd.write(HEADER.format(relpath=relpath, package=package))
    print_comments(fd, iface.doccomments, "")
    extends = f" extends {iface.base}" if iface.base else ""
    fd.write(f"public interface {iface.name}{extends} {{\n")
    for member in iface.members:
        if isinstance(member, xpidl.ConstMember):
            print_comments(fd, member.doccomments, "  ")
            print_constant(fd, member.name, member.getValue())
        elif isinstance(member, xpidl.CEnum):
            print_comments(fd, member.doccomments, "  ")
            for variant in member.variants:
                print_constant(fd, variant.name, variant.getValue())
    fd.write("}\n")


def write_java(fd, idl_path, package, topsrcdir, include_dirs):
    name = mozpath.splitext(mozpath.basename(idl_path))[0]

    parser = xpidl.IDLParser()
    with open(idl_path, encoding="utf-8") as fh:
        idl = parser.parse(fh.read(), filename=idl_path)
    incdirs = [mozpath.dirname(idl_path), mozpath.join(topsrcdir, "xpcom", "base")]
    incdirs += [mozpath.join(topsrcdir, d) for d in include_dirs]
    idl.resolve(incdirs, parser, {})

    for p in idl.productions:
        if isinstance(p, xpidl.Interface) and p.name == name:
            relpath = mozpath.relpath(idl_path, topsrcdir)
            print_java_constants(p, package, relpath, fd)
            return {mozpath.normsep(d) for d in idl.deps}
    raise Exception(f"{idl_path} has no interface {name}")


def generate(fd, idl_path, package, *include_dirs):
    import buildconfig

    return write_java(fd, idl_path, package, buildconfig.topsrcdir, include_dirs)
