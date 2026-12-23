# flake8: noqa: F821

from collections import defaultdict

test.compile("source.cpp")
test.run_analysis_script("gcTypes")

# gcFunctions should be the inverse, but we get to rely on unmangled names here.
gcFunctions = test.load_gcFunctions()
assert "void GC()" in gcFunctions
assert "void suppressedFunction()" not in gcFunctions
assert "void halfSuppressedFunction()" in gcFunctions
assert "void unsuppressedFunction()" in gcFunctions
assert "int32 Subcell::method()" in gcFunctions
assert "Cell* f()" in gcFunctions

hazards = test.load_hazards()
hazmap = {haz.variable: haz for haz in hazards}
assert "cell1" not in hazmap
assert "cell2" in hazmap
assert "cell3" in hazmap
assert "cell4" not in hazmap
assert "cell5" not in hazmap
assert "cell6" not in hazmap
assert "<returnvalue>" in hazmap
assert "this" in hazmap

assert hazmap["cell2"].function == "Cell* f()"

# Check that the correct GC call is reported for each hazard. (cell3 has a
# hazard from two different GC calls; it doesn't really matter which is
# reported.)
assert hazmap["cell2"].GCFunction == "void halfSuppressedFunction()"
assert hazmap["cell3"].GCFunction in (
    "void halfSuppressedFunction()",
    "void unsuppressedFunction()",
)
returnval_hazards = set(
    haz.function for haz in hazards if haz.variable == "<returnvalue>"
)
assert "Cell* f()" in returnval_hazards
assert "Cell* refptr_test1()" in returnval_hazards
assert "Cell* refptr_test2()" not in returnval_hazards
assert "Cell* refptr_test3()" in returnval_hazards
assert "Cell* refptr_test4()" in returnval_hazards
assert "Cell* refptr_test5()" not in returnval_hazards
assert "Cell* refptr_test6()" in returnval_hazards
assert "Cell* refptr_test7()" in returnval_hazards
assert "Cell* refptr_test8()" in returnval_hazards
assert "Cell* refptr_test9()" not in returnval_hazards

assert "container1" in hazmap
assert "container2" not in hazmap

# Type names are handy to have in the report.
assert hazmap["cell2"].type == "Cell*"
assert hazmap["<returnvalue>"].type == "Cell*"
assert hazmap["this"].type == "Subcell*"

# loopy hazards. See comments in source.
assert "haz1" not in hazmap
assert "haz2" not in hazmap
assert "haz3" in hazmap
assert "haz4" in hazmap
assert "haz5" in hazmap
assert "haz6" not in hazmap
assert "haz7" not in hazmap
assert "haz8" in hazmap

# safevals hazards. See comments in source.
assert "unsafe1" in hazmap
assert "safe2" not in hazmap
assert "unsafe3" in hazmap
assert "unsafe3b" in hazmap
assert "unsafe4" in hazmap
assert "safe5" not in hazmap
assert "safe6" not in hazmap
assert "unsafe7" in hazmap
assert "safe8" not in hazmap
assert "safe9" not in hazmap
assert "unsafe10" in hazmap
assert "safe11" not in hazmap
assert "safe12" not in hazmap
assert "unsafe13" in hazmap
assert "unsafe14" in hazmap
assert "unsafe15" in hazmap
assert "safe16" not in hazmap
assert "safe17" not in hazmap
assert "safe18" not in hazmap
assert "safe19" not in hazmap
assert "unsafe_std1" in hazmap
assert "safe_std2" not in hazmap
assert "safe_std3" not in hazmap
assert "safe_std4" not in hazmap
assert "unsafe_std5" in hazmap
assert "safe_std6" not in hazmap
assert "unsafe_std7" in hazmap
assert "unsafe_std8" in hazmap

# Known gap: this is technically be a hazard, but it doesn't show up in practice
# so we don't actually care and so allow the analysis to get it wrong.
# assert "unsafe_std9" in hazmap

# method hazard.

byfunc = defaultdict(lambda: defaultdict(dict))
for haz in hazards:
    byfunc[haz.function][haz.variable] = haz

methhaz = byfunc["int32 Subcell::method()"]
assert "this" in methhaz
assert methhaz["this"].type == "Subcell*"

haz_functions = set(haz.function for haz in hazards)

# RefPtr<T> tests.

haz_functions = set(haz.function for haz in hazards)
assert "Cell* refptr_test1()" in haz_functions
assert "Cell* refptr_test2()" not in haz_functions
assert "Cell* refptr_test3()" in haz_functions
assert "Cell* refptr_test4()" in haz_functions
assert "Cell* refptr_test5()" not in haz_functions
assert "Cell* refptr_test6()" in haz_functions
assert "Cell* refptr_test7()" in haz_functions
assert "Cell* refptr_test8()" in haz_functions
assert "Cell* refptr_test9()" not in haz_functions
assert "Cell* refptr_test10()" in haz_functions

# Swaps of values holding refcounted pointers. swap<CellOnly> does not show up
# here because it passes references to pointers.
swap_haz = [f for f in haz_functions if "std::swap" in f]
assert not any("RefAndCell" in f for f in swap_haz)
assert "unsafe_unref" in hazmap
assert any("swap_unrefcounted" in f for f in haz_functions)

# aggr_init tests.

assert "void aggr_init_safe()" not in haz_functions
assert "void aggr_init_unsafe()" in haz_functions

# stack_array tests.

assert "void stack_array()" in haz_functions
haz_vars = byfunc["void stack_array()"]
assert "array" in haz_vars
assert "array2" not in haz_vars

# partial_assignment tests.
assert "void partial_assignments()" in haz_functions
haz_vars = byfunc["void partial_assignments()"]
assert "a1" not in haz_vars
assert "a2" in haz_vars
assert "b1" not in haz_vars
assert "b2" in haz_vars
assert "c1" in haz_vars
assert "c2" in haz_vars
assert "aw1" not in haz_vars
assert "aw2" in haz_vars
assert "aw3" not in haz_vars
assert "bw1" not in haz_vars
assert "bw2" in haz_vars
assert "bw3" not in haz_vars
assert "d" in haz_vars
assert "cw1" in haz_vars
assert "twop1" in haz_vars
assert "twop2" not in haz_vars
assert "pair1" in haz_vars
assert "pair2" not in haz_vars
assert "av1" in haz_vars
assert "av2" not in haz_vars
assert "aav1" in haz_vars
assert "aav2" not in haz_vars
assert "caa1" in haz_vars
assert "coa1" not in haz_vars

ti = test.load_typeInfo()
single = ti["SingleGCField"]
# A stateful deleter holding a GC pointer means the stored pointer is not the
# only GC pointer in the unique_ptr.
assert "1" in single["std::unique_ptr<CellContainer>"]
assert "1" not in single.get("std::unique_ptr<CellContainer, CellDeleter>", {})
scope = "_Z19partial_assignmentsv::"
assert (scope + "A") in single
assert (scope + "B") in single
assert (scope + "C") not in single  # Two Cell*
assert (scope + "Aw") in single
assert (scope + "Bw") in single
assert (scope + "D") not in single  # 3 x struct A
assert (scope + "Cw") not in single
# TwoPointers and PairOfPointers indirectly contain multiple GC pointers, but
# only a single field contains them. (So overwriting the field should be treated
# as overwriting the whole var.)
assert (scope + "TwoPointers") in single
assert (scope + "PairOfPointers") in single
assert (scope + "Av") in single
assert (scope + "AAv") in single
assert (scope + "CellAndArray") not in single
assert (scope + "CellOrArray") in single

# Moving out of a variable is a use.
haz_vars = byfunc["void move_uses()"]
assert "mv_byvalue" in haz_vars
assert "mv_rref" in haz_vars
assert "mv_inline" in haz_vars
assert "mv_extern" in haz_vars
assert "mv_trivial" in haz_vars

# lambda tests.

haz_vars = byfunc["void closure()"]
assert "lambda_safe1" not in haz_vars
assert "lambda_unsafe2" in haz_vars

# unsafely taking the address of an unrooted value.

info = test.load_json_file("rootingHazards.json")
refs = [r for r in info if r["record"] == "address"]
reffed_vars = {r["variable"]: r for r in refs}
assert "addr_unsafe1" in reffed_vars
assert "unsafe_address1()" in reffed_vars["addr_unsafe1"]["functionName"]
assert "addr_unsafe2" in reffed_vars
assert "unsafe_address2()" in reffed_vars["addr_unsafe2"]["functionName"]
assert len(refs) == 2
