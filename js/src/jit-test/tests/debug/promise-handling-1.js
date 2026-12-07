
ignoreUnhandledRejections();
try {
    let g = newGlobal({newCompartment: true});
    let dbg = new Debugger(g);

    dbg.onNewPromise = function(promise) {
        try {
            let unwrapped = promise.unsafeDereference();
            rejectPromise(unwrapped, new Error("debugger_rejected"));
        } catch(e) {}
    };

    g.eval(`
        var myResolve, myReject;
        var p = new Promise(function(resolve, reject) {
            myResolve = resolve;
            myReject = reject;
        });
        p.then(function(v) { return v; }, function(e) { return e; });
    `);

    dbg.onNewPromise = undefined;
} catch(e) {}

