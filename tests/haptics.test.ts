import { describe, it, expect } from 'vitest';
import { scaledPattern, detectPlatform, HAPTIC_PATTERNS, IOS_TICKS, patternDuration } from '../src/ui/haptics';

describe('Haptik-Muster', () => {
  it('vier Arten: Bedienung, Wurf (einheitlich), Bust, Sieg', () => {
    expect(Object.keys(HAPTIC_PATTERNS).sort()).toEqual(['bust', 'throw', 'ui', 'win']);
  });

  it('Bedienknöpfe etwas leichter als ein Wurf (ca. 40 ms bei „normal")', () => {
    expect(scaledPattern('ui')).toEqual([40]);
    const vibOnly = (p: number[]) => p.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
    expect(vibOnly(scaledPattern('throw'))).toBeGreaterThan(vibOnly(scaledPattern('ui')) * 2);
  });

  it('Wurf fühlt sich an wie bisher ein Triple auf „stark" oder kräftiger', () => {
    // bisher Triple: 25 ms Tipp + 45 ms Ereignis-Impuls, auf „stark" ×1,6 → 40 + 72 ms
    const p = scaledPattern('throw');
    expect(p[0]).toBeGreaterThanOrEqual(40);
    expect(p[2]).toBeGreaterThanOrEqual(72);
  });

  it('Bust ist kräftiger als ein Wurf, Sieg ist anders', () => {
    expect(patternDuration(scaledPattern('bust'))).toBeGreaterThan(patternDuration(scaledPattern('throw')));
    expect(Math.max(...scaledPattern('bust'))).toBeGreaterThan(Math.max(...scaledPattern('throw')));
    expect(scaledPattern('win')).not.toEqual(scaledPattern('bust'));
    expect(scaledPattern('win').length).toBeGreaterThan(scaledPattern('bust').length);
  });

  it('Stärke schwach/normal/stark = Faktor 0,7 / 1 / 1,5 auf die Vibrationsdauer, Pausen bleiben', () => {
    expect(scaledPattern('ui', 'weak')).toEqual([28]);
    expect(scaledPattern('ui', 'strong')).toEqual([60]);
    expect(scaledPattern('throw', 'strong')).toEqual([68, 50, 113]);
  });

  it('iOS: Bust = 2 Ticks, Sieg = 3 Ticks, sonst 1', () => {
    expect(IOS_TICKS).toEqual({ ui: 1, throw: 1, bust: 2, win: 3 });
  });
});

describe('Plattform-Erkennung', () => {
  const vib = () => true;
  it('Android/Chrome: vibrate vorhanden', () => {
    expect(detectPlatform({ vibrate: vib, userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140' })).toBe('vibrate');
  });
  it('iPhone: kein vibrate → iOS-Workaround', () => {
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15' })).toBe('ios');
  });
  it('iPad mit Desktop-UA', () => {
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe('ios');
  });
  it('Desktop ohne vibrate: keine Haptik', () => {
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe('none');
    expect(detectPlatform(undefined)).toBe('none');
  });
});
