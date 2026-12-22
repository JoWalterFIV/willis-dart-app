// Bildschirm wach halten während eines Spiels (optional, fehlertolerant)
type Sentinel = { release(): Promise<void>; released?: boolean };
let lock: Sentinel | null = null;
let wanted = false;

async function acquire() {
  try {
    const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } }).wakeLock;
    if (!wl) return;
    lock = await wl.request('screen');
  } catch {
    lock = null;
  }
}

function onVisibility() {
  if (wanted && document.visibilityState === 'visible') void acquire();
}

export function keepAwake(on: boolean) {
  wanted = on;
  if (on) {
    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
  } else {
    document.removeEventListener('visibilitychange', onVisibility);
    lock?.release().catch(() => undefined);
    lock = null;
  }
}
