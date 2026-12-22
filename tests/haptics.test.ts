import { describe, it, expect } from 'vitest';
import { scaledPattern, detectPlatform, HAPTIC_PATTERNS, IOS_TICKS, patternDuration } from '../src/ui/haptics';

describe('Haptik-Muster', () => {
  it('Arten laut Spezifikation', () => {
    expect(HAPTIC_PATTERNS).toEqual({
      tap: [25], light: [15], strong: [45], error: [50, 60, 50], undo: [15, 40, 15], win: [60, 80, 60, 80, 120],
    });
  });

  it('Stärke schwach/normal/stark = Faktor 0,6 / 1 / 1,6 auf die Vibrationsdauer, Pausen bleiben', () => {
    expect(scaledPattern('tap', 'weak')).toEqual([15]);
    expect(scaledPattern('tap', 'normal')).toEqual([25]);
    expect(scaledPattern('tap', 'strong')).toEqual([40]);
    expect(scaledPattern('error', 'strong')).toEqual([80, 60, 80]);
    expect(scaledPattern('win', 'weak')).toEqual([36, 80, 36, 80, 72]);
  });

  it('Bust fühlt sich anders an als ein normaler Wurf', () => {
    expect(scaledPattern('error')).not.toEqual(scaledPattern('tap'));
    expect(patternDuration(scaledPattern('error'))).toBeGreaterThan(patternDuration(scaledPattern('tap')) * 4);
  });

  it('iOS: error = 2 Ticks, win = 3 Ticks, sonst 1', () => {
    expect(IOS_TICKS).toEqual({ tap: 1, light: 1, strong: 1, undo: 1, error: 2, win: 3 });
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
