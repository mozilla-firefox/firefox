# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import json
import os
import sys
from functools import cached_property
from types import ModuleType

import mozpack.path as mozpath


def _find_objdir(topsrcdir):
    path = os.path.realpath(os.getcwd())
    while True:
        mozinfo = os.path.join(path, "mozinfo.json")
        if os.path.isfile(mozinfo):
            with open(mozinfo, encoding="utf-8") as fh:
                if (
                    objdir_topsrcdir := json.load(fh).get("topsrcdir")
                ) and mozpath.realpath(objdir_topsrcdir) == topsrcdir:
                    return mozpath.normsep(path)
            return None
        parent = os.path.dirname(path)
        if parent == path:
            return None
        path = parent


topsrcdir = mozpath.realpath(mozpath.dirname(mozpath.dirname(__file__)))
topobjdir = _find_objdir(topsrcdir)
if topobjdir is None or topobjdir == topsrcdir:
    from mozbuild.base import MozbuildObject

    config = MozbuildObject.from_environment()
    topsrcdir = config.topsrcdir
    topobjdir = config.topobjdir

_topobjdir = topobjdir


class _BuildConfig(ModuleType):
    @cached_property
    def config(self):
        from mozbuild.base import MozbuildObject

        return MozbuildObject.from_environment(cwd=_topobjdir)

    @cached_property
    def partial_config(self):
        from mozbuild.backend.configenvironment import PartialConfigEnvironment

        return PartialConfigEnvironment(_topobjdir)

    @cached_property
    def defines(self):
        return self.partial_config.defines

    @cached_property
    def substs(self):
        return self.partial_config.substs

    @cached_property
    def get_dependencies(self):
        return self.partial_config.get_dependencies


sys.modules[__name__].__class__ = _BuildConfig
