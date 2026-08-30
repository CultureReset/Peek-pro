/**
 * Minimal class-name joiner. Deliberately dependency-free — `clsx` earns its
 * keep in bigger apps, but a design system this size does not need it.
 */
export type ClassValue = string | number | null | false | undefined | ClassValue[];

export function cn(...values: ClassValue[]): string {
  const out: string[] = [];
  for (const value of values) {
    if (!value) continue;
    if (Array.isArray(value)) {
      const nested = cn(...value);
      if (nested) out.push(nested);
    } else {
      out.push(String(value));
    }
  }
  return out.join(' ');
}

/** Semantic tones shared by badges, alerts and stat deltas. */
export type Tone =
  | 'neutral'
  | 'brand'
  | 'positive'
  | 'caution'
  | 'critical'
  | 'info'
  | 'purple';

export const TONE_CLASSES: Record<Tone, { soft: string; solid: string; text: string; dot: string }> = {
  neutral: {
    soft: 'bg-surface-sunken text-ink-muted ring-line',
    solid: 'bg-ink text-surface',
    text: 'text-ink-muted',
    dot: 'bg-ink-subtle',
  },
  brand: {
    soft: 'bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-900/30 dark:text-brand-200 dark:ring-brand-800',
    solid: 'bg-brand-600 text-white',
    text: 'text-brand-700 dark:text-brand-300',
    dot: 'bg-brand-500',
  },
  positive: {
    soft: 'bg-positive/10 text-positive ring-positive/25',
    solid: 'bg-positive text-white',
    text: 'text-positive',
    dot: 'bg-positive',
  },
  caution: {
    soft: 'bg-caution/10 text-caution ring-caution/25',
    solid: 'bg-caution text-white',
    text: 'text-caution',
    dot: 'bg-caution',
  },
  critical: {
    soft: 'bg-critical/10 text-critical ring-critical/25',
    solid: 'bg-critical text-white',
    text: 'text-critical',
    dot: 'bg-critical',
  },
  info: {
    soft: 'bg-info/10 text-info ring-info/25',
    solid: 'bg-info text-white',
    text: 'text-info',
    dot: 'bg-info',
  },
  purple: {
    soft: 'bg-purple-500/10 text-purple-600 ring-purple-500/25 dark:text-purple-300',
    solid: 'bg-purple-600 text-white',
    text: 'text-purple-600 dark:text-purple-300',
    dot: 'bg-purple-500',
  },
};
