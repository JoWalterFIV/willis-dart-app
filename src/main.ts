import './ui/styles.css';
import { startRouter, route } from './ui/router';
import { installHaptics } from './ui/haptics';
import { installSlipTap } from './ui/slipTap';
import { showSplash } from './ui/splash';
import { pruneOpenGames } from './storage/db';
import { appSettings, initSettings, renderUpdateBanner, setRegistration, setUpdater, signalNeedRefresh, updateSettings } from './ui/app';
import { homeScreen } from './ui/screens/home';
import { playersScreen } from './ui/screens/players';
import { setupScreen } from './ui/screens/setup';
import { gameScreen } from './ui/screens/game';
import { resultScreen } from './ui/screens/result';
import { statsScreen } from './ui/screens/stats';
import { settingsScreen } from './ui/screens/settings';
import { helpScreen } from './ui/screens/help';

async function boot() {
  await initSettings();
  await pruneOpenGames().catch(() => 0); // liegengebliebene ältere offene Spiele aufräumen
  installHaptics();
  installSlipTap();
  route('home', homeScreen);
  route('players', playersScreen);
  route('setup', setupScreen);
  route('game', gameScreen);
  route('result', resultScreen);
  route('stats', statsScreen);
  route('settings', settingsScreen);
  route('help', helpScreen);
  startRouter(document.getElementById('app')!);
  if (appSettings().splash) void showSplash();
  window.addEventListener('hashchange', renderUpdateBanner);
  registerServiceWorker();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  void import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({
      immediate: true,
      onNeedRefresh() {
        signalNeedRefresh();
      },
      onOfflineReady() {
        void updateSettings({ offlineReady: true });
      },
      onRegisteredSW(_url, reg) {
        setRegistration(reg);
        // Update-Suche nur im Hintergrund (stündlich und beim Zurückkehren in die App)
        if (reg) {
          setInterval(() => void reg.update().catch(() => undefined), 60 * 60 * 1000);
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && navigator.onLine) void reg.update().catch(() => undefined);
          });
        }
      },
    });
    setUpdater(update);
  });
}

void boot();
