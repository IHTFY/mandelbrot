import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Anything the fake context creates, stamped with the context it was made in.
class GlObject {
  /** @type {number} */
  generation;
  /** @param {number} generation */
  constructor(generation) {
    this.generation = generation;
  }
}

/** @typedef {(...args: unknown[]) => unknown} GlMethod */

// A WebGL2 stand-in that only tracks which context an object was made in: after
// a loss, every older object is dead, and using one in the new context throws.
function fakeGl() {
  const state = { lost: false, generation: 0, draws: 0, floatTargets: false };
  /** @type {Record<string, GlMethod>} */
  const special = {
    getExtension: (name) => {
      if (state.lost) return null;
      if (name === 'EXT_color_buffer_float') state.floatTargets = true;
      return {};
    },
    isContextLost: () => state.lost,
    getShaderParameter: () => !state.lost,
    getProgramParameter: (_, name) => (name === 'ACTIVE_UNIFORMS' ? 0 : Number(!state.lost)),
    getSyncParameter: () => (state.lost ? null : 'SIGNALED'),
    drawArrays: () => {
      if (!state.lost) state.draws++;
    },
  };
  const make = () => (state.lost ? null : new GlObject(state.generation));
  /** @type {(name: string, args: unknown[]) => void} */
  const checkLive = (name, args) => {
    if (state.lost) return;
    for (const arg of args.filter((a) => a instanceof GlObject)) {
      assert.equal(arg.generation, state.generation, `${name} got an object from a lost context`);
    }
  };
  /** @type {(name: string) => GlMethod} */
  const method = (name) => {
    const run = special[name] ?? (/^(?:create|fenceSync)/.test(name) ? make : () => undefined);
    return (...args) => {
      checkLive(name, args);
      return run(...args);
    };
  };
  const gl = new Proxy({}, {
    // Constants, which are all capitals, stand for themselves.
    get: (_, name) => (typeof name === 'string' && !/^[A-Z]/.test(name) ? method(name) : name),
  });
  return { gl, state };
}

/** @typedef {{ type: string, defaultPrevented: boolean, preventDefault: () => void }} FakeEvent */

/** @type {Record<string, string>} */
const CONTROL_VALUES = { palette: 'fire', inside: '#000000' };

class FakeElement {
  textContent = '';
  width = 300;
  height = 150;
  clientWidth = 390;
  clientHeight = 844;
  /** @type {Set<string>} */
  classes = new Set();
  classList = {
    add: (/** @type {string} */ c) => this.classes.add(c),
    remove: (/** @type {string} */ c) => this.classes.delete(c),
    contains: (/** @type {string} */ c) => this.classes.has(c),
  };
  /** @type {Map<string, (event: FakeEvent) => void>} */
  listeners = new Map();

  /**
   * @param {string} id
   * @param {Page} page
   */
  constructor(id, page) {
    this.value = CONTROL_VALUES[id] ?? '1';
    this.getContext = () => page.gl;
    this.toBlob = () => {
      page.saves++;
    };
  }
  setAttribute() {
    // Nothing here reads attributes.
  }
  /**
   * @param {string} type
   * @param {(event: FakeEvent) => void} listener
   */
  addEventListener(type, listener) {
    this.listeners.set(type, listener);
  }
  /** @param {string} type */
  fire(type) {
    /** @type {FakeEvent} */
    const event = {
      type,
      defaultPrevented: false,
      preventDefault: () => {
        event.defaultPrevented = true;
      },
    };
    this.listeners.get(type)?.(event);
    return event;
  }
}

// What the page's script sees and leaves behind, with a clock and frames the test steps.
class Page {
  now = 0;
  saves = 0;
  /** @type {(() => void)[]} */
  frames = [];
  /** @type {unknown[]} */
  requests = [];
  /** @type {{ onmessage?: ((event: { data: unknown }) => void) | undefined }} */
  worker = {};
  /** @type {Map<string, FakeElement>} */
  elements = new Map();

  constructor() {
    const { gl, state } = fakeGl();
    this.gl = gl;
    this.state = state;
  }
  /** @param {string} id */
  element(id) {
    const found = this.elements.get(id) ?? new FakeElement(id, this);
    this.elements.set(id, found);
    return found;
  }
  // Answers the page's reference requests with the real reference worker.
  answer() {
    for (const data of this.requests.splice(0)) workerScope.onmessage?.({ data });
  }
  runFrames() {
    for (const callback of this.frames.splice(0)) callback();
  }
  run() {
    for (let i = 0; i < 1000 && this.frames.length + this.requests.length > 0; i++) {
      this.answer();
      this.now += 16;
      this.runFrames();
    }
  }
  status() {
    return this.element('status').textContent;
  }
  collapsed() {
    return this.element('panel').classes.has('collapsed');
  }
  lose() {
    this.state.lost = true;
    return this.element('canvas').fire('webglcontextlost');
  }
  restore({ lostAgain = false } = {}) {
    this.state.lost = lostAgain;
    this.state.generation++;
    this.state.floatTargets = false;
    this.element('canvas').fire('webglcontextrestored');
  }
}

// The page under test. Tests run one at a time, and each loads its own.
let page = new Page();

const ignore = () => undefined;
Object.assign(globalThis, {
  window: { innerWidth: 390, devicePixelRatio: 1, addEventListener: ignore },
  document: { cookie: '', getElementById: (/** @type {string} */ id) => page.element(id) },
  location: { hash: '#re=-0.5&im=0.25&r=1.0000e-1&it=500' },
  history: { replaceState: ignore },
  requestAnimationFrame: (/** @type {() => void} */ callback) => page.frames.push(callback),
  ResizeObserver: class {
    observe = ignore;
  },
  Worker: class {
    /** @type {Page['worker']['onmessage']} */
    onmessage;
    constructor() {
      page.worker = this;
    }
    postMessage(/** @type {unknown} */ data) {
      page.requests.push(data);
    }
  },
  // For ads.js: a window too narrow for an ad, and no ad-free token.
  addEventListener: ignore,
  localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false, addEventListener: ignore }),
});
Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => page.now } });

/** @type {{ postMessage: (data: unknown) => void, onmessage?: (event: { data: unknown }) => void }} */
const workerScope = { postMessage: (data) => page.worker.onmessage?.({ data }) };
Object.assign(globalThis, { self: workerScope });
await import('../reference-worker.js');

let copies = 0;
// A new copy of the page's script, on a new page.
async function loadPage() {
  page = new Page();
  await import(`../mandelbrot.js?${String(copies++)}`);
  return page;
}

// The tests below import the script as a module, which also accepts code a <script> tag rejects.
test('the page script parses as the classic script index.html loads', () => {
  const source = readFileSync(new URL('../mandelbrot.js', import.meta.url), 'utf8');
  // Parses without running: CommonJS rejects `import` and `export` as a classic script does.
  const { status, stderr } = spawnSync(process.execPath, ['--input-type=commonjs', '--check', '-'], { input: source, encoding: 'utf8' });
  assert.equal(status, 0, stderr);
});

test('a lost context comes back in place, on the same view', async () => {
  const page = await loadPage();
  page.run();
  assert.match(page.status(), /^Rendered in/);
  const center = page.element('center').textContent;
  assert.ok(page.collapsed(), 'the panel starts collapsed on a phone');

  assert.ok(page.lose().defaultPrevented, 'the browser is asked to restore the context');
  assert.match(page.status(), /Restoring/);
  assert.ok(!page.collapsed(), 'the message shows on a phone');
  page.run();
  assert.equal(page.frames.length, 0, 'no frames run while the context is lost');

  const before = page.state.draws;
  page.restore();
  page.run();
  assert.ok(page.state.floatTargets, 'the extension is enabled again');
  assert.ok(page.state.draws > before, 'the view is drawn again');
  assert.match(page.status(), /^Rendered in/);
  assert.equal(page.element('center').textContent, center);
  assert.ok(page.collapsed(), 'the panel goes back to how it was');
});

test('a context lost while the reference is being computed still recovers', async () => {
  const page = await loadPage();
  page.runFrames();
  assert.equal(page.requests.length, 1);
  page.lose();
  page.answer();
  assert.match(page.status(), /Restoring/, 'the reply does not replace the message');
  page.restore();
  page.run();
  assert.match(page.status(), /^Rendered in/);
});

test('nothing is saved while the context is lost', async () => {
  const page = await loadPage();
  page.run();
  page.lose();
  page.element('save').fire('click');
  assert.equal(page.saves, 0);
  page.restore();
  page.run();
  page.element('save').fire('click');
  assert.equal(page.saves, 1);
});

test('a second loss within a minute stops, and a later one recovers', async () => {
  const page = await loadPage();
  page.run();
  page.lose();
  page.restore();
  page.run();
  page.now += 61_000;
  assert.ok(page.lose().defaultPrevented, 'a loss after a minute is restored');
  page.restore();
  page.run();
  page.now += 30_000;
  assert.ok(!page.lose().defaultPrevented, 'a loss within a minute is not');
  assert.match(page.status(), /Reload the page/);
  assert.ok(!page.collapsed(), 'the message shows on a phone');
  page.run();
  assert.equal(page.frames.length, 0);
});

test('a context lost again during the rebuild ends on the reload message', async () => {
  const page = await loadPage();
  page.run();
  page.lose();
  // Lost again before the page hears about the restore: the rebuild fails, then the event arrives.
  assert.throws(() => {
    page.restore({ lostAgain: true });
  });
  assert.ok(!page.lose().defaultPrevented);
  page.run();
  assert.match(page.status(), /Reload the page/);
  assert.ok(!page.collapsed(), 'the message shows on a phone');
  assert.equal(page.frames.length, 0);
});
