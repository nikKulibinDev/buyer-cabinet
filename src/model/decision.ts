import type { StateId } from './journey.ts'

/** Решения, которые покупатель принимает сам, и состояние, в которое они переводят заявку. */
export const DECISIONS = {
  continue: 'agreed',
  keep_searching: 'matching',
} as const satisfies Record<string, StateId>

export type Decision = keyof typeof DECISIONS
