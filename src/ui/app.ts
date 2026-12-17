// App-weiter Zustand: Einstellungen, Theme, Update-Hinweis
import { getSettings, saveSettings, type AppSettings, listPlayers, type DumpData } from '../storage/db';
import type { Player } from '../core/dart';
import { setFeedbackSettings } from './feedback';
import { h } from './dom';
import { t } from '../i18n';
import { currentRoute } from './router';

export const APP_VERSION: string = __APP_VERSION__;

let settings: AppSettings;

export async function initSettings() {
  settings = await getSettings();
  applyTheme();
  setFeedbackSettings(settings);
}

export function appSettings(): AppSettings {
  return settings;
}

export async function updateSettings(patch: Partial<AppSettings>) {
  settings = { ...settings, ...patch };
  await saveSettings(settings);
  applyTheme();
  setFeedbackSettings(settings);
}

export function applyTheme() {
  document.documentElement.dataset.theme = settings?.theme ?? 'system';
}

export function playerName(p: Player | undefined): string {
  return p ? p.name : t('players.deleted');
}

export async function playerMap(): Promise<Map<string, Player>> {
  return new Map((await listPlayers(true)).map((p) => [p.id, p]));
}

// ---------- Update-Hinweis (registerType: 'prompt') ----------
let needRefresh = false;
let doUpdate: ((reload?: boolean) => Promise<void>) | null = null;
let swRegistration: ServiceWorkerRegistration | undefined;

export function setUpdater(fn: (reload?: boolean) => Promise<void>) {
  doUpdate = fn;
}
export function setRegistration(r: ServiceWorkerRegistration | undefined) {
  swRegistration = r;
}
export function registration() {
  return swRegistration;
}

export function signalNeedRefresh() {
  needRefresh = true;
  renderUpdateBanner();
}

/** Banner nur außerhalb laufender Spiele – nie mitten im Spiel neu laden. */
export function renderUpdateBanner() {
  document.querySelector('.update-banner')?.remove();
  if (!needRefresh) return;
  if (currentRoute().name === 'game') return;
  const banner = h('div', { class: 'update-banner', role: 'alert' },
    h('span', null, t('update.available')),
    h('button', { class: 'btn', onclick: () => banner.remove() }, t('update.later')),
    h('button', { class: 'btn primary', style: 'background: var(--accent-fg); color: var(--accent)', onclick: () => void doUpdate?.(true) }, t('update.now')),
  );
  document.body.appendChild(banner);
}

export type { DumpData };
