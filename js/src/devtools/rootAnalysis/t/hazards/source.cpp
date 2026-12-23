/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <memory>
#include <utility>

#define ANNOTATE(property) __attribute__((annotate(property)))

// MarkVariableAsGCSafe is a magic function name used as an
// explicit annotation.

namespace JS {
namespace detail {
template <typename T>
static void MarkVariableAsGCSafe(T&) {
  asm("");
}
}  // namespace detail
}  // namespace JS

#define JS_HAZ_VARIABLE_IS_GC_SAFE(var) JS::detail::MarkVariableAsGCSafe(var)

struct Cell {
  int f;
} ANNOTATE("GC Thing");

template <typename T, typename U>
struct UntypedContainer {
  char data[sizeof(T) + sizeof(U)];
} ANNOTATE("moz_inherit_type_annotations_from_template_args");

struct RootedCell {
  RootedCell(Cell*) {}
} ANNOTATE("Rooted Pointer");

class AutoSuppressGC_Base {
 public:
  AutoSuppressGC_Base() {}
  ~AutoSuppressGC_Base() {}
} ANNOTATE("Suppress GC");

class AutoSuppressGC_Child : public AutoSuppressGC_Base {
 public:
  AutoSuppressGC_Child() : AutoSuppressGC_Base() {}
};

class AutoSuppressGC {
  AutoSuppressGC_Child helpImBeingSuppressed;

 public:
  AutoSuppressGC() {}
};

class AutoCheckCannotGC {
 public:
  AutoCheckCannotGC() {}
  ~AutoCheckCannotGC() { asm(""); }
} ANNOTATE("Invalidated by GC");

extern void GC() ANNOTATE("GC Call");
extern void invisible();

void GC() {
  // If the implementation is too trivial, the function body won't be emitted at
  // all.
  asm("");
  invisible();
}

extern Cell* makecell();

extern void usecell(Cell*);

extern bool flipcoin();

void suppressedFunction() {
  GC();  // Calls GC, but is always called within AutoSuppressGC
}

void halfSuppressedFunction() {
  GC();  // Calls GC, but is sometimes called within AutoSuppressGC
}

void unsuppressedFunction() {
  GC();  // Calls GC, never within AutoSuppressGC
}

class IDL_Interface {
 public:
  ANNOTATE("Can run script") virtual void canScriptThis() {}
  virtual void cannotScriptThis() {}
  ANNOTATE("Can run script") virtual void overridden_canScriptThis() = 0;
  virtual void overridden_cannotScriptThis() = 0;
};

class IDL_Subclass : public IDL_Interface {
  ANNOTATE("Can run script") void overridden_canScriptThis() override {}
  void overridden_cannotScriptThis() override {}
};

volatile static int x = 3;
volatile static int* xp = &x;
struct GCInDestructor {
  ~GCInDestructor() {
    invisible();
    asm("");
    *xp = 4;
    GC();
  }
};

template <typename T>
void usecontainer(T* value) {
  if (value) asm("");
}

Cell* cell() {
  static Cell c;
  return &c;
}

Cell* f() {
  GCInDestructor kaboom;

  Cell* cell1 = cell();
  Cell* cell2 = cell();
  Cell* cell3 = cell();
  Cell* cell4 = cell();
  {
    AutoSuppressGC nogc;
    suppressedFunction();
    halfSuppressedFunction();
  }
  usecell(cell1);
  halfSuppressedFunction();
  usecell(cell2);
  unsuppressedFunction();
  {
    // Old bug: it would look from the first AutoSuppressGC constructor it
    // found to the last destructor. This statement *should* have no effect.
    AutoSuppressGC nogc;
  }
  usecell(cell3);
  Cell* cell5 = cell();
  usecell(cell5);

  {
    // Templatized container that inherits attributes from Cell*, should
    // report a hazard.
    UntypedContainer<int, Cell*> container1;
    usecontainer(&container1);
    GC();
    usecontainer(&container1);
  }

  {
    // As above, but with a non-GC type.
    UntypedContainer<int, double> container2;
    usecontainer(&container2);
    GC();
    usecontainer(&container2);
  }

  // Hazard in return value due to ~GCInDestructor
  Cell* cell6 = cell();
  return cell6;
}

Cell* copy_and_gc(Cell* src) {
  GC();
  return reinterpret_cast<Cell*>(88);
}

void use(Cell* cell) {
  static int x = 0;
  if (cell) x++;
}

struct CellContainer {
  Cell* cell;
  CellContainer() { asm(""); }
};

struct CellDeleter {
  Cell* owner;
  void operator()(CellContainer* p) { delete p; }
};

void loopy() {
  Cell cell;

  // No hazard: haz1 is not live during call to copy_and_gc.
  Cell* haz1;
  for (int i = 0; i < 10; i++) {
    haz1 = copy_and_gc(haz1);
  }

  // No hazard: haz2 is live up to just before the GC, and starting at the
  // next statement after it, but not across the GC.
  Cell* haz2 = &cell;
  for (int j = 0; j < 10; j++) {
    use(haz2);
    GC();
    haz2 = &cell;
  }

  // Hazard: haz3 is live from the final statement in one iteration, across
  // the GC in the next, to the use in the 2nd statement.
  Cell* haz3;
  for (int k = 0; k < 10; k++) {
    GC();
    use(haz3);
    haz3 = &cell;
  }

  // Hazard: haz4 is live across a GC hidden in a loop.
  Cell* haz4 = &cell;
  for (int i2 = 0; i2 < 10; i2++) {
    GC();
  }
  use(haz4);

  // Hazard: haz5 is live from within a loop across a GC.
  Cell* haz5;
  for (int i3 = 0; i3 < 10; i3++) {
    haz5 = &cell;
  }
  GC();
  use(haz5);

  // No hazard: similar to the haz3 case, but verifying that we do not get
  // into an infinite loop.
  Cell* haz6;
  for (int i4 = 0; i4 < 10; i4++) {
    GC();
    haz6 = &cell;
  }

  // No hazard: haz7 is constructed within the body, so it can't make a
  // hazard across iterations. Note that this requires CellContainer to have
  // a constructor, because otherwise the analysis doesn't see where
  // variables are declared. (With the constructor, it knows that
  // construction of haz7 obliterates any previous value it might have had.
  // Not that that's possible given its scope, but the analysis doesn't get
  // that information.)
  for (int i5 = 0; i5 < 10; i5++) {
    GC();
    CellContainer haz7;
    use(haz7.cell);
    haz7.cell = &cell;
  }

  // Hazard: make sure we *can* see hazards across iterations involving
  // CellContainer;
  CellContainer haz8;
  for (int i6 = 0; i6 < 10; i6++) {
    GC();
    use(haz8.cell);
    haz8.cell = &cell;
  }
}

namespace mozilla {
template <typename T>
class UniquePtr {
  T* val;

 public:
  UniquePtr() : val(nullptr) { asm(""); }
  UniquePtr(T* p) : val(p) {}
  UniquePtr(UniquePtr<T>&& u) : val(u.val) { u.val = nullptr; }
  ~UniquePtr() { use(val); }
  T* get() { return val; }
  void reset() { val = nullptr; }
} ANNOTATE("moz_inherit_type_annotations_from_template_args");
}  // namespace mozilla

extern void consume(mozilla::UniquePtr<Cell> uptr);
extern void consume_std(std::unique_ptr<CellContainer> uptr);

void safevals() {
  Cell cell;

  // Simple hazard.
  Cell* unsafe1 = &cell;
  GC();
  use(unsafe1);

  // Safe because it's known to be nullptr.
  Cell* safe2 = &cell;
  safe2 = nullptr;
  GC();
  use(safe2);

  // Unsafe because it may not be nullptr.
  Cell* unsafe3 = &cell;
  if (reinterpret_cast<long>(&cell) & 0x100) {
    unsafe3 = nullptr;
  }
  GC();
  use(unsafe3);

  // Unsafe because it's not nullptr anymore.
  Cell* unsafe3b = &cell;
  unsafe3b = nullptr;
  unsafe3b = &cell;
  GC();
  use(unsafe3b);

  // Hazard involving UniquePtr.
  {
    mozilla::UniquePtr<Cell> unsafe4(&cell);
    GC();
    // Destructor uses unsafe4.
  }

  // reset() to safe value before the GC.
  {
    mozilla::UniquePtr<Cell> safe5(&cell);
    safe5.reset();
    GC();
  }

  // reset() to safe value after the GC.
  {
    mozilla::UniquePtr<Cell> safe6(&cell);
    GC();
    safe6.reset();
  }

  // reset() to safe value after the GC -- but we've already used it, so it's
  // too late.
  {
    mozilla::UniquePtr<Cell> unsafe7(&cell);
    GC();
    use(unsafe7.get());
    unsafe7.reset();
  }

  // initialized to safe value.
  {
    mozilla::UniquePtr<Cell> safe8;
    GC();
  }

  // passed to a function that takes ownership before GC.
  {
    mozilla::UniquePtr<Cell> safe9(&cell);
    consume(std::move(safe9));
    GC();
  }

  // passed to a function that takes ownership after GC.
  {
    mozilla::UniquePtr<Cell> unsafe10(&cell);
    GC();
    consume(std::move(unsafe10));
  }

  // annotated to be safe before the GC. (This doesn't make
  // a lot of sense here; the annotation is for when some
  // type is known to only contain safe values, eg it is
  // initialized as empty, or it is a union and we know
  // that the GC pointer variants are not in use.)
  {
    mozilla::UniquePtr<Cell> safe11(&cell);
    JS_HAZ_VARIABLE_IS_GC_SAFE(safe11);
    GC();
  }

  // annotate as safe value after the GC -- since nothing else
  // has touched the variable, that means it was already safe
  // during the GC.
  {
    mozilla::UniquePtr<Cell> safe12(&cell);
    GC();
    JS_HAZ_VARIABLE_IS_GC_SAFE(safe12);
  }

  // annotate as safe after the GC -- but we've already used it, so it's
  // too late.
  {
    mozilla::UniquePtr<Cell> unsafe13(&cell);
    GC();
    use(unsafe13.get());
    JS_HAZ_VARIABLE_IS_GC_SAFE(unsafe13);
  }

  // Hazard involving std::unique_ptr.
  {
    std::unique_ptr<CellContainer> unsafe_std1(new CellContainer());
    unsafe_std1->cell = &cell;
    GC();
    use(unsafe_std1->cell);
  }

  // reset() to safe value before the GC.
  {
    std::unique_ptr<CellContainer> safe_std2(new CellContainer());
    safe_std2->cell = &cell;
    safe_std2.reset();
    GC();
  }

  // initialized to safe value.
  {
    std::unique_ptr<CellContainer> safe_std3;
    GC();
  }

  // passed to a function that takes ownership before GC.
  {
    std::unique_ptr<CellContainer> safe_std4(new CellContainer());
    safe_std4->cell = &cell;
    consume_std(std::move(safe_std4));
    GC();
  }

  // passed to a function that takes ownership after GC.
  {
    std::unique_ptr<CellContainer> unsafe_std5(new CellContainer());
    unsafe_std5->cell = &cell;
    GC();
    consume_std(std::move(unsafe_std5));
  }

  // annotated to be safe before the GC.
  {
    std::unique_ptr<CellContainer> safe_std6(new CellContainer());
    safe_std6->cell = &cell;
    JS_HAZ_VARIABLE_IS_GC_SAFE(safe_std6);
    GC();
  }

  // deleter holds a GC pointer, constructed with an out-of-line call.
  {
    std::unique_ptr<CellContainer, CellDeleter> unsafe_std7(nullptr,
                                                            CellDeleter{&cell});
    GC();
  }

  // deleter holds a GC pointer, with the default constructor inlined into a
  // store to the stored pointer.
  {
    std::unique_ptr<CellContainer, CellDeleter> unsafe_std8;
    unsafe_std8.get_deleter().owner = &cell;
    GC();
  }

  // reset() replaces the stored pointer but not the deleter, which still holds
  // a GC pointer across the GC and is used by the destructor. Known gap:
  // currently not reported, because reset() is treated as clearing the whole
  // value.
  {
    std::unique_ptr<CellContainer, CellDeleter> unsafe_std9(nullptr,
                                                            CellDeleter{&cell});
    GC();
    unsafe_std9.reset(new CellContainer());
  }

  // Check JS_HAZ_CAN_RUN_SCRIPT annotation handling.
  IDL_Subclass sub;
  IDL_Subclass* subp = &sub;
  IDL_Interface* base = &sub;
  {
    Cell* unsafe14 = &cell;
    base->canScriptThis();
    use(unsafe14);
  }
  {
    Cell* unsafe15 = &cell;
    subp->canScriptThis();
    use(unsafe15);
  }
  {
    // Almost the same as the last one, except call using the actual object, not
    // a pointer. The type is known, so there is no danger of the actual type
    // being a subclass that has overridden the method with an implementation
    // that calls script.
    Cell* safe16 = &cell;
    sub.canScriptThis();
    use(safe16);
  }
  {
    Cell* safe17 = &cell;
    base->cannotScriptThis();
    use(safe17);
  }
  {
    Cell* safe18 = &cell;
    subp->cannotScriptThis();
    use(safe18);
  }
  {
    // A use after a GC, but not before. (This does not initialize safe19 by
    // setting it to a value, because assignment would start its live range, and
    // this test is to see if a variable with no known live range start requires
    // a use before the GC or not. It should.)
    Cell* safe19;
    GC();
    extern void initCellPtr(Cell**);
    initCellPtr(&safe19);
  }
}

// Make sure `this` is live at the beginning of a function.
class Subcell : public Cell {
  int method() {
    GC();
    return f;  // this->f
  }
};

// RefPtr<T> GCs in the destructor.
template <typename T>
struct RefPtr {
  bool empty = false;
  T* val;
  RefPtr() : empty(true), val(nullptr) {}
  RefPtr(T* inval) : empty(false), val(inval) {}
  ~RefPtr() { reset(); }
  T* get() { return val; }
  bool forget() {
    empty = true;
    return true;
  }
  void reset() {
    if (!empty) GC();
    empty = true;
  }
  bool use() { return true; }
  void assign_with_AddRef(T* aRawPtr) {
    empty = false;
    val = aRawPtr;
    asm("");
  }
};

extern bool flipcoin();

Cell* refptr_test1() {
  static Cell cell;
  RefPtr<float> v1;
  Cell* ref_unsafe1 = &cell;
  return ref_unsafe1;
}

Cell* refptr_test2() {
  static Cell cell;
  RefPtr<float> v2;
  Cell* ref_safe2 = &cell;
  // Will no longer GC in dtor. See DominatorVisitor in getCallEdgeProperties().
  v2.forget();
  return ref_safe2;
}

Cell* refptr_test3() {
  static Cell cell;
  RefPtr<float> v3;
  Cell* ref_unsafe3 = &cell;
  if (x) {
    v3.forget();
  }
  return ref_unsafe3;
}

Cell* refptr_test4() {
  static Cell cell;
  RefPtr<int> r;
  return &cell;  // hazard in return value
}

Cell* refptr_test5() {
  static Cell cell;
  RefPtr<int> r;
  return nullptr;  // returning immobile value, so no hazard
}

float somefloat = 1.2;

Cell* refptr_test6() {
  static Cell cell;
  RefPtr<float> v6;
  Cell* ref_unsafe6 = &cell;
  // v6 can be used without an intervening forget() before the end of the
  // function, even though forget() will be called at least once.
  v6.forget();
  if (x) {
    v6.forget();
    v6.assign_with_AddRef(&somefloat);
  }
  return ref_unsafe6;
}

Cell* refptr_test7() {
  static Cell cell;
  RefPtr<float> v7;
  Cell* ref_unsafe7 = &cell;
  // Similar to above, but with a loop.
  while (flipcoin()) {
    v7.forget();
    v7.assign_with_AddRef(&somefloat);
  }
  return ref_unsafe7;
}

Cell* refptr_test8() {
  static Cell cell;
  RefPtr<float> v8;
  Cell* ref_unsafe8 = &cell;
  // If the loop is traversed, forget() will be called. But that doesn't
  // matter, because even on the last iteration v8.use() will have been called
  // (and potentially dropped the refcount or whatever.)
  while (v8.use()) {
    v8.forget();
  }
  return ref_unsafe8;
}

Cell* refptr_test9() {
  static Cell cell;
  RefPtr<float> v9;
  Cell* ref_safe9 = &cell;
  // Even when not going through the loop, forget() will be called and so the
  // dtor will not Release.
  while (v9.forget()) {
    v9.assign_with_AddRef(&somefloat);
  }
  return ref_safe9;
}

Cell* refptr_test10() {
  static Cell cell;
  RefPtr<float> v10;
  Cell* ref_unsafe10 = &cell;
  // The destructor has a backwards path that skips the loop body.
  v10.assign_with_AddRef(&somefloat);
  while (flipcoin()) {
    v10.forget();
  }
  return ref_unsafe10;
}

// Swapping values that hold a refcounted pointer cannot drop a refcount to
// zero, even though their move assignment appears to be able to release (and
// GC).
struct RefAndCell {
  RefPtr<Cell*> ref;
  float num;
  RefAndCell(RefAndCell&& other) : ref(other.ref), num(other.num) {
    other.ref.reset();
  }
  RefAndCell& operator=(RefAndCell&& other) {
    ref = other.ref;
    other.ref.reset();
    return *this;
  }
};

struct CellOnly {
  Cell* cell;
  CellOnly(CellOnly&& other) : cell(other.cell) {}
  CellOnly& operator=(CellOnly&& other) {
    GC();
    cell = other.cell;
    return *this;
  }
};

void swap_refcounted(RefAndCell& a, RefAndCell& b) { std::swap(a, b); }
void swap_unrefcounted(CellOnly& a, CellOnly& b) {
  Cell* unsafe_unref = makecell();
  GC();
  std::swap(a, b);
  use(unsafe_unref);
}

// Outside of a swap, the release in RefAndCell's move assignment can GC.
void move_assign_refcounted(RefAndCell& a, RefAndCell& b) {
  Cell* unsafe_refmove = *a.ref.get();
  a = std::move(b);
  usecell(unsafe_refmove);
}

std::pair<bool, AutoCheckCannotGC> pair_returning_function() {
  return std::make_pair(true, AutoCheckCannotGC());
}

void aggr_init_unsafe() {
  // nogc will be live after the call, so across the GC.
  auto [ok, nogc] = pair_returning_function();
  GC();
}

void aggr_init_safe() {
  // The analysis should be able to tell that nogc is only live after the call,
  // not before. (This is to check for a problem where the return value was
  // getting stored into a different temporary than the local nogc variable,
  // and so its initialization was never seen and so it was assumed to be live
  // throughout the function.)
  GC();
  auto [ok, nogc] = pair_returning_function();
}

void stack_array() {
  Cell* array[] = {makecell(), makecell()};
  Cell* array2[] = {makecell(), makecell()};
  GC();
  usecell(array[1]);
  // Never use array2.
}

void partial_assignments() {
  struct A {
    Cell* cell;
    int i;
  } a1, a2;
  struct B {
    A a;
    void* vp;
  } b1, b2;
  struct C {
    Cell* cell;
    Cell* cell2;
  } c1, c2;
  struct Aw {
    A a;
  } aw1, aw2, aw3;
  struct Bw {
    B b;
  } bw1, bw2, bw3;
  struct D {
    A as[3];
  } d;
  struct Cw {
    B b1;
    B b2;
  } cw1;
  struct TwoPointers {
    Cw bar;
  } twop1, twop2;
  struct PairOfPointers {
    struct TwoPointers two;
    int nonPointer;
  } pair1, pair2;
  struct As {
    A array[2];
  };
  struct Ases {
    As as;
  } ases1, ases2;
  union Av {
    A a;
    void* vp;
  } av1, av2;
  union AAv {
    A a1;
    A a2;
    void* vp;
  } aav1, aav2;
  struct CellAndArray {
    Cell* cell;
    Cell* cells[2];
  } caa1;
  union CellOrArray {
    Cell* cell;
    Cell* cells[2];
  } coa1;

  a1.cell = makecell();
  a2.cell = makecell();
  b1.a.cell = makecell();
  b2.a.cell = makecell();
  c1.cell = makecell();
  c1.cell2 = makecell();
  c2.cell = makecell();
  c2.cell2 = makecell();
  aw1.a.cell = makecell();
  aw2.a.cell = makecell();
  aw3.a.cell = makecell();
  bw1.b.a.cell = makecell();
  bw2.b.a.cell = makecell();
  bw3.b.a.cell = makecell();
  d.as[0].cell = makecell();
  d.as[1].cell = makecell();
  d.as[2].cell = makecell();
  cw1.b1.a.cell = makecell();
  cw1.b2.a.cell = makecell();
  twop1.bar.b1.a.cell = makecell();
  twop1.bar.b2.a.cell = makecell();
  twop2.bar.b1.a.cell = makecell();
  twop2.bar.b2.a.cell = makecell();
  pair1.two.bar.b1.a.cell = makecell();
  pair1.two.bar.b2.a.cell = makecell();
  pair2.two.bar.b1.a.cell = makecell();
  pair2.two.bar.b2.a.cell = makecell();
  ases1.as.array[0].cell = makecell();
  ases1.as.array[1].cell = makecell();
  ases2.as.array[0].cell = makecell();
  ases2.as.array[1].cell = makecell();
  av1.a.cell = makecell();
  av2.a.cell = makecell();
  aav1.a1.cell = makecell();
  aav2.a2.cell = makecell();
  caa1.cell = makecell();
  caa1.cells[0] = makecell();
  caa1.cells[1] = makecell();
  coa1.cells[0] = makecell();
  coa1.cells[1] = makecell();

  GC();

  a1.cell = makecell();    // no hazard for a1 - cell field reassigned
  a2.i = 7;                // hazard for a2 - cell field still live
  b1.a.cell = makecell();  // no hazard for b1 - nested cell field reassigned
  b2.a.i = 7;              // hazard for b2 - nested cell field still live
  c1.cell = makecell();    // hazard for c1 - cell2 field still live
  c2.cell2 = makecell();   // hazard for c2 - cell field still live
  aw1.a.cell =
      makecell();  // no hazard for aw1 - fully reassigns the tracked part
  aw2.a.i = 7;     // hazard for aw2 - a.cell field still live
  aw3.a =
      A{makecell(), 7};  // no hazard for aw3 - whole nested struct reassigned
  bw1.b.a.cell =
      makecell();      // no hazard for bw1 - fully reassigns the tracked part
  bw2.b.vp = nullptr;  // hazard for bw2 - b.a.cell field still live
  bw3.b = B{A{makecell(), 7},
            nullptr};  // no hazard for bw3 - whole nested struct reassigned
  d.as[1].cell = makecell();  // hazard for d - other elements are still live
  cw1.b1 = B{A{makecell(), 7}, nullptr};  // hazard for cw1, cw1.b2 still live
  twop1.bar.b1.a.cell = makecell();
  twop2.bar = cw1;
  pair1.two.bar.b1.a.cell = makecell();
  pair2.two.bar = cw1;
  ases1.as.array[0].cell = makecell();
  ases2.as = ases1.as;
  av1.vp = nullptr;
  av2.a.cell = makecell();
  aav1.a1.i = 7;
  aav2.a2.cell = makecell();
  caa1.cell = makecell();  // hazard for caa1 - cells still live
  coa1.cell = makecell();  // no hazard for coa1 - cells no longer active

  usecell(a1.cell);
  usecell(a2.cell);
  usecell(b1.a.cell);
  usecell(b2.a.cell);
  usecell(c1.cell);
  usecell(c1.cell2);
  usecell(c2.cell);
  usecell(c2.cell2);
  usecell(aw1.a.cell);
  usecell(aw2.a.cell);
  usecell(aw3.a.cell);
  usecell(bw1.b.a.cell);
  usecell(bw2.b.a.cell);
  usecell(bw3.b.a.cell);
  usecell(d.as[0].cell);
  usecell(cw1.b1.a.cell);
  usecell(cw1.b2.a.cell);
  usecell(twop1.bar.b1.a.cell);
  usecell(twop2.bar.b1.a.cell);
  usecell(pair1.two.bar.b1.a.cell);
  usecell(pair2.two.bar.b1.a.cell);
  usecell(ases1.as.array[0].cell);
  usecell(ases2.as.array[0].cell);
  usecell(av1.a.cell);
  usecell(av2.a.cell);
  usecell(aav1.a1.cell);
  usecell(aav2.a2.cell);
  usecell(caa1.cells[1]);
  usecell(coa1.cell);
}

// Moving a value out of a variable reads it, so a GC between the variable's
// initialization and the move is a hazard, whether or not the move also ends
// the variable's live range.
struct InlineMoveHolder {
  Cell* cell;
  explicit InlineMoveHolder(Cell* c) : cell(c) {}
  InlineMoveHolder(InlineMoveHolder&& o) : cell(o.cell) { o.cell = nullptr; }
};
struct ExternMoveHolder {
  Cell* cell;
  explicit ExternMoveHolder(Cell* c) : cell(c) {}
  ExternMoveHolder(ExternMoveHolder&& o);
};
struct TrivialHolder {
  Cell* cell;
};
extern void consume_cell(Cell*);
extern void consume_cell_rref(Cell*&&);
extern void consume_inline(InlineMoveHolder);
extern void consume_extern(ExternMoveHolder);
extern void consume_trivial(TrivialHolder);

void move_uses() {
  Cell* mv_byvalue = makecell();
  Cell* mv_rref = makecell();
  InlineMoveHolder mv_inline(makecell());
  ExternMoveHolder mv_extern(makecell());
  TrivialHolder mv_trivial{makecell()};
  GC();
  consume_cell(std::move(mv_byvalue));     // reads through the moved reference
  consume_cell_rref(std::move(mv_rref));   // passes the moved reference itself
  consume_inline(std::move(mv_inline));    // move constructs the parameter
  consume_extern(std::move(mv_extern));    // move constructs the parameter
  consume_trivial(std::move(mv_trivial));  // copies through the reference
}

void closure() {
  for (int i = 0; i < 10; i++) {
    GC();
    Cell* cell = makecell();
    bool invert = true;
    auto lambda_safe1 = [cell, invert]() {
      return invert ^ (cell != makecell());
    };
    if (lambda_safe1()) break;
  }

  // This is cheating in order to force a failure: the analysis currently
  // doesn't handle lambda captures that close over more than one GC pointer,
  // and see a hazard from one iteration of the loop (where the closure's GC
  // pointer field is assigned) to the next (where it GCs at the beginning.)
  //
  // A more principled approach would know where the lambda was declared, and
  // treat that as also declaring the closure, so it could know its live range
  // starts there and cannot be propagated across loop iterations. But we don't
  // see declarations at all from the compiler, so this would require
  // significant changes in the compiler plugin.
  for (int i = 0; i < 10; i++) {
    GC();
    Cell* cell = makecell();
    Cell* cell2 = makecell();
    auto lambda_unsafe2 = [cell, cell2]() { return cell == cell2; };
    if (lambda_unsafe2()) break;
  }
}
void do_bad_stuff(Cell**) { GC(); }

void unsafe_address1() {
  static Cell cell;
  Cell* addr_unsafe1 = &cell;
  do_bad_stuff(&addr_unsafe1);
  use(addr_unsafe1);
}

void unsafe_address2() {
  static Cell cell;
  Cell* addr_unsafe2 = &cell;
  Cell** addr_unsafe3 = &addr_unsafe2;
  do_bad_stuff(addr_unsafe3);
}

ANNOTATE("Expect Hazards") void expected() {
  Cell* cell = makecell();
  GC();
  usecell(cell);
}

ANNOTATE("Expect Hazards") void missing() { GC(); }

ANNOTATE("Expect Hazards") void missing2() { GC(); }
