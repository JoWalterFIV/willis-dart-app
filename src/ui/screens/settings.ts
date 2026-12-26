import { h, header, toast, confirmDialog, promptDialog } from '../dom';
import { t } from '../../i18n';
import { appSettings, updateSettings, APP_VERSION, registration, applyTheme, initSettings } from '../app';
import { clearAll } from '../../storage/db';
import { exportBackup, importBackup } from '../../storage/backup';
import type { AppSettings } from '../../storage/db';
import { go } from '../router';
import { haptic, hapticPlatform } from '../haptics';
import { NEWS } from '../news';
import { deleteProfile, FUN_PROFILE, listProfiles, renameProfile } from '../../storage/profiles';
import { newProfileDialog } from '../components/profiles';

async function isOfflineReady(): Promise<boolean> {
  if (appSettings().offlineReady) return true;
  try {
    if (!navigator.serviceWorker?.controller) return false;
    const keys = await caches.keys();
    return keys.some((k) => k.includes('precache'));
  } catch {
    return false;
  }
}

export async function settingsScreen(root: HTMLElement) {
  root.append(header(t('settings.title')));
  const body = h('div');
  root.append(body);

  const render = async () => {
    const st = appSettings();
    const set = async (patch: Partial<AppSettings>) => {
      await updateSettings(patch);
      void render();
    };
    const sw = (label: string, key: 'sound' | 'clickTone' | 'plopSound' | 'vibration' | 'splash') =>
      h('label', { class: 'switch' }, h('span', null, label),
        h('input', { type: 'checkbox', checked: st[key], onchange: (e: Event) => void set({ [key]: (e.target as HTMLInputElement).checked }) }));
    const seg = <T extends string>(opts: [T, string][], cur: T, on: (v: T) => void, label: string) =>
      h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label },
        opts.map(([v, l]) => h('button', { class: `btn ${cur === v ? 'active' : ''}`, role: 'radio', 'aria-checked': String(cur === v), onclick: () => on(v) }, l)));

    const profiles = await listProfiles();
    const offline = import.meta.env.DEV ? null : await isOfflineReady();
    const fileInput = h('input', {
      type: 'file', accept: 'application/json,.json', class: 'sr-only', 'aria-label': t('settings.import'),
      onchange: async (e: Event) => {
        const f = (e.target as HTMLInputElement).files?.[0];
        (e.target as HTMLInputElement).value = '';
        if (!f) return;
        if (!(await confirmDialog(t('settings.importConfirm'), t('settings.import'), true))) return;
        try {
          const res = await importBackup(await f.text());
          await initSettings();
          toast(t('settings.importDone', res));
          void render();
        } catch (err) {
          toast((err as Error).message, 4000);
        }
      },
    });

    body.replaceChildren(...([

      h('h2', null, 'Feedback'),
      sw(t('settings.vibration'), 'vibration'),
      st.vibration ? h('div', { class: 'field', style: 'margin-top:8px' }, h('span', { class: 'label' }, t('settings.vibrationStrength')),
        seg([['weak', t('settings.strength.weak')], ['normal', t('settings.strength.normal')], ['strong', t('settings.strength.strong')]], st.vibrationStrength,
          (v) => { void set({ vibrationStrength: v }).then(() => haptic('throw')); }, t('settings.vibrationStrength'))) : null,
      st.vibration && hapticPlatform() === 'ios' ? h('div', { class: 'field', style: 'margin-top:8px' }, h('span', { class: 'label' }, t('settings.iosHapticOn')),
        seg([['down', t('settings.iosHapticOn.down')], ['up', t('settings.iosHapticOn.up')]], st.iosHapticOn, (v) => void set({ iosHapticOn: v }), t('settings.iosHapticOn'))) : null,
      st.vibration ? h('div', { class: 'stack', style: 'margin-top:8px' },
        h('p', { class: 'muted small', style: 'margin:0' }, hapticPlatform() === 'vibrate' ? t('settings.hapticAndroid') : hapticPlatform() === 'ios' ? t('settings.hapticIOS') : t('settings.hapticNone')),
        h('div', { class: 'seg' },
          h('button', { class: 'btn' }, t('settings.testUi')),
          h('button', { class: 'btn', 'data-haptic': 'throw' }, t('settings.testTap')),
          h('button', { class: 'btn', 'data-haptic': 'bust' }, t('settings.testError')),
          h('button', { class: 'btn', 'data-haptic': 'win' }, t('settings.testWin')),
        )) : null,
      sw(t('settings.clickTone'), 'clickTone'),
      sw(t('settings.sound'), 'sound'),
      h('h2', null, t('settings.aiAnim')),
      seg([['off', t('settings.aiAnim.off')], ['fast', t('settings.aiAnim.fast')], ['realistic', t('settings.aiAnim.realistic')]], st.aiAnim, (v) => void set({ aiAnim: v }), t('settings.aiAnim')),
      h('p', { class: 'muted small', style: 'margin:6px 0 0' }, t('settings.aiAnimHint')),
      st.aiAnim !== 'off' ? h('div', { class: 'field', style: 'margin-top:8px' }, h('span', { class: 'label' }, t('settings.flightTempo')),
        seg([['slowmo', t('settings.flightTempo.slowmo')], ['real', t('settings.flightTempo.real')]], st.flightTempo, (v) => void set({ flightTempo: v }), t('settings.flightTempo'))) : null,
      sw(t('settings.plopSound'), 'plopSound'),
      sw(t('settings.splash'), 'splash'),
      h('h2', null, t('profile.titles')),
      h('p', { class: 'muted small', style: 'margin-top:0' }, t('profile.hint')),
      h('div', { class: 'stack' },
        profiles.map((p) => h('div', { class: 'list-item' },
          h('span', { class: 'name' }, p.name),
          p.id === FUN_PROFILE.id ? h('span', { class: 'muted small' }, t('profile.default')) : [
            h('button', {
              class: 'btn', 'aria-label': `${t('players.rename')}: ${p.name}`,
              onclick: async () => {
                const name = await promptDialog(t('players.rename'), p.name);
                if (!name) return;
                if (!(await renameProfile(p.id, name))) toast(t('profile.nameTaken'));
                void render();
              },
            }, '✎'),
            h('button', {
              class: 'btn', 'aria-label': `${t('delete')}: ${p.name}`,
              onclick: async () => {
                if (!(await confirmDialog(t('profile.deleteConfirm', { name: p.name }), t('delete'), true))) return;
                await deleteProfile(p.id);
                void render();
              },
            }, '🗑'),
          ],
        )),
        h('button', { class: 'btn block', onclick: async () => { if (await newProfileDialog()) void render(); } }, t('profile.new')),
      ),
      h('h2', null, t('settings.theme')),
      seg([['system', t('settings.theme.system')], ['dark', t('settings.theme.dark')], ['light', t('settings.theme.light')]], st.theme, (v) => { void set({ theme: v }).then(applyTheme); }, t('settings.theme')),
      h('h2', null, t('settings.language')),
      h('p', { style: 'margin:0' }, 'Deutsch'),
      h('h2', null, t('settings.backup')),
      h('p', { class: 'muted small', style: 'margin-top:0' }, t('settings.backupHint')),
      h('div', { class: 'stack' },
        h('button', {
          class: 'btn block',
          onclick: async () => {
            const data = await exportBackup(APP_VERSION);
            const json = JSON.stringify(data, null, 1);
            const name = `willis-darts-backup-${new Date().toISOString().slice(0, 10)}.json`;
            const file = new File([json], name, { type: 'application/json' });
            const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
            if (nav.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
              try {
                await navigator.share({ files: [file], title: name });
                return;
              } catch {
                /* Abbruch → Download */
              }
            }
            const url = URL.createObjectURL(file);
            const a = h('a', { href: url, download: name });
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
          },
        }, `⬇ ${t('settings.export')}`),
        h('button', { class: 'btn block', onclick: () => fileInput.click() }, `⬆ ${t('settings.import')}`),
        fileInput,
        h('button', {
          class: 'btn danger block',
          onclick: async () => {
            if (!(await confirmDialog(t('settings.deleteAllConfirm'), t('settings.deleteAll'), true))) return;
            if (!(await confirmDialog(t('settings.deleteAllConfirm2'), t('settings.deleteAll'), true))) return;
            await clearAll();
            await initSettings();
            go('home');
          },
        }, t('settings.deleteAll')),
      ),
      h('a', { class: 'btn block', href: '#/help', style: 'margin-top: 16px' }, `❓ ${t('home.help')}`),
      h('h2', null, t('settings.news')),
      h('div', { class: 'card stack news' },
        NEWS.map((n) => h('div', null,
          h('div', null, h('b', null, `Version ${n.version}`), h('span', { class: 'muted small' }, ` · ${n.date}`)),
          h('ul', null, n.items.map((it) => h('li', null, it))),
        )),
      ),
      h('h2', null, 'App'),
      h('div', { class: 'card stack' },
        h('div', null, `${t('settings.version')}: `, h('b', null, APP_VERSION)),
        h('div', { class: offline ? 'status-ok' : 'muted' },
          offline === null ? t('settings.offlineDev') : offline ? t('settings.offlineReady') : t('settings.offlinePending')),
        registration() ? h('button', {
          class: 'btn',
          onclick: async () => {
            try {
              await registration()!.update();
              toast('OK');
            } catch {
              toast('Offline – später erneut versuchen');
            }
          },
        }, t('settings.checkUpdate')) : null,
      ),
    ] as (HTMLElement | null)[]).filter((x): x is HTMLElement => !!x));
  };
  await render();
}
