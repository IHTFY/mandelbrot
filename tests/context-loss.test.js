import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// A WebGL2 stand-in that only tracks which context an object was made in: after
// a loss, every older object is dead, and using one in the new context throws.
function fakeGl() {
  const state = { lost: false, generation: 0, draws: 0, floatTargets: false };
  const make = () => (state.lost ? null : { generation: state.generation });
  const special = {
    getExtension: (name) => {
      if (state.lost) return null;
      if (name === 'EXT_color_buffer_float') state.floatTargets = true;
      return {};
    },
    isContextLost: () => state.lost,
    getShaderParameter: () => !state.lost,
    getProgramParameter: (_, name) => (name === 'ACTIVE_UNIFORMS' ? 0 : !state.lost),
    getSyncParameter: () => (state.lost ? null : 'SIGNALED'),
    drawArrays: () => {
      if (!state.lost) state.draws++;
    },
  };
  const gl = new Proxy({}, {
    get: (_, name) => {
      if (/^[A-Z]/.test(name)) return name;
      return (...args) => {
        for (const arg of args) {
          if (state.lost || arg?.generation === undefined) continue;
          assert.equal(arg.generation, state.generation, `${name} got an object from a lost context`);
        }
        if (name in special) return special[name](...args);
        return /^(create|fenceSync)/.test(name) ? make() : undefined;
      };
    },
  });
  return { gl, state };
}

// The page's script on stub elements, with a clock and frames the test steps.
function loadPage() {
  const { gl, state } = fakeGl();
  const elements = {};
  const element = (id) => {
    const listeners = {};
    const classes = new Set();
    return (elements[id] ??= {
      value: { palette: 'fire', inside: '#000000' }[id] ?? '1',
      textContent: '',
      width: 300,
      height: 150,
      clientWidth: 390,
      clientHeight: 844,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c) => (classes.has(c) ? classes.delete(c) : classes.add(c)),
      },
      setAttribute() {},
      getContext: () => gl,
      toBlob: () => page.saves++,
      addEventListener: (type, listener) => (listeners[type] = listener),
      fire(type) {
        const event = { type, defaultPrevented: false, preventDefault: () => (event.defaultPrevented = true) };
        listeners[type](event);
        return event;
      },
    });
  };
  const page = { state, element, now: 0, saves: 0, frames: [], requests: [] };
  const window = { innerWidth: 390, devicePixelRatio: 1, addEventListener() {} };
  const context = vm.createContext({
    window,
    document: { getElementById: element },
    location: { hash: '#re=-0.5&im=0.25&r=1.0000e-1&it=500' },
    history: { replaceState() {} },
    performance: { now: () => page.now },
    requestAnimationFrame: (callback) => page.frames.push(callback),
    setTimeout: () => 0,
    clearTimeout() {},
    ResizeObserver: class { observe() {} },
    URLSearchParams,
    Worker: class {
      constructor() {
        page.worker = this;
      }
      postMessage(data) {
        page.requests.push(data);
      }
    },
  });
  // The ad import at the end needs a module loader, and isn't what is tested here.
  vm.runInContext(read('mandelbrot.js').replace(/import\("\.\/ads\.js"\)[\s\S]*$/, ''), context);

  // Answers the page's reference requests as reference-worker.js would.
  const workerScope = vm.createContext({ self: { postMessage: (data) => page.worker.onmessage({ data }) } });
  vm.runInContext(read('reference-worker.js'), workerScope);
  page.answer = () => {
    for (const data of page.requests.splice(0)) workerScope.self.onmessage({ data });
  };
  page.run = () => {
    for (let i = 0; i < 1000 && (page.frames.length || page.requests.length); i++) {
      page.answer();
      page.now += 16;
      for (const callback of page.frames.splice(0)) callback();
    }
  };
  page.status = () => element('status').textContent;
  page.collapsed = () => element('panel').classList.contains('collapsed');
  page.lose = () => {
    state.lost = true;
    return element('canvas').fire('webglcontextlost');
  };
  page.restore = ({ lostAgain = false } = {}) => {
    state.lost = lostAgain;
    state.generation++;
    state.floatTargets = false;
    element('canvas').fire('webglcontextrestored');
  };
  return page;
}

test('a lost context comes back in place, on the same view', () => {
  const page = loadPage();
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

test('a context lost while the reference is being computed still recovers', () => {
  const page = loadPage();
  page.frames.splice(0).forEach((callback) => callback());
  assert.equal(page.requests.length, 1);
  page.lose();
  page.answer();
  assert.match(page.status(), /Restoring/, 'the reply does not replace the message');
  page.restore();
  page.run();
  assert.match(page.status(), /^Rendered in/);
});

test('nothing is saved while the context is lost', () => {
  const page = loadPage();
  page.run();
  page.lose();
  page.element('save').fire('click');
  assert.equal(page.saves, 0);
  page.restore();
  page.run();
  page.element('save').fire('click');
  assert.equal(page.saves, 1);
});

test('a second loss within a minute stops, and a later one recovers', () => {
  const page = loadPage();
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

test('a context lost again during the rebuild ends on the reload message', () => {
  const page = loadPage();
  page.run();
  page.lose();
  // Lost again before the page hears about the restore: the rebuild fails, then the event arrives.
  assert.throws(() => page.restore({ lostAgain: true }));
  assert.ok(!page.lose().defaultPrevented);
  page.run();
  assert.match(page.status(), /Reload the page/);
  assert.ok(!page.collapsed(), 'the message shows on a phone');
  assert.equal(page.frames.length, 0);
});
