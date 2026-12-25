// The service worker code with a fake browser. WebKit (Safari's engine) was seen, in CI, to report a controller already when
// the FIRST worker reaches "installed", and then to fire "controllerchange": that made the page reload itself ~1 s after the
// very first visit, throwing away a tap made in that moment. A reload is only for an update that the owner accepted.

type Fn = (...a: unknown[]) => void;
class Target {
  private l = new Map<string, Fn[]>();
  addEventListener(t: string, f: Fn) { this.l.set(t, [...(this.l.get(t) ?? []), f]); }
  dispatch(t: string) { (this.l.get(t) ?? []).forEach((f) => f()); }
}
class Worker extends Target { state = 'installing'; postMessage = jest.fn(); }
class Reg extends Target { installing: Worker | null = null; waiting: Worker | null = null; active: Worker | null = null; update = jest.fn().mockResolvedValue(undefined); }
class Container extends Target { controller: object | null = null; reg = new Reg(); register = jest.fn(async () => this.reg); }

/** The few browser things the code touches (the tests run without a browser). */
function fakeBrowser(sw: Container) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: sw } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: new Target() });
  if (typeof (globalThis as { window?: unknown }).window === 'undefined') Object.defineProperty(globalThis, 'window', { configurable: true, value: globalThis });
}

type Pwa = typeof import('@/platform/pwa.web');
async function setup(controlledAtStart: boolean) {
  jest.resetModules();
  jest.useFakeTimers();
  (process.env as Record<string, string>).NODE_ENV = 'production';
  const sw = new Container();
  if (controlledAtStart) { sw.controller = {}; sw.reg.active = new Worker(); }
  fakeBrowser(sw);
  const pwa: Pwa = require('@/platform/pwa.web');
  const reload = jest.spyOn(pwa.pageReload, 'run').mockImplementation(() => undefined);
  const seen: boolean[] = [];
  pwa.subscribeUpdate((a) => seen.push(a));
  pwa.registerServiceWorker();
  await Promise.resolve();
  await Promise.resolve();
  return { sw, pwa, reload, seen };
}
/** A new worker is found, and reaches "installed". */
function installs(sw: Container) {
  const w = new Worker();
  sw.reg.installing = w;
  sw.reg.dispatch('updatefound');
  return { w, installed: () => { w.state = 'installed'; sw.reg.installing = null; sw.reg.waiting = w; w.dispatch('statechange'); } };
}

afterEach(() => { jest.useRealTimers(); });

describe('first visit (nothing controls the page yet)', () => {
  it('does not reload when the first worker takes control - even if the browser already shows a controller at "installed" (WebKit)', async () => {
    const { sw, reload, seen } = await setup(false);
    const { installed } = installs(sw);
    sw.controller = {}; // WebKit: the controller is already there when "installed" is reported
    installed();
    sw.dispatch('controllerchange');
    expect(reload).not.toHaveBeenCalled();
    expect(seen.at(-1)).toBe(false); // and it is not an "update available"
  });

  it('does not reload when control comes the way Chromium reports it either', async () => {
    const { sw, reload, seen } = await setup(false);
    const { installed } = installs(sw);
    installed(); // no controller yet
    sw.controller = {};
    sw.dispatch('controllerchange');
    expect(reload).not.toHaveBeenCalled();
    expect(seen.at(-1)).toBe(false);
  });

  it('after taking control, a later new version is still offered, and updating it reloads once', async () => {
    const { sw, pwa, reload, seen } = await setup(false);
    installs(sw).installed();
    sw.controller = {};
    sw.dispatch('controllerchange'); // the first worker took control: no reload
    expect(reload).not.toHaveBeenCalled();
    installs(sw).installed(); // a new version arrives while the page stays open
    expect(seen.at(-1)).toBe(true);
    pwa.applyUpdate();
    expect(sw.reg.waiting?.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    sw.dispatch('controllerchange');
    sw.dispatch('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('looking for an update during a first install', () => {
  it('shows no "new version" while the first worker is installing (WebKit order), but does for a real new version later', async () => {
    const { sw, pwa, reload, seen } = await setup(false);
    const { installed } = installs(sw);
    sw.controller = {}; // WebKit: a controller is shown before the first worker is "installed"
    installed(); // and the worker is briefly "waiting"
    // the phone returns to the screen / the 30-minute timer: the page looks for an update
    expect(await pwa.checkForUpdate()).toBe('none');
    expect(seen.at(-1)).toBe(false);
    sw.reg.active = sw.reg.waiting; // the first worker becomes the active one and takes control
    sw.reg.waiting = null;
    sw.dispatch('controllerchange');
    expect(reload).not.toHaveBeenCalled();
    expect(await pwa.checkForUpdate()).toBe('none'); // nothing new yet
    expect(seen.at(-1)).toBe(false);
    // a real new version arrives later
    installs(sw).installed();
    expect(await pwa.checkForUpdate()).toBe('available');
    expect(seen.at(-1)).toBe(true);
  });
});

describe('a page already controlled by an older version', () => {
  it('offers the new version and reloads once, when the owner has accepted it', async () => {
    const { sw, pwa, reload, seen } = await setup(true);
    installs(sw).installed();
    expect(seen.at(-1)).toBe(true);
    expect(reload).not.toHaveBeenCalled(); // waits for the owner
    pwa.applyUpdate();
    sw.dispatch('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('a waiting worker found at start is offered', async () => {
    jest.resetModules();
    const sw = new Container();
    sw.controller = {};
    sw.reg.waiting = new Worker();
    fakeBrowser(sw);
    (process.env as Record<string, string>).NODE_ENV = 'production';
    jest.useFakeTimers();
    const pwa: Pwa = require('@/platform/pwa.web');
    const seen: boolean[] = [];
    pwa.subscribeUpdate((a) => seen.push(a));
    pwa.registerServiceWorker();
    await Promise.resolve();
    await Promise.resolve();
    expect(seen.at(-1)).toBe(true);
  });
});
