# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# This file contains code for reading metadata from the build system into
# data structures.

r"""Read build frontend files into data structures.

In terms of code architecture, the main interface is BuildReader. BuildReader
starts with a root mozbuild file. It creates a new execution environment for
this file, which is represented by the Sandbox class. The Sandbox class is used
to fill a Context, representing the output of an individual mozbuild file. The

The BuildReader contains basic logic for traversing a tree of mozbuild files.
It does this by examining specific variables populated during execution.
"""

import ast
import functools
import gc
import inspect
import logging
import marshal
import multiprocessing
import os
import pickle
import re
import sys
import textwrap
import threading
import time
import traceback
import types
import weakref
from collections import defaultdict
from concurrent.futures import Future
from concurrent.futures.process import ProcessPoolExecutor
from io import BytesIO, StringIO
from itertools import chain

import mozpack.path as mozpath
import mozshellutil
from mach.util import record_resource_marker, resource_marker
from mozpack.files import FileFinder
from mozversioncontrol import get_vcs_tracked_files

from mozbuild.base import ExecutionSummary
from mozbuild.util import (
    EmptyValue,
    HierarchicalStringList,
    ReadOnlyDefaultDict,
    class_factory_call,
    cpu_count,
)

from .context import (
    DEPRECATION_HINTS,
    FUNCTIONS,
    SPECIAL_VARIABLES,
    SUBCONTEXTS,
    VARIABLES,
    Context,
    ContextDerivedValue,
    Files,
    SourcePath,
    SubContext,
    TemplateContext,
)
from .sandbox import (
    Sandbox,
    SandboxError,
    SandboxExecutionError,
    SandboxLoadError,
    default_finder,
)


def log(logger, level, action, params, formatter):
    logger.log(level, formatter, extra={"action": action, "params": params})


def _init_gyp_worker(env):
    os.environ.update(env)


def _new_object(cls, base, value, attrs):
    if base is None:
        obj = object.__new__(cls)
    elif value is None:
        obj = base.__new__(cls)
    else:
        obj = base.__new__(cls, value)
    if attrs:
        obj.__dict__.update(attrs)
    return obj


def _set_object_state(obj, state):
    attrs, slots, items = state
    if isinstance(obj, dict):
        dict.update(obj, items)
    elif isinstance(obj, list):
        list.extend(obj, items)
    if attrs:
        obj.__dict__.update(attrs)
    for k, v in slots.items():
        object.__setattr__(obj, k, v)


def _call_class_factory(factory, args, kwargs):
    return factory(*args, **kwargs)


def _unique(objects):
    return list({id(o): o for o in objects}.values())


@functools.cache
def _slot_names(cls):
    """Returns the names of the slots of the instances of a class that
    _ContextPickler rebuilds without their constructor, or None for other
    classes."""
    if cls is TemplateFunction or not cls.__module__.startswith((
        "mozbuild.",
        "mozpack.",
    )):
        return None
    result = []
    for c in cls.__mro__:
        names = c.__dict__.get("__slots__", ())
        for name in (names,) if isinstance(names, str) else names:
            if name not in ("__dict__", "__weakref__"):
                result.append(name)
    return tuple(result)


class _ContextPickler(pickle.Pickler):
    """Pickler for the contexts a worker process reads.

    Objects that both processes have (the config, the finder, ...) are sent
    as references to the memo, which each pickle starts by filling with them
    in the order of ``shared`` without duplicates, so the unpickler must get
    the same ``shared``. Classes created by ``class_factory``
    functions are sent as the call that created them. Other mozbuild objects
    are rebuilt without calling their constructors or their overridden
    mutators, which validate, normalize or have side effects, all of which
    already happened in the worker.
    """

    def __init__(self, file, shared):
        super().__init__(file, protocol=pickle.HIGHEST_PROTOCOL)
        shared = _unique(shared)
        self._file = file
        self._shared_memo = {id(o): (i, o) for i, o in enumerate(shared)}
        self._prologue = b"".join(
            pickle.BININT
            + i.to_bytes(4, "little", signed=True)
            + pickle.BINPERSID
            + pickle.MEMOIZE
            + pickle.POP
            for i in range(len(shared))
        )

    def dump(self, obj):
        # The unpickler memoizes the shared objects at the indices they have
        # in self.memo, so that they are pickled as references to the memo,
        # without the cost of a persistent_id call for every object.
        self.memo = dict(self._shared_memo)
        self._file.write(self._prologue)
        super().dump(obj)

    def reducer_override(self, obj):
        cls = type(obj)
        if isinstance(obj, type):
            if call := class_factory_call(obj):
                return _call_class_factory, call
            return NotImplemented
        if cls is weakref.ref:
            # Contexts have weak references to the sandbox that filled them,
            # which doesn't outlive the reading.
            return type(None), ()
        if (slot_names := _slot_names(cls)) is None:
            return NotImplemented
        attrs = getattr(obj, "__dict__", None)
        items = None
        # Attributes of str and tuple subclasses (e.g. Path) may be needed to
        # hash them, so set them when creating the object, before it's used.
        # They are copied, so that when the object is in its own attributes,
        # its copy there isn't created from the dict that is still empty.
        if isinstance(obj, str):
            args = (cls, str, str(obj), dict(attrs) if attrs else None)
            attrs = None
        elif isinstance(obj, tuple):
            args = (cls, tuple, tuple(obj), dict(attrs) if attrs else None)
            attrs = None
        elif isinstance(obj, dict):
            args = (cls, dict, None, None)
            items = dict(obj)
        elif isinstance(obj, list):
            args = (cls, list, None, None)
            items = list(obj)
        else:
            args = (cls, None, None, None)
        slots = {}
        for name in slot_names:
            try:
                slots[name] = object.__getattribute__(obj, name)
            except AttributeError:
                pass
        return _new_object, args, (attrs, slots, items), None, None, _set_object_state


class _ContextUnpickler(pickle.Unpickler):
    def __init__(self, file, shared):
        super().__init__(file)
        self._shared = _unique(shared)

    def persistent_load(self, pid):
        return self._shared[pid]


class ProcessedContext:
    """A context read in a worker process, with what the function given to
    BuildReader.read_topsrcdir returned for it there."""

    __slots__ = ("context", "result")

    def __init__(self, context, result):
        self.context = context
        self.result = result


def _copy_metadata(metadata):
    # Reading a moz.build file adds to the templates of its metadata.
    return {key: dict(value) for key, value in metadata.items()}


class _SubtreeError(Exception):
    pass


class EmptyConfig:
    """A config object that is empty.

    This config object is suitable for using with a BuildReader on a vanilla
    checkout, without any existing configuration. The config is simply
    bootstrapped from a top source directory path.
    """

    class PopulateOnGetDict(ReadOnlyDefaultDict):
        """A variation on ReadOnlyDefaultDict that populates during .get().

        This variation is needed because CONFIG uses .get() to access members.
        Without it, None (instead of our EmptyValue types) would be returned.
        """

        def get(self, key, default=None):
            return self[key]

    default_substs = {
        # These 2 variables are used semi-frequently and it isn't worth
        # changing all the instances.
        "MOZ_APP_NAME": "empty",
        "MOZ_CHILD_PROCESS_NAME": "empty",
        # Needed to prevent js/src's config.status from loading.
        "JS_STANDALONE": "1",
    }

    def __init__(self, topsrcdir, substs=None):
        self.topsrcdir = topsrcdir
        self.topobjdir = ""

        self.substs = self.PopulateOnGetDict(EmptyValue, substs or self.default_substs)
        self.defines = self.substs
        self.error_is_fatal = False


def is_read_allowed(path, config):
    """Whether we are allowed to load a mozbuild file at the specified path.

    This is used as cheap security to ensure the build is isolated to known
    source directories.

    We are allowed to read from the main source directory and any defined
    external source directories. The latter is to allow 3rd party applications
    to hook into our build system.
    """
    assert os.path.isabs(path)
    assert os.path.isabs(config.topsrcdir)

    path = mozpath.normpath(path)
    topsrcdir = mozpath.normpath(config.topsrcdir)

    if mozpath.basedir(path, [topsrcdir]):
        return True

    hook = config.substs.get("MOZ_BUILD_HOOK")
    if hook and path == hook:
        return True

    return False


class SandboxCalledError(SandboxError):
    """Represents an error resulting from calling the error() function."""

    def __init__(self, file_stack, message):
        SandboxError.__init__(self, file_stack)
        self.message = message


class MozbuildSandbox(Sandbox):
    """Implementation of a Sandbox tailored for mozbuild files.

    We expose a few useful functions and expose the set of variables defining
    Mozilla's build system.

    context is a Context instance.

    metadata is a dict of metadata that can be used during the sandbox
    evaluation.
    """

    def __init__(self, context, metadata={}, finder=default_finder):
        assert isinstance(context, Context)

        Sandbox.__init__(self, context, finder=finder)

        self._log = logging.getLogger(__name__)

        self.metadata = dict(metadata)
        exports = self.metadata.get("exports", {})
        self.exports = set(exports.keys())
        context.update(exports)
        self.templates = self.metadata.setdefault("templates", {})
        self.special_variables = self.metadata.setdefault(
            "special_variables", SPECIAL_VARIABLES
        )
        self.functions = self.metadata.setdefault("functions", FUNCTIONS)
        self.subcontext_types = self.metadata.setdefault("subcontexts", SUBCONTEXTS)

    def __getitem__(self, key):
        if key in self.special_variables:
            return self.special_variables[key][0](self._context)
        if key in self.functions:
            return self._create_function(self.functions[key])
        if key in self.subcontext_types:
            return self._create_subcontext(self.subcontext_types[key])
        if key in self.templates:
            return self._create_template_wrapper(self.templates[key])
        return Sandbox.__getitem__(self, key)

    def __contains__(self, key):
        if any(
            key in d
            for d in (
                self.special_variables,
                self.functions,
                self.subcontext_types,
                self.templates,
            )
        ):
            return True

        return Sandbox.__contains__(self, key)

    def __setitem__(self, key, value):
        if key in self.special_variables and value is self[key]:
            return
        if (
            key in self.special_variables
            or key in self.functions
            or key in self.subcontext_types
        ):
            raise KeyError('Cannot set "%s" because it is a reserved keyword' % key)
        if key in self.exports:
            self._context[key] = value
            self.exports.remove(key)
            return
        Sandbox.__setitem__(self, key, value)

    def exec_file(self, path, becomes_current_path=True):
        """Override exec_file to normalize paths and restrict file loading.

        Paths will be rejected if they do not fall under topsrcdir or one of
        the external roots.
        """

        # realpath() is needed for true security. But, this isn't for security
        # protection, so it is omitted.
        if not is_read_allowed(path, self._context.config):
            raise SandboxLoadError(
                self._context.source_stack, sys.exc_info()[2], illegal_path=path
            )

        Sandbox.exec_file(self, path, becomes_current_path)

    def _export(self, varname):
        """Export the variable to all subdirectories of the current path."""

        exports = self.metadata.setdefault("exports", dict())
        if varname in exports:
            raise Exception("Variable has already been exported: %s" % varname)

        try:
            # Doing a regular self._context[varname] causes a set as a side
            # effect. By calling the dict method instead, we don't have any
            # side effects.
            exports[varname] = dict.__getitem__(self._context, varname)
        except KeyError:
            self.last_name_error = KeyError("global_ns", "get_unknown", varname)
            raise self.last_name_error

    def recompute_exports(self):
        """Recompute the variables to export to subdirectories with the current
        values in the subdirectory."""

        if "exports" in self.metadata:
            for key in self.metadata["exports"]:
                self.metadata["exports"][key] = self[key]

    def _include(self, path):
        """Include and exec another file within the context of this one."""

        # path is a SourcePath
        self.exec_file(path.full_path)

    def _warning(self, message):
        # FUTURE consider capturing warnings in a variable instead of printing.
        print("WARNING: %s" % message, file=sys.stderr)

    def _error(self, message):
        if self._context.error_is_fatal:
            raise SandboxCalledError(self._context.source_stack, message)
        else:
            self._warning(message)

    def _template_decorator(self, func):
        """Registers a template function."""

        if not inspect.isfunction(func):
            raise Exception(
                "`template` is a function decorator. You must "
                "use it as `@template` preceding a function declaration."
            )

        name = func.__name__

        if name in self.templates:
            raise KeyError(
                'A template named "%s" was already declared in %s.'
                % (name, self.templates[name].path)
            )

        if name.islower() or name.isupper() or name[0].islower():
            raise NameError("Template function names must be CamelCase.")

        self.templates[name] = TemplateFunction(func, self)

    @functools.cache
    def _create_subcontext(self, cls):
        """Return a function object that creates SubContext instances."""

        def fn(*args, **kwargs):
            return cls(self._context, *args, **kwargs)

        return fn

    @functools.cache
    def _create_function(self, function_def):
        """Returns a function object for use within the sandbox for the given
        function definition.

        The wrapper function does type coercion on the function arguments
        """
        func, args_def, doc = function_def

        def function(*args):
            def coerce(arg, type):
                if not isinstance(arg, type):
                    if issubclass(type, ContextDerivedValue):
                        arg = type(self._context, arg)
                    else:
                        arg = type(arg)
                return arg

            args = [coerce(arg, type) for arg, type in zip(args, args_def)]
            return func(self)(*args)

        return function

    @functools.cache
    def _create_template_wrapper(self, template):
        """Returns a function object for use within the sandbox for the given
        TemplateFunction instance..

        When a moz.build file contains a reference to a template call, the
        sandbox needs a function to execute. This is what this method returns.
        That function creates a new sandbox for execution of the template.
        After the template is executed, the data from its execution is merged
        with the context of the calling sandbox.
        """

        def template_wrapper(*args, **kwargs):
            context = TemplateContext(
                template=template.name,
                allowed_variables=self._context._allowed_variables,
                config=self._context.config,
            )
            context.add_source(self._context.current_path)
            for p in self._context.all_paths:
                context.add_source(p)

            sandbox = MozbuildSandbox(
                context,
                metadata={
                    # We should arguably set these defaults to something else.
                    # Templates, for example, should arguably come from the state
                    # of the sandbox from when the template was declared, not when
                    # it was instantiated. Bug 1137319.
                    "functions": self.metadata.get("functions", {}),
                    "special_variables": self.metadata.get("special_variables", {}),
                    "subcontexts": self.metadata.get("subcontexts", {}),
                    "templates": self.metadata.get("templates", {}),
                },
                finder=self._finder,
            )

            template.exec_in_sandbox(sandbox, *args, **kwargs)

            # This is gross, but allows the merge to happen. Eventually, the
            # merging will go away and template contexts emitted independently.
            klass = self._context.__class__
            self._context.__class__ = TemplateContext
            # The sandbox will do all the necessary checks for these merges.
            for key, value in context.items():
                if isinstance(value, dict):
                    self[key].update(value)
                elif isinstance(value, (list, HierarchicalStringList)):
                    self[key] += value
                else:
                    self[key] = value
            self._context.__class__ = klass

            for p in context.all_paths:
                self._context.add_source(p)

        return template_wrapper


def _rebuild_template_function(path, name, code, defaults, global_name):
    template = object.__new__(TemplateFunction)
    template.path = path
    template.name = name
    template._global_name = global_name
    template._func = types.FunctionType(marshal.loads(code), {}, name, defaults)
    return template


class TemplateFunction:
    def __init__(self, func, sandbox):
        self.path = func.__code__.co_filename
        self.name = func.__name__

        code = func.__code__
        firstlineno = code.co_firstlineno
        lines = sandbox._current_source.splitlines(True)
        if lines:
            # Older versions of python 2.7 had a buggy inspect.getblock() that
            # would ignore the last line if it didn't terminate with a newline.
            if not lines[-1].endswith("\n"):
                lines[-1] += "\n"
        lines = inspect.getblock(lines[firstlineno - 1 :])

        # The code lines we get out of inspect.getsourcelines look like
        #   @template
        #   def Template(*args, **kwargs):
        #       VAR = 'value'
        #       ...
        func_ast = ast.parse("".join(lines), self.path)
        # Remove decorators
        func_ast.body[0].decorator_list = []
        # Adjust line numbers accordingly
        ast.increment_lineno(func_ast, firstlineno - 1)

        # When using a custom dictionary for function globals/locals, Cpython
        # actually never calls __getitem__ and __setitem__, so we need to
        # modify the AST so that accesses to globals are properly directed
        # to a dict.
        self._global_name = "_data"
        # In case '_data' is a name used for a variable in the function code,
        # prepend more underscores until we find an unused name.
        while (
            self._global_name in code.co_names or self._global_name in code.co_varnames
        ):
            self._global_name += "_"
        func_ast = self.RewriteName(sandbox, self._global_name).visit(func_ast)

        # Execute the rewritten code. That code now looks like:
        #   def Template(*args, **kwargs):
        #       _data['VAR'] = 'value'
        #       ...
        # The result of executing this code is the creation of a 'Template'
        # function object in the global namespace.
        glob = {"__builtins__": sandbox._builtins}
        func = types.FunctionType(
            compile(func_ast, self.path, "exec"),
            glob,
            self.name,
            func.__defaults__,
            func.__closure__,
        )
        func()

        self._func = glob[self.name]

    def exec_in_sandbox(self, sandbox, *args, **kwargs):
        """Executes the template function in the given sandbox."""
        # Create a new function object associated with the execution sandbox
        glob = {self._global_name: sandbox, "__builtins__": sandbox._builtins}
        func = types.FunctionType(
            self._func.__code__,
            glob,
            self.name,
            self._func.__defaults__,
            self._func.__closure__,
        )
        sandbox.exec_function(func, args, kwargs, self.path, becomes_current_path=False)

    def __reduce__(self):
        return (
            _rebuild_template_function,
            (
                self.path,
                self.name,
                marshal.dumps(self._func.__code__),
                self._func.__defaults__,
                self._global_name,
            ),
        )

    class RewriteName(ast.NodeTransformer):
        """AST Node Transformer to rewrite variable accesses to go through
        a dict.
        """

        def __init__(self, sandbox, global_name):
            self._sandbox = sandbox
            self._global_name = global_name

        def visit_Name(self, node):
            # Modify uppercase variable references and names known to the
            # sandbox as if they were retrieved from a dict instead.
            if not node.id.isupper() and node.id not in self._sandbox:
                return node

            def c(new_node):
                return ast.copy_location(new_node, node)

            return c(
                ast.Subscript(
                    value=c(ast.Name(id=self._global_name, ctx=ast.Load())),
                    slice=c(ast.Index(value=c(ast.Constant(value=node.id)))),
                    ctx=node.ctx,
                )
            )


class SandboxValidationError(Exception):
    """Represents an error encountered when validating sandbox results."""

    def __init__(self, message, context):
        Exception.__init__(self, message)
        self.context = context

    def __str__(self):
        s = StringIO()

        delim = "=" * 30
        s.write("\n%s\nFATAL ERROR PROCESSING MOZBUILD FILE\n%s\n\n" % (delim, delim))

        s.write("The error occurred while processing the following file or ")
        s.write("one of the files it includes:\n")
        s.write("\n")
        s.write("    %s/moz.build\n" % self.context.srcdir)
        s.write("\n")

        s.write("The error occurred when validating the result of ")
        s.write("the execution. The reported error is:\n")
        s.write("\n")
        s.write("".join("    %s\n" % l for l in super().__str__().splitlines()))
        s.write("\n")

        return s.getvalue()


class BuildReaderError(Exception):
    """Represents errors encountered during BuildReader execution.

    The main purpose of this class is to facilitate user-actionable error
    messages. Execution errors should say:

      - Why they failed
      - Where they failed
      - What can be done to prevent the error

    A lot of the code in this class should arguably be inside sandbox.py.
    However, extraction is somewhat difficult given the additions
    MozbuildSandbox has over Sandbox (e.g. the concept of included files -
    which affect error messages, of course).
    """

    def __init__(
        self,
        file_stack,
        trace,
        sandbox_exec_error=None,
        sandbox_load_error=None,
        validation_error=None,
        other_error=None,
        sandbox_called_error=None,
    ):
        self.file_stack = file_stack
        self.trace = trace
        self.sandbox_called_error = sandbox_called_error
        self.sandbox_exec = sandbox_exec_error
        self.sandbox_load = sandbox_load_error
        self.validation_error = validation_error
        self.other = other_error

    @property
    def main_file(self):
        return self.file_stack[-1]

    @property
    def actual_file(self):
        # We report the file that called out to the file that couldn't load.
        if self.sandbox_load is not None:
            if len(self.sandbox_load.file_stack) > 1:
                return self.sandbox_load.file_stack[-2]

            if len(self.file_stack) > 1:
                return self.file_stack[-2]

        if self.sandbox_error is not None and len(self.sandbox_error.file_stack):
            return self.sandbox_error.file_stack[-1]

        return self.file_stack[-1]

    @property
    def sandbox_error(self):
        return self.sandbox_exec or self.sandbox_load or self.sandbox_called_error

    def __str__(self):
        s = StringIO()

        delim = "=" * 30
        s.write("\n%s\nFATAL ERROR PROCESSING MOZBUILD FILE\n%s\n\n" % (delim, delim))

        s.write("The error occurred while processing the following file:\n")
        s.write("\n")
        s.write("    %s\n" % self.actual_file)
        s.write("\n")

        if self.actual_file != self.main_file and not self.sandbox_load:
            s.write("This file was included as part of processing:\n")
            s.write("\n")
            s.write("    %s\n" % self.main_file)
            s.write("\n")

        if self.sandbox_error is not None:
            self._print_sandbox_error(s)
        elif self.validation_error is not None:
            s.write("The error occurred when validating the result of ")
            s.write("the execution. The reported error is:\n")
            s.write("\n")
            s.write(
                "".join("    %s\n" % l for l in str(self.validation_error).splitlines())
            )
            s.write("\n")
        else:
            s.write("The error appears to be part of the %s " % __name__)
            s.write("Python module itself! It is possible you have stumbled ")
            s.write("across a legitimate bug.\n")
            s.write("\n")

            for l in traceback.format_exception(
                type(self.other), self.other, self.trace
            ):
                s.write(str(l))

        return s.getvalue()

    def _print_sandbox_error(self, s):
        # Try to find the frame of the executed code.
        script_frame = None

        # We don't currently capture the trace for SandboxCalledError.
        # Therefore, we don't get line numbers from the moz.build file.
        # FUTURE capture this.
        trace = getattr(self.sandbox_error, "trace", None)
        frames = []
        if trace:
            frames = traceback.extract_tb(trace)
        for frame in frames:
            if frame[0] == self.actual_file:
                script_frame = frame

            # Reset if we enter a new execution context. This prevents errors
            # in this module from being attributes to a script.
            elif frame[0] == __file__ and frame[2] == "exec_function":
                script_frame = None

        if script_frame is not None:
            s.write("The error was triggered on line %d " % script_frame[1])
            s.write("of this file:\n")
            s.write("\n")
            s.write("    %s\n" % script_frame[3])
            s.write("\n")

        if self.sandbox_called_error is not None:
            self._print_sandbox_called_error(s)
            return

        if self.sandbox_load is not None:
            self._print_sandbox_load_error(s)
            return

        self._print_sandbox_exec_error(s)

    def _print_sandbox_called_error(self, s):
        assert self.sandbox_called_error is not None

        s.write("A moz.build file called the error() function.\n")
        s.write("\n")
        s.write("The error it encountered is:\n")
        s.write("\n")
        s.write("    %s\n" % self.sandbox_called_error.message)
        s.write("\n")
        s.write("Correct the error condition and try again.\n")

    def _print_sandbox_load_error(self, s):
        assert self.sandbox_load is not None

        if self.sandbox_load.illegal_path is not None:
            s.write("The underlying problem is an illegal file access. ")
            s.write("This is likely due to trying to access a file ")
            s.write("outside of the top source directory.\n")
            s.write("\n")
            s.write("The path whose access was denied is:\n")
            s.write("\n")
            s.write("    %s\n" % self.sandbox_load.illegal_path)
            s.write("\n")
            s.write("Modify the script to not access this file and ")
            s.write("try again.\n")
            return

        if self.sandbox_load.read_error is not None:
            if not os.path.exists(self.sandbox_load.read_error):
                s.write("The underlying problem is we referenced a path ")
                s.write("that does not exist. That path is:\n")
                s.write("\n")
                s.write("    %s\n" % self.sandbox_load.read_error)
                s.write("\n")
                s.write("Either create the file if it needs to exist or ")
                s.write("do not reference it.\n")
            else:
                s.write("The underlying problem is a referenced path could ")
                s.write("not be read. The trouble path is:\n")
                s.write("\n")
                s.write("    %s\n" % self.sandbox_load.read_error)
                s.write("\n")
                s.write("It is possible the path is not correct. Is it ")
                s.write("pointing to a directory? It could also be a file ")
                s.write("permissions issue. Ensure that the file is ")
                s.write("readable.\n")

            return

        # This module is buggy if you see this.
        raise AssertionError("SandboxLoadError with unhandled properties!")

    def _print_sandbox_exec_error(self, s):
        assert self.sandbox_exec is not None

        inner = self.sandbox_exec.exc_value

        if isinstance(inner, SyntaxError):
            s.write("The underlying problem is a Python syntax error ")
            s.write("on line %d:\n" % inner.lineno)
            s.write("\n")
            s.write("    %s\n" % inner.text)
            if inner.offset:
                s.write((" " * (inner.offset + 4)) + "^\n")
            s.write("\n")
            s.write("Fix the syntax error and try again.\n")
            return

        if isinstance(inner, KeyError):
            self._print_keyerror(inner, s)
        elif isinstance(inner, ValueError):
            self._print_valueerror(inner, s)
        else:
            self._print_exception(inner, s)

    def _print_keyerror(self, inner, s):
        if not inner.args or inner.args[0] not in ("global_ns", "local_ns"):
            self._print_exception(inner, s)
            return

        if inner.args[0] == "global_ns":
            import difflib

            verb = None
            if inner.args[1] == "get_unknown":
                verb = "read"
            elif inner.args[1] == "set_unknown":
                verb = "write"
            elif inner.args[1] == "reassign":
                s.write("The underlying problem is an attempt to reassign ")
                s.write("a reserved UPPERCASE variable.\n")
                s.write("\n")
                s.write("The reassigned variable causing the error is:\n")
                s.write("\n")
                s.write("    %s\n" % inner.args[2])
                s.write("\n")
                s.write('Maybe you meant "+=" instead of "="?\n')
                return
            else:
                raise AssertionError("Unhandled global_ns: %s" % inner.args[1])

            s.write("The underlying problem is an attempt to %s " % verb)
            s.write("a reserved UPPERCASE variable that does not exist.\n")
            s.write("\n")
            s.write("The variable %s causing the error is:\n" % verb)
            s.write("\n")
            s.write("    %s\n" % inner.args[2])
            s.write("\n")
            close_matches = difflib.get_close_matches(
                inner.args[2], VARIABLES.keys(), 2
            )
            if close_matches:
                s.write("Maybe you meant %s?\n" % " or ".join(close_matches))
                s.write("\n")

            if inner.args[2] in DEPRECATION_HINTS:
                s.write(
                    "%s\n" % textwrap.dedent(DEPRECATION_HINTS[inner.args[2]]).strip()
                )
                return

            s.write("Please change the file to not use this variable.\n")
            s.write("\n")
            s.write("For reference, the set of valid variables is:\n")
            s.write("\n")
            s.write(", ".join(sorted(VARIABLES.keys())) + "\n")
            return

        s.write("The underlying problem is a reference to an undefined ")
        s.write("local variable:\n")
        s.write("\n")
        s.write("    %s\n" % inner.args[2])
        s.write("\n")
        s.write("Please change the file to not reference undefined ")
        s.write("variables and try again.\n")

    def _print_valueerror(self, inner, s):
        if not inner.args or inner.args[0] not in ("global_ns", "local_ns"):
            self._print_exception(inner, s)
            return

        assert inner.args[1] == "set_type"

        s.write("The underlying problem is an attempt to write an illegal ")
        s.write("value to a special variable.\n")
        s.write("\n")
        s.write("The variable whose value was rejected is:\n")
        s.write("\n")
        s.write("    %s" % inner.args[2])
        s.write("\n")
        s.write("The value being written to it was of the following type:\n")
        s.write("\n")
        s.write("    %s\n" % type(inner.args[3]).__name__)
        s.write("\n")
        s.write("This variable expects the following type(s):\n")
        s.write("\n")
        if type(inner.args[4]) is type:
            s.write("    %s\n" % inner.args[4].__name__)
        else:
            for t in inner.args[4]:
                s.write("    %s\n" % t.__name__)
        s.write("\n")
        s.write("Change the file to write a value of the appropriate type ")
        s.write("and try again.\n")

    def _print_exception(self, e, s):
        s.write("An error was encountered as part of executing the file ")
        s.write("itself. The error appears to be the fault of the script.\n")
        s.write("\n")
        s.write("The error as reported by Python is:\n")
        s.write("\n")
        s.write("    %s\n" % traceback.format_exception_only(type(e), e))


class BuildReader:
    """Read a tree of mozbuild files into data structures.

    This is where the build system starts. You give it a tree configuration
    (the output of configuration) and it executes the moz.build files and
    collects the data they define.

    The reader can optionally call a callable after each sandbox is evaluated
    but before its evaluated content is processed. This gives callers the
    opportunity to modify contexts before side-effects occur from their
    content. This callback receives the ``Context`` containing the result of
    each sandbox evaluation. Its return value is ignored.
    """

    def __init__(self, config, finder=default_finder):
        self.config = config

        self._log = logging.getLogger(__name__)
        self._read_files = {}
        self._execution_stack = []
        self.finder = finder

        # Finder patterns to ignore when searching for moz.build files.
        # Keep this logic in sync with `all_mozbuild_paths`
        ignores = {
            # Ignore fake moz.build files used for testing moz.build.
            "python/mozbuild/mozbuild/test",
            "testing/mozbase/moztest/tests/data",
            # Ignore object directories.
            "obj*",
            # Ignore scratch directories that can hold whole checkouts.
            "artifacts",
            ".claude/worktrees",
        }

        # Also ignore any other directories that could be objdirs, but don't
        # necessarily start with the string 'obj'.
        objdir_finder = FileFinder(self.config.topsrcdir, ignore=ignores)
        for path, _file in objdir_finder.find("*/config.status"):
            ignores.add(os.path.dirname(path))
        del objdir_finder

        self._relevant_mozbuild_finder = FileFinder(
            self.config.topsrcdir, ignore=ignores
        )

        max_workers = cpu_count()
        if sys.platform.startswith("win"):
            # In python 3, on Windows, ProcessPoolExecutor uses
            # _winapi.WaitForMultipleObjects, which doesn't work on large
            # number of objects. It also has some automatic capping to avoid
            # _winapi.WaitForMultipleObjects being unhappy as a consequence,
            # but that capping is actually insufficient in python 3.7 and 3.8
            # (as well as inexistent in older versions). So we cap ourselves
            # to 60, see https://bugs.python.org/issue26903#msg365886.
            max_workers = min(max_workers, 60)
        # The NSS gyp configuration uses CC and CFLAGS to determine the
        # floating-point ABI on arm. Only set them in the gyp worker processes,
        # as leaking them into our own environment would affect any other
        # command spawned later by the same mach invocation (e.g. gradle
        # rerunning configure, bug 2072855).
        gyp_env = {
            "CC": mozshellutil.quote(*config.substs.get("CC", ())),
            "CFLAGS": mozshellutil.quote(*config.substs.get("CC_BASE_FLAGS", ())),
        }
        self._max_workers = max_workers
        self._gyp_env = gyp_env
        self._gyp_worker_pool = ProcessPoolExecutor(
            max_workers=max_workers,
            initializer=_init_gyp_worker,
            initargs=(gyp_env,),
        )
        self._gyp_processors = []
        self._execution_time = 0.0
        self._file_count = 0
        self._gyp_execution_time = 0.0
        self._gyp_file_count = 0
        # State of the parallel reading, see _read_top.
        self._defer_gyp = False
        self._defer_depth = None
        self._deferred_reads = []
        self._shared = None
        self._process = None
        self._split_deadline = None
        # The length of the execution stack above the subtree a worker process
        # reads, and the (descent, count) of the subtrees it leaves.
        self._split_base = None
        self._split_reads = []
        # The directories of the moz.build files that a worker process
        # executed to read a subtree below them, by descent.
        self._split_parents = {}
        self._pool_shutdown = None

    def summary(self):
        return ExecutionSummary(
            "Finished reading {file_count:d} moz.build files in {execution_time:.2f}s",
            file_count=self._file_count,
            execution_time=self._execution_time,
        )

    def gyp_summary(self):
        return ExecutionSummary(
            "Read {file_count:d} gyp files in parallel contributing "
            "{execution_time:.2f}s to total wall time",
            file_count=self._gyp_file_count,
            execution_time=self._gyp_execution_time,
        )

    def read_topsrcdir(self, parallel=False, process=None):
        """Read the tree of linked moz.build files.

        This starts with the tree's top-most moz.build file and descends into
        all linked moz.build files until all relevant files have been evaluated.

        This is a generator of Context instances. As each moz.build file is
        read, a new Context is created and emitted.

        With ``parallel``, most moz.build files are read in worker processes.
        The same contexts are emitted in the same order, but a consumer
        modifying a context doesn't affect the reading of the directories
        below it. The reading time in summary() is then the time this process
        spends reading and waiting for the workers.

        The worker processes call ``process``, a picklable function, with each
        of the contexts they read other than SubContexts, and these contexts
        are emitted as ProcessedContext instances holding its result.
        """
        if parallel and self._max_workers > 1:
            yield from self._read_topsrcdir_parallel(process)
        else:
            path = mozpath.join(self.config.topsrcdir, "moz.build")
            yield from self.read_mozbuild(path, self.config)
        all_gyp_paths = set()
        for g in self._gyp_processors:
            for gyp_context in g.results:
                all_gyp_paths |= gyp_context.all_paths
                yield gyp_context
            self._gyp_execution_time += g.execution_time
        self._gyp_file_count += len(all_gyp_paths)

        def shutdown():
            with resource_marker("configure", "stop moz.build reader processes"):
                self._gyp_worker_pool.shutdown()

        # config_status forks the backend workers where it can, which needs one thread.
        if "fork" not in multiprocessing.get_all_start_methods():
            self._pool_shutdown = threading.Thread(target=shutdown)
            self._pool_shutdown.start()
        else:
            shutdown()

    def _tracked_mozbuild_paths(self):
        paths = []
        for subdir in ("", "comm"):
            path = mozpath.join(self.config.topsrcdir, subdir)
            if subdir and not os.path.exists(path):
                continue
            if (
                tracked := get_vcs_tracked_files(path, ["**/moz.build"], untracked=True)
            ) is None:
                return None
            paths += [mozpath.join(subdir, p) for p in tracked]
        return paths

    def all_mozbuild_paths(self):
        """Iterator over all available moz.build files.

        This method has little to do with the reader. It should arguably belong
        elsewhere.
        """
        base_dir = self._relevant_mozbuild_finder.base
        # Share the ignores at the cost of a little bit of speed and readability
        ignores = self._relevant_mozbuild_finder.ignore

        if (tracked := self._tracked_mozbuild_paths()) is not None:
            ignored = mozpath.matcher(ignores)
            for path in tracked:
                if ignored(path):
                    continue
                if os.path.exists(mozpath.join(base_dir, path)):
                    yield path
            return

        # In the future, we may traverse moz.build files by looking
        # for DIRS references in the AST, even if a directory is added behind
        # a conditional. For now, just walk the filesystem.
        #
        # The implementation below replaces using
        # `self._relevant_mozbuild_finder.find("**/moz.build")`, in addition to
        # filtering out folders that contain a `config.status` file (see below).

        def should_include_dir(relpath, d):
            d = mozpath.join(relpath, d)
            # faster than `any(match)`
            return all(not mozpath.match(d, p) for p in ignores)

        for full_path, dirs, files in os.walk(base_dir, topdown=True):
            if "config.status" in files:
                # Also ignore any other directories that could be objdirs,
                # but don't necessarily start with the string 'obj'.
                continue

            # faster than `os.path.relpath` and we know the path is always
            # relative to the root
            relpath = full_path[len(base_dir) + len(os.path.sep) :]

            dirs[:] = [
                d
                for d in dirs
                # ignore hidden dirs
                if d[0] != "."
                # ignore specific dirs
                and should_include_dir(relpath, d)
            ]

            if "moz.build" in files:
                yield mozpath.join(relpath, "moz.build")

    def find_variables_from_ast(self, variables, path=None, all_relevant_files=True):
        """Finds all assignments to the specified variables by parsing
        moz.build abstract syntax trees.

        This function only supports two cases, as detailed below.

        1) A dict. Keys and values should both be strings, e.g:

            VARIABLE['foo'] = 'bar'

        This is an `Assign` node with a `Subscript` target. The `Subscript`'s
        value is a `Name` node with id "VARIABLE". The slice of this target is
        an `Index` node and its value is a `Str` with value "foo".

        2) A simple list. Values should be strings, e.g: The target of the
        assignment should be a Name node. Values should be a List node,
        whose elements are Str nodes. e.g:

            VARIABLE += ['foo']

        This is an `AugAssign` node with a `Name` target with id "VARIABLE".
        The value is a `List` node containing one `Str` element whose value is
        "foo".

        With a little work, this function could support other types of
        assignment. But if we end up writing a lot of AST code, it might be
        best to import a high-level AST manipulation library into the tree.

        Args:
            variables (list): A list of variable assignments to capture.
            path (str): A path relative to the source dir. If specified, only
                `moz.build` files relevant to this path will be parsed. Otherwise
                all `moz.build` files are parsed.
            all_relevant_files (bool): Whether to look at all relevant paths
                (the default), or only look at the specific path passed in.
                If you set this to False, `path` must also be specified and
                point to a moz.build file.

        Returns:
            A generator that generates tuples of the form `(<moz.build path>,
            <variable name>, <key>, <value>)`. The `key` will only be
            defined if the variable is an object, otherwise it is `None`.
        """
        if isinstance(variables, str):
            variables = [variables]

        variables_matcher = re.compile("|".join(variables))

        def assigned_variable(node):
            # This is not correct, but we don't care yet.
            if hasattr(node, "targets"):
                # Nothing in moz.build does multi-assignment (yet). So error if
                # we see it.
                assert len(node.targets) == 1

                target = node.targets[0]
            else:
                target = node.target

            if isinstance(target, (ast.Subscript, ast.Attribute)):
                if not isinstance(target.value, ast.Name):
                    return None, None
                name = target.value.id
            elif isinstance(target, ast.Name):
                name = target.id
            else:
                return None, None

            if name not in variables:
                return None, None

            key = None
            if isinstance(target, ast.Subscript):
                # We need to branch to deal with python version differences.
                if isinstance(target.slice, ast.Constant):
                    # Python >= 3.9
                    assert isinstance(target.slice.value, str)
                    key = target.slice.value
                else:
                    # Others
                    assert isinstance(target.slice, ast.Index)
                    assert isinstance(target.slice.value, ast.Constant)
                    key = target.slice.value.value
            elif isinstance(target, ast.Attribute):
                assert isinstance(target.attr, str)
                key = target.attr

            return name, key

        def assigned_values(node):
            value = node.value
            if isinstance(value, ast.List):
                for v in value.elts:
                    assert isinstance(v, ast.Constant)
                    yield v.value
            else:
                assert isinstance(value, ast.Constant)
                yield value.value

        assignments = []

        class Visitor(ast.NodeVisitor):
            def helper(self, node):
                name, key = assigned_variable(node)
                if not name:
                    return

                for v in assigned_values(node):
                    assignments.append((name, key, v))

            def visit_Assign(self, node):
                self.helper(node)

            def visit_AugAssign(self, node):
                self.helper(node)

        if not all_relevant_files:
            if not path:
                raise Exception(
                    "all_relevant_files was set to False but you did not pass a path."
                )
            mozbuild_paths = [path]
        elif path:
            mozbuild_paths = chain(*self._find_relevant_mozbuilds([path]).values())
        else:
            mozbuild_paths = self.all_mozbuild_paths()

        for p in mozbuild_paths:
            full = os.path.join(self.config.topsrcdir, p)

            with open(full, encoding="utf-8") as fh:
                source = fh.read()

            # No need to do the heavy parsing if there is no literal mention of
            # the variables
            if not re.search(variables_matcher, source):
                continue

            assignments[:] = []
            tree = ast.parse(source, full)
            Visitor().visit(tree)

            for name, key, value in assignments:
                yield p, name, key, value

    # Depth of the moz.build files below which _read_topsrcdir_parallel reads
    # each subtree in a worker process.
    PARALLEL_READ_DEPTH = 2

    # Time in seconds after which a worker process stops descending into the
    # directories of the subtree it reads, and returns them to be read as
    # subtrees of their own, so that large subtrees are read by several
    # workers. The contexts read don't depend on it. A time rather than a
    # number of files, because executing a moz.build file takes from less
    # than a millisecond to more than 100ms.
    PARALLEL_READ_SPLIT_TIME = 0.05

    # The maximum number of groups of sibling directories a worker leaves to
    # other workers when it splits the DIRS of a moz.build file.
    PARALLEL_READ_SPLIT_COUNT = 4

    # The BuildReader of a worker process of _read_topsrcdir_parallel.
    _worker_reader = None

    @staticmethod
    def _init_worker(config, finder, gyp_env, process, split_time, split_count):
        _init_gyp_worker(gyp_env)
        reader = BuildReader._worker_reader = BuildReader(
            config, finder or default_finder
        )
        reader.PARALLEL_READ_SPLIT_TIME = split_time
        reader.PARALLEL_READ_SPLIT_COUNT = split_count
        reader._process = process
        # The main process creates the GYP processors.
        reader._defer_gyp = True
        reader._read_top()

    @staticmethod
    def _read_subtree_in_worker(index, descent, count):
        return BuildReader._worker_reader._read_subtree(index, descent, count)

    def _read_top(self):
        """Reads the moz.build files down to PARALLEL_READ_DEPTH, in the main
        process and in each worker process of _read_topsrcdir_parallel.

        Returns the contexts read, where each subtree below them is replaced
        by its index in self._deferred_reads. Reading is deterministic, so the
        processes get the same subtrees, and equivalent objects to share in
        self._shared.
        """
        self._defer_depth = self.PARALLEL_READ_DEPTH
        try:
            items = list(
                self.read_mozbuild(
                    mozpath.join(self.config.topsrcdir, "moz.build"), self.config
                )
            )
        finally:
            self._defer_depth = None
        self._shared = [
            self.finder,
            VARIABLES,
            *(c.VARIABLES for c in SUBCONTEXTS.values()),
            self.config,
        ]
        return items

    def _read_subtree(self, index, descent, count):
        """Reads subtrees in a worker process.

        ``index`` is the index of a subtree in self._deferred_reads, and
        ``descent`` the paths of the moz.build files from the top of that
        subtree to the top of the subtree to read, and of the ``count - 1``
        directories that follow it in the DIRS of its parent.

        Returns the pickled contexts and the (descent, count) of the subtrees
        left to read as subtrees of their own, which the contexts refer to by
        their index, or the error message if reading fails.
        """
        path, config, metadata, stack = self._deferred_reads[index]
        if path != descent[0]:
            raise Exception(
                f"A worker process found {path} instead of {descent[0]} "
                "while reading moz.build files"
            )
        self._split_base = len(stack)
        if len(descent) == 1:
            items = self.read_mozbuild(path, config, metadata=_copy_metadata(metadata))
        else:
            parent, children = self._split_parent(index, descent)
            items = self._reader_errors(
                self._read_children(
                    parent,
                    mozpath.relpath(parent.main_path, self.config.topsrcdir),
                    [(d, _copy_metadata(m)) for d, m in children[:count]],
                )
            )
        self._read_files = {}
        self._file_count = 0
        self._execution_stack = [*stack, *descent[:-1]]
        self._split_reads = []
        self._split_deadline = time.monotonic() + self.PARALLEL_READ_SPLIT_TIME
        contexts = []
        results = [] if self._process else None
        try:
            # Processing the contexts as they are read makes it count towards
            # PARALLEL_READ_SPLIT_TIME.
            for item in items:
                contexts.append(item)
                if results is not None:
                    results.append(
                        None
                        if isinstance(item, (int, SubContext))
                        else self._process(item)
                    )
        except BuildReaderError as e:
            return str(e)
        finally:
            self._split_deadline = None
        data = BytesIO()
        _ContextPickler(data, self._shared).dump((
            contexts,
            results,
            self._read_files,
            self._file_count,
        ))
        return data.getvalue(), self._split_reads

    def _split_parent(self, index, descent):
        """Returns the context of the moz.build file whose DIRS has the last
        directory of a descent, and the (directory, metadata) of its DIRS from
        that one on.

        The metadata hold the templates defined in the moz.build files above,
        which can't be pickled, so the worker executes these files, once.
        """
        path, config, metadata, _ = self._deferred_reads[index]
        for i, child_path in enumerate(descent[1:], 1):
            parent = self._split_parents.get(descent[:i])
            if parent is None:
                context, sandbox = self._exec_mozbuild(
                    path, config, _copy_metadata(metadata), again=True
                )
                dirs = context.get("DIRS", [])
                parent = self._split_parents[descent[:i]] = (
                    context,
                    list(self._child_metadata(context, sandbox, dirs).items()),
                )
            context, children = parent
            for position, (d, metadata) in enumerate(children):
                if d.join("moz.build").full_path == child_path:
                    break
            else:
                raise Exception(
                    f"A worker process didn't find {child_path} in the DIRS of "
                    f"{path} while reading moz.build files"
                )
            path = child_path
            config = context.config
        return context, children[position:]

    def _read_topsrcdir_parallel(self, process):
        """Reads the top of the tree, and the subtrees below it in worker
        processes, which read the top of the tree too. Yields the same
        contexts in the same order as read_mozbuild."""
        # Each worker reads the top of the tree again, and past that number,
        # the main process unpickling their contexts is the bottleneck.
        max_workers = min(self._max_workers, 16)
        pool = ProcessPoolExecutor(
            max_workers=max_workers,
            initializer=BuildReader._init_worker,
            initargs=(
                self.config,
                None if self.finder is default_finder else self.finder,
                self._gyp_env,
                process,
                self.PARALLEL_READ_SPLIT_TIME,
                self.PARALLEL_READ_SPLIT_COUNT,
            ),
        )
        # The GYP processors use the same pool, as forking the workers of a
        # second pool while the threads of this one run could deadlock.
        self._gyp_worker_pool.shutdown()
        self._gyp_worker_pool = pool
        try:
            error = None
            self._defer_gyp = True
            try:
                items = self._read_top()
                # The worker processes are started on the first submission.
                with resource_marker("configure", "start moz.build reader processes"):
                    futures = [
                        self._submit_subtree(pool, i, (read[0],), 1)
                        for i, read in enumerate(self._deferred_reads)
                    ]
                for item in items:
                    if isinstance(item, int):
                        contexts = self._receive_subtree(futures[item])
                    else:
                        contexts = (item,)
                    for out in contexts:
                        yield out
                        context = (
                            out.context if isinstance(out, ProcessedContext) else out
                        )
                        if not isinstance(context, SubContext):
                            self._add_gyp_processors(context)
            except (BuildReaderError, SandboxValidationError, _SubtreeError) as e:
                error = e
            finally:
                self._defer_gyp = False
            # Outside of the except block, so that the error isn't chained to
            # the one the serial reading raises.
            if error:
                pool.shutdown(cancel_futures=True)
                self._raise_serial_error(error)
        except BaseException:
            pool.shutdown(cancel_futures=True)
            raise

    def _submit_subtree(self, pool, index, descent, count):
        """Submits _read_subtree(index, descent, count) to the pool. Returns a
        future giving the pickled contexts and the futures of the subtrees the
        worker left to read, which are submitted as soon as it returns, or the
        error message and None."""
        future = Future()

        def done(worker_future):
            try:
                result = worker_future.result()
                if isinstance(result, str):
                    future.set_result((result, None))
                    return
                data, splits = result
                future.set_result((
                    data,
                    [self._submit_subtree(pool, index, d, c) for d, c in splits],
                ))
            except BaseException as e:
                # Including the pool being shut down after an error.
                future.set_exception(e)

        pool.submit(
            BuildReader._read_subtree_in_worker, index, descent, count
        ).add_done_callback(done)
        return future

    def _receive_subtree(self, future):
        """Yields the contexts of a subtree read by a worker process, and of
        the subtrees it left to read as subtrees of their own."""
        start = time.monotonic()
        result, split_futures = future.result()
        if isinstance(result, str):
            raise _SubtreeError(result)
        # Unpickling only creates objects that stay alive, but the garbage
        # collections it triggers go through all the objects of the contexts
        # received before, which makes it 5 times slower.
        gc_was_enabled = gc.isenabled()
        gc.disable()
        try:
            contexts, results, read_files, file_count = _ContextUnpickler(
                BytesIO(result), self._shared
            ).load()
        finally:
            if gc_was_enabled:
                gc.enable()
        if read_files.keys() & self._read_files.keys():
            raise _SubtreeError("A directory was added to DIRS twice")
        self._read_files.update(read_files)
        self._file_count += file_count
        self._execution_time += time.monotonic() - start
        for i, context in enumerate(contexts):
            if isinstance(context, int):
                yield from self._receive_subtree(split_futures[context])
            elif results is None or isinstance(context, SubContext):
                yield context
            else:
                yield ProcessedContext(context, results[i])

    def _raise_serial_error(self, error):
        """Reads the tree serially, to raise the same error from the same
        place as read_topsrcdir without ``parallel``. Errors in the parallel
        reading can differ, because it doesn't read files in the same order.
        """
        reader = BuildReader(self.config, self.finder)
        try:
            for _ in reader.read_mozbuild(
                mozpath.join(self.config.topsrcdir, "moz.build"), self.config
            ):
                pass
        finally:
            reader._gyp_worker_pool.shutdown(cancel_futures=True)
        raise Exception(
            "Reading moz.build files in parallel failed, but not serially"
        ) from error

    def read_mozbuild(self, path, config, descend=True, metadata={}):
        """Read and process a mozbuild file, descending into children.

        This starts with a single mozbuild file, executes it, and descends into
        other referenced files per our traversal logic.

        The traversal logic is to iterate over the ``*DIRS`` variables, treating
        each element as a relative directory path. For each encountered
        directory, we will open the moz.build file located in that
        directory in a new Sandbox and process it.

        If descend is True (the default), we will descend into child
        directories and files per variable values.

        Arbitrary metadata in the form of a dict can be passed into this
        function. This feature is intended to facilitate the build reader
        injecting state and annotations into moz.build files that is
        independent of the sandbox's execution context.

        Traversal is performed depth first (for no particular reason).
        """
        self._execution_stack.append(path)
        yield from self._reader_errors(
            self._read_mozbuild(path, config, descend=descend, metadata=metadata)
        )

    def _reader_errors(self, items):
        """Yields the given items, turning the errors raised while reading
        the moz.build file at the top of the execution stack into a
        BuildReaderError."""
        try:
            yield from items

        except BuildReaderError as bre:
            raise bre

        except SandboxCalledError as sce:
            raise BuildReaderError(
                list(self._execution_stack), sys.exc_info()[2], sandbox_called_error=sce
            )

        except SandboxExecutionError as se:
            raise BuildReaderError(
                list(self._execution_stack), sys.exc_info()[2], sandbox_exec_error=se
            )

        except SandboxLoadError as sle:
            raise BuildReaderError(
                list(self._execution_stack), sys.exc_info()[2], sandbox_load_error=sle
            )

        except SandboxValidationError as ve:
            raise BuildReaderError(
                list(self._execution_stack), sys.exc_info()[2], validation_error=ve
            )

        except Exception as e:
            raise BuildReaderError(
                list(self._execution_stack), sys.exc_info()[2], other_error=e
            )

    def _read_mozbuild(self, path, config, descend, metadata):
        path = mozpath.normpath(path)
        relpath = mozpath.relpath(path, config.topsrcdir)

        # NOTE: descend case is handled in the loop below.
        if not descend:
            if relpath in self._read_files:
                log(
                    self._log,
                    logging.WARNING,
                    "read_already",
                    {"path": path},
                    f"File already read. Skipping: {path}",
                )
                return

            self._read_files[relpath] = (relpath, "")

        context, sandbox = self._exec_mozbuild(path, config, metadata)

        # Yield main context before doing any processing. This gives immediate
        # consumers an opportunity to change state before our remaining
        # processing is performed.
        yield context

        # We need the list of directories pre-gyp processing for later.
        dirs = list(context.get("DIRS", []))

        if not self._defer_gyp:
            self._add_gyp_processors(context)

        yield from sandbox.subcontexts

        # Traverse into referenced files.
        recurse_info = self._child_metadata(context, sandbox, dirs)
        yield from self._read_children(
            context, relpath, list(recurse_info.items()), descend
        )

        self._execution_stack.pop()

    def _read_children(self, context, relpath, children, descend=True):
        """Reads the moz.build files of the given (directory, metadata) of the
        DIRS of a context, and below them."""
        for i, (path, child_metadata) in enumerate(children):
            child_path = path.join("moz.build").full_path

            # Ensure we don't break out of the topsrcdir. We don't do realpath
            # because it isn't necessary. If there are symlinks in the srcdir,
            # that's not our problem. We're not a hosted application: we don't
            # need to worry about security too much.
            if not is_read_allowed(child_path, context.config):
                raise SandboxValidationError(
                    "Attempting to process file outside of allowed paths: %s"
                    % child_path,
                    context,
                )

            if not descend:
                continue

            # Reading the first directory ensures that the subtrees left to
            # read are smaller than the one being read.
            if (
                i
                and self._split_deadline is not None
                and time.monotonic() >= self._split_deadline
            ):
                yield from self._split_children(children[i:])
                return

            child_relpath = mozpath.relpath(child_path, self.config.topsrcdir)

            if child_relpath in self._read_files:
                (prev_parent, prev_path) = self._read_files[child_relpath]
                raise Exception(
                    f"File already read. A directory should not be added to DIRS twice: {child_relpath} is referred from {prev_parent} as '{prev_path}', and {relpath} as '{path}'"
                )
            # A SourcePath refers to its context, which pickling _read_files
            # would then include.
            self._read_files[child_relpath] = (relpath, str(path))

            if self._defer_depth and len(self._execution_stack) >= self._defer_depth:
                self._deferred_reads.append((
                    child_path,
                    context.config,
                    child_metadata,
                    list(self._execution_stack),
                ))
                yield len(self._deferred_reads) - 1
                continue

            yield from self.read_mozbuild(
                child_path, context.config, metadata=child_metadata
            )

    def _split_children(self, children):
        """Leaves the given children of the moz.build file at the top of the
        execution stack to read as subtrees of their own, in at most
        PARALLEL_READ_SPLIT_COUNT groups of consecutive directories, and
        yields the indices of these groups in self._split_reads."""
        groups = min(len(children), self.PARALLEL_READ_SPLIT_COUNT)
        for g in range(groups):
            start = g * len(children) // groups
            end = (g + 1) * len(children) // groups
            self._split_reads.append((
                (
                    *self._execution_stack[self._split_base :],
                    children[start][0].join("moz.build").full_path,
                ),
                end - start,
            ))
            yield len(self._split_reads) - 1

    def _exec_mozbuild(self, path, config, metadata, again=False):
        """Executes a moz.build file, and returns its context and sandbox.
        ``again`` is for a file executed another time, for the metadata of
        the directories below it."""
        log(
            self._log,
            logging.DEBUG,
            "read_mozbuild",
            {"path": path},
            f"Reading file again: {path}" if again else f"Reading file: {path}",
        )

        time_start = time.monotonic()

        relpath = mozpath.relpath(path, config.topsrcdir)

        context = Context(VARIABLES, config, self.finder)
        sandbox = MozbuildSandbox(context, metadata=metadata, finder=self.finder)
        sandbox.exec_file(path)
        hook = config.substs.get("MOZ_BUILD_HOOK")
        if hook:
            sandbox.exec_file(hook, becomes_current_path=False)

        # Add all EXPORTS to SOURCE_HEADERS
        if exports := context.get("EXPORTS"):
            exported_headers = {
                hdr
                for _, v in exports.walk()
                for hdr in v
                if hdr.endswith((".h", ".hpp"))
            }
            for source_header in sandbox["SOURCE_HEADERS"]:
                if source_header in exported_headers:
                    raise SandboxValidationError(
                        f"SOURCE_HEADERS lists {source_header} which is already listed in EXPORTS",
                        context,
                    )

            exported_headers = sorted(exported_headers, key=str.lower)
            sandbox["SOURCE_HEADERS"] += exported_headers

        time_end = time.monotonic()
        self._execution_time += time_end - time_start
        record_resource_marker(
            "moz.build again" if again else "moz.build",
            time_start,
            time_end,
            {"type": "Text", "text": relpath},
        )
        self._file_count += len(context.all_paths)
        return context, sandbox

    def _child_metadata(self, context, sandbox, dirs):
        """Returns the metadata to read each of the given directories with."""
        # It's very tempting to use a set here. Unfortunately, the recursive
        # make backend needs order preserved. Once we autogenerate all backend
        # files, we should be able to convert this to a set.
        recurse_info = {}
        for d in dirs:
            if d in recurse_info:
                raise SandboxValidationError(
                    "Directory (%s) registered multiple times"
                    % (mozpath.relpath(d.full_path, context.srcdir)),
                    context,
                )

            recurse_info[d] = {}
            for key in sandbox.metadata:
                if key == "exports":
                    sandbox.recompute_exports()

                recurse_info[d][key] = dict(sandbox.metadata[key])
        return recurse_info

    def _add_gyp_processors(self, context):
        curdir = mozpath.dirname(context.main_path)

        for target_dir in context.get("GYP_DIRS", []):
            gyp_dir = context["GYP_DIRS"][target_dir]
            for v in ("input", "variables"):
                if not getattr(gyp_dir, v):
                    raise SandboxValidationError(
                        f'Missing value for GYP_DIRS["{target_dir}"].{v}',
                        context,
                    )

            # The make backend assumes contexts for sub-directories are
            # emitted after their parent, so accumulate the gyp contexts.
            # We could emit the parent context before processing gyp
            # configuration, but we need to add the gyp objdirs to that context
            # first.
            from .gyp_reader import GypProcessor

            non_unified_sources = set()
            for s in gyp_dir.non_unified_sources:
                source = SourcePath(context, s)
                if not self.finder.get(source.full_path):
                    raise SandboxValidationError(f"Cannot find {source}.", context)
                non_unified_sources.add(source)
            action_overrides = {}
            for action, script in gyp_dir.action_overrides.items():
                action_overrides[action] = SourcePath(context, script)

            gyp_processor = GypProcessor(
                context.config,
                gyp_dir,
                mozpath.join(curdir, gyp_dir.input),
                mozpath.join(context.objdir, target_dir),
                self._gyp_worker_pool,
                action_overrides,
                non_unified_sources,
            )
            self._gyp_processors.append(gyp_processor)

    def _find_relevant_mozbuilds(self, paths):
        """Given a set of filesystem paths, find all relevant moz.build files.

        We assume that a moz.build file in the directory ancestry of a given path
        is relevant to that path. Let's say we have the following files on disk::

           moz.build
           foo / moz.build
           foo / baz / moz.build
           foo / baz / file1
           other / moz.build
           other / file2

        If ``foo/baz/file1`` is passed in, the relevant moz.build files are
        ``moz.build``, ``foo/moz.build``, and ``foo/baz/moz.build``. For
        ``other/file2``, the relevant moz.build files are ``moz.build`` and
        ``other/moz.build``.

        Returns a dict of input paths to a list of relevant moz.build files.
        The root moz.build file is first and the leaf-most moz.build is last.
        """
        root = self.config.topsrcdir
        result = {}

        @functools.cache
        def exists(path):
            return self._relevant_mozbuild_finder.get(path) is not None

        def itermozbuild(path):
            subpath = ""
            yield "moz.build"
            for part in mozpath.split(path):
                subpath = mozpath.join(subpath, part)
                yield mozpath.join(subpath, "moz.build")

        for path in sorted(paths):
            path = mozpath.normpath(path)
            if os.path.isabs(path):
                if not mozpath.basedir(path, [root]):
                    raise Exception("Path outside topsrcdir: %s" % path)
                path = mozpath.relpath(path, root)

            result[path] = [p for p in itermozbuild(path) if exists(p)]

        return result

    def read_relevant_mozbuilds(self, paths):
        """Read and process moz.build files relevant for a set of paths.

        For an iterable of relative-to-root filesystem paths ``paths``,
        find all moz.build files that may apply to them based on filesystem
        hierarchy and read those moz.build files.

        The return value is a 2-tuple. The first item is a dict mapping each
        input filesystem path to a list of Context instances that are relevant
        to that path. The second item is a list of all Context instances. Each
        Context instance is in both data structures.
        """
        relevants = self._find_relevant_mozbuilds(paths)

        topsrcdir = self.config.topsrcdir

        # Source moz.build file to directories to traverse.
        dirs = defaultdict(set)
        # Relevant path to absolute paths of relevant contexts.
        path_mozbuilds = {}

        # There is room to improve this code (and the code in
        # _find_relevant_mozbuilds) to better handle multiple files in the same
        # directory. Bug 1136966 tracks.
        for path, mbpaths in relevants.items():
            path_mozbuilds[path] = [mozpath.join(topsrcdir, p) for p in mbpaths]

            for i, mbpath in enumerate(mbpaths[0:-1]):
                source_dir = mozpath.dirname(mbpath)
                target_dir = mozpath.dirname(mbpaths[i + 1])

                d = mozpath.normpath(mozpath.join(topsrcdir, mbpath))
                dirs[d].add(mozpath.relpath(target_dir, source_dir))

        # Exporting doesn't work reliably in tree traversal mode. Override
        # the function to no-op.
        functions = dict(FUNCTIONS)

        def export(sandbox):
            return lambda varname: None

        functions["export"] = tuple([export] + list(FUNCTIONS["export"][1:]))

        metadata = {
            "functions": functions,
        }

        contexts = defaultdict(list)
        all_contexts = []
        for context in self.read_mozbuild(
            mozpath.join(topsrcdir, "moz.build"), self.config, metadata=metadata
        ):
            # Explicitly set directory traversal variables to override default
            # traversal rules.
            if not isinstance(context, SubContext):
                for v in ("DIRS", "GYP_DIRS"):
                    context[v][:] = []

                context["DIRS"] = sorted(dirs[context.main_path])

            contexts[context.main_path].append(context)
            all_contexts.append(context)

        result = {}
        for path, mozbuild_paths in path_mozbuilds.items():
            result[path] = functools.reduce(
                lambda x, y: x + y, (contexts[p] for p in mozbuild_paths), []
            )

        return result, all_contexts

    def files_info(self, paths):
        """Obtain aggregate data from Files for a set of files.

        Given a set of input paths, determine which moz.build files may
        define metadata for them, evaluate those moz.build files, and
        apply file metadata rules defined within to determine metadata
        values for each file requested.

        Essentially, for each input path:

        1. Determine the set of moz.build files relevant to that file by
           looking for moz.build files in ancestor directories.
        2. Evaluate moz.build files starting with the most distant.
        3. Iterate over Files sub-contexts.
        4. If the file pattern matches the file we're seeking info on,
           apply attribute updates.
        5. Return the most recent value of attributes.
        """
        paths, _ = self.read_relevant_mozbuilds(paths)

        r = {}

        # Only do wildcard matching if the '*' character is present.
        # Otherwise, mozpath.match will match directories, which we've
        # arbitrarily chosen to not allow.
        def path_matches_pattern(relpath, pattern):
            if pattern == relpath:
                return True

            return "*" in pattern and mozpath.match(relpath, pattern)

        for path, ctxs in paths.items():
            # Should be normalized by read_relevant_mozbuilds.
            assert "\\" not in path

            flags = Files(Context())

            for ctx in ctxs:
                if not isinstance(ctx, Files):
                    continue

                # read_relevant_mozbuilds() normalizes paths and ensures that
                # the contexts have paths in the ancestry of the path. When
                # iterating over tens of thousands of paths, mozpath.relpath()
                # can be very expensive. So, given our assumptions about paths,
                # we implement an optimized version.
                ctx_rel_dir = ctx.relsrcdir
                if ctx_rel_dir:
                    assert path.startswith(ctx_rel_dir)
                    relpath = path[len(ctx_rel_dir) + 1 :]
                else:
                    relpath = path

                if any(path_matches_pattern(relpath, p) for p in ctx.patterns):
                    flags += ctx

            r[path] = flags

        return r
