import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

function navigation(window, document) {
  if (!fs.existsSync("lib/navigation.ts")) return {};
  const code = ts.transpileModule(
    fs.readFileSync("lib/navigation.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const module = { exports: {} };
  new Function("module", "exports", "window", "document", code)(
    module,
    module.exports,
    window,
    document,
  );
  return module.exports;
}
function viewport() {
  let max = 100,
    loading = false,
    onResize,
    onIntent,
    timer;
  const moves = [];
  return {
    moves,
    grow(value) {
      max = value;
      onResize?.();
    },
    loading(value) {
      loading = value;
      onResize?.();
    },
    intent() {
      onIntent?.();
    },
    expire() {
      timer?.();
    },
    env: {
      isSettled: () => !loading,
      maxScroll: () => max,
      scrollTo: (y) => moves.push(y),
      observe: (callback) => {
        onResize = callback;
        return () => {
          onResize = undefined;
        };
      },
      onIntent: (callback) => {
        onIntent = callback;
        return () => {
          onIntent = undefined;
        };
      },
      delay: (callback) => {
        timer = callback;
        return () => {
          timer = undefined;
        };
      },
    },
  };
}
test("saved scroll waits for async list content instead of being clamped by its loading state", () => {
  const { restoreWhenReady } = navigation();
  assert.equal(typeof restoreWhenReady, "function");
  const v = viewport();
  restoreWhenReady(720, v.env);
  assert.deepEqual(v.moves, []);
  v.grow(1400);
  assert.deepEqual(v.moves, [720]);
  v.grow(1600);
  assert.deepEqual(v.moves, [720]);
});

test("slow data beyond the deadline still restores the saved list position after loading settles", () => {
  const { restoreWhenReady } = navigation();
  const v = viewport();
  v.loading(true);
  restoreWhenReady(720, v.env);
  v.expire();
  assert.deepEqual(v.moves, []);
  v.grow(1400);
  assert.deepEqual(v.moves, []);
  v.loading(false);
  assert.deepEqual(v.moves, [720]);
});
test("a deliberate gesture cancels pending restoration and avoids a late jump", () => {
  const { restoreWhenReady } = navigation();
  assert.equal(typeof restoreWhenReady, "function");
  const v = viewport();
  restoreWhenReady(720, v.env);
  v.intent();
  v.grow(1400);
  v.expire();
  assert.deepEqual(v.moves, []);
});
test("navigation ledger preserves distinct page offsets and ignores active navigation", () => {
  const { NavigationMemory } = navigation();
  assert.equal(typeof NavigationMemory, "function");
  const memory = new NavigationMemory();
  assert.equal(memory.navigate("/portfolio", "/portfolio", 720), null);
  assert.equal(memory.navigate("/portfolio", "/watchlist", 720), 0);
  assert.equal(memory.navigate("/watchlist", "/portfolio", 360), 720);
  assert.equal(memory.navigate("/portfolio", "/watchlist", 820), 360);
});
test("an error or shortened list clamps once at the deadline and can be disposed on route change", () => {
  const { restoreWhenReady } = navigation();
  assert.equal(typeof restoreWhenReady, "function");
  const v = viewport();
  restoreWhenReady(720, v.env);
  v.expire();
  assert.deepEqual(v.moves, [100]);
  const next = viewport();
  const dispose = restoreWhenReady(720, next.env);
  dispose();
  next.grow(1400);
  next.expire();
  assert.deepEqual(next.moves, []);
});

test("mobile scroll memory follows the document instead of a non-scrolling content panel", () => {
  const moves = [],
    listeners = [];
  const window = {
    scrollY: 280,
    innerHeight: 812,
    matchMedia: () => ({ matches: true }),
    addEventListener: (name) => listeners.push(name),
    removeEventListener: () => {},
    scrollTo: (value) => moves.push(value),
  };
  const document = {
    getElementById: () => ({
      scrollTop: 0,
      scrollHeight: 400,
      clientHeight: 400,
    }),
    documentElement: { scrollHeight: 1800 },
    querySelector: () => null,
  };
  const env = navigation(window, document).browserScrollEnvironment();
  assert.equal(env.readTop(), 280);
  assert.equal(env.maxScroll(), 988);
  env.scrollTo(310);
  assert.equal(moves[0].top, 310);
  env.onScroll(() => {});
  assert.deepEqual(listeners, ["scroll"]);
});

test('bounded workspace scroll restoration targets the inner pane rather than the document',()=>{
 const calls=[],listeners=new Map();
 const pane={dataset:{workspaceScroll:'true'},scrollTop:145,scrollHeight:1400,clientHeight:600,children:[],scrollTo:x=>calls.push(x),addEventListener:(e,fn)=>listeners.set(e,fn),removeEventListener:e=>listeners.delete(e)};
 const window={scrollY:999,innerHeight:800,scrollTo:()=>assert.fail('must not scroll document')};
 const document={getElementById:()=>pane,documentElement:{scrollHeight:5000},querySelector:()=>null};
 const {browserScrollEnvironment}=navigation(window,document);const env=browserScrollEnvironment();
 assert.equal(env.readTop(),145);assert.equal(env.maxScroll(),800);env.scrollTo(300);assert.equal(calls[0].top,300);
 const stop=env.onScroll(()=>{});assert.ok(listeners.has('scroll'));stop();assert.equal(listeners.has('scroll'),false);
});

function browserViewport() {
  const listeners = new Map();
  const frames = new Map();
  const observers = [];
  const moves = [];
  let height = 700;
  let reads = 0;
  let nextFrame = 0;
  let timer;
  class Observer {
    constructor(callback) {
      this.signal = callback;
      this.disconnected = false;
      observers.push(this);
    }
    observe() {}
    disconnect() {
      this.disconnected = true;
    }
  }
  const window = {
    innerHeight: 600,
    ResizeObserver: Observer,
    MutationObserver: Observer,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name, fn) => {
      if (listeners.get(name) === fn) listeners.delete(name);
    },
    requestAnimationFrame: (fn) => {
      const id = nextFrame++;
      frames.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
    scrollTo: ({ top }) => moves.push(top),
    setTimeout: (fn) => {
      timer = fn;
      return 1;
    },
    clearTimeout: () => {
      timer = undefined;
    },
  };
  const document = {
    body: {},
    getElementById: () => null,
    querySelector: () => null,
    documentElement: {
      get scrollHeight() {
        reads++;
        return height;
      },
    },
  };
  const { browserScrollEnvironment, restoreWhenReady } = navigation(window, document);
  return {
    moves,
    frames,
    listeners,
    observers,
    reads: () => reads,
    restore: (top) => restoreWhenReady(top, browserScrollEnvironment()),
    grow: () => {
      height = 1800;
      for (const observer of observers) observer.signal();
      listeners.get("resize")?.();
    },
    flush: () => {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((fn) => fn());
    },
    assertDisposed: () => {
      assert.equal(frames.size, 0);
      assert.equal(listeners.size, 0);
      assert.equal(timer, undefined);
      assert.ok(observers.every((observer) => observer.disconnected));
    },
  };
}

test("browser restores available positions immediately and batches late layout reads per frame", () => {
  const v = browserViewport();
  v.restore(90);
  assert.deepEqual(v.moves, [90]);
  assert.equal(v.observers.length, 0);
  v.restore(720);
  assert.equal(v.reads(), 2);
  assert.equal(v.observers.length, 2);
  v.grow();
  v.grow();
  assert.equal(v.frames.size, 1);
  assert.equal(v.reads(), 2);
  v.flush();
  assert.equal(v.reads(), 3);
  assert.deepEqual(v.moves, [90, 720]);
  v.assertDisposed();
});

test("gestures and route disposal cancel a queued browser restore and ignore late observers", () => {
  for (const reason of ["wheel", "touchstart", "pointerdown", "dispose"]) {
    const v = browserViewport();
    const dispose = v.restore(720);
    v.grow();
    assert.equal(v.frames.size, 1);
    if (reason === "dispose") dispose();
    else v.listeners.get(reason)();
    v.assertDisposed();
    v.grow();
    v.assertDisposed();
    v.flush();
    assert.equal(v.reads(), 1);
    assert.deepEqual(v.moves, []);
  }
});
