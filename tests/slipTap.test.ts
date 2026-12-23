import { describe, it, expect } from 'vitest';
import { isSlippedTap, MAX_SLIP, MAX_SLIP_SCROLLED } from '../src/ui/slipTap';

describe('Verrutschte Tipps', () => {
  it('ruhiger Tipp: der Browser liefert den click selbst', () => {
    expect(isSlippedTap(0, false)).toBe(false);
    expect(isSlippedTap(3, false)).toBe(false);
  });
  it('leicht gezogen zählt als Tipp, echtes Wischen oder Scrollen nicht', () => {
    expect(isSlippedTap(15, false)).toBe(true);
    expect(isSlippedTap(MAX_SLIP + 1, false)).toBe(false);
    expect(isSlippedTap(20, true)).toBe(true);
    expect(isSlippedTap(MAX_SLIP_SCROLLED + 1, true)).toBe(false);
  });
});
