Object.defineProperty(Object.prototype, "path", {
  get() { return {}; }
});
evaluate('import("./foo").catch(e => print("caught:", e))', { element: {} });
drainJobQueue();
