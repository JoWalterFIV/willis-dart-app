// Hash-Router: #/screen/param
export type Cleanup = (() => void) | void;
export type ScreenFn = (root: HTMLElement, params: string[]) => Promise<Cleanup> | Cleanup;

const routes = new Map<string, ScreenFn>();
let cleanup: Cleanup;
let root: HTMLElement;
let renderToken = 0;

export function route(name: string, fn: ScreenFn) {
  routes.set(name, fn);
}

export function currentRoute(): { name: string; params: string[] } {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] ?? 'home', params: parts.slice(1) };
}

export function go(path: string, replace = false) {
  const hash = `#/${path.replace(/^\/+/, '')}`;
  if (location.hash === hash) void render();
  else if (replace) {
    history.replaceState(null, '', hash);
    void render();
  } else location.hash = hash;
}

async function render() {
  const token = ++renderToken;
  if (typeof cleanup === 'function') cleanup();
  cleanup = undefined;
  const { name, params } = currentRoute();
  const fn = routes.get(name) ?? routes.get('home')!;
  const container = document.createElement('main');
  container.className = `screen screen-${name}`;
  const result = await fn(container, params);
  if (token !== renderToken) {
    if (typeof result === 'function') result();
    return;
  }
  root.replaceChildren(container);
  cleanup = result;
  window.scrollTo(0, 0);
  (container.querySelector('h1') as HTMLElement | null)?.setAttribute('tabindex', '-1');
}

export function startRouter(el: HTMLElement) {
  root = el;
  window.addEventListener('hashchange', () => void render());
  void render();
}
