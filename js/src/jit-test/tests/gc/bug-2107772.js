gczeal(0);

let V = newGlobal({newCompartment: true});
let B = newGlobal({newCompartment: true});

V.eval(`
  var tmp = Symbol("gray-sym-poc");
  grayRoot().push(tmp);
  tmp = null;
`);

blackRoot().push(B);

schedulezone(V);
schedulezone("atoms");
gczeal("CheckGrayMarking");
gc("zone");

schedulezone(V);
schedulezone(B);

gczeal("YieldBeforeRootMarking");
startgc(1);
let sym = V.eval("grayRoot().pop()");
unsetgczeal("YieldBeforeRootMarking");

let n = 0;
while (gcstate() !== "NotActive" && gcstate(B) !== "MarkBlackOnly" &&
       n++ < 1000000) {
  gcslice(1);
}

B.held = sym;
finishgc();
