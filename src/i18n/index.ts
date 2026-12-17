import { de, type TextKey } from './de';

const dict: Record<string, string> = de;

export function t(key: TextKey, params?: Record<string, string | number>): string {
  let s = dict[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export type { TextKey };
