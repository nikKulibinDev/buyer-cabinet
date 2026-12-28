import type { StateId } from './journey.ts'

/** Решение покупателя и состояние, в которое оно переводит заявку. */
export const DECISIONS = {
  continue: 'agreed',
  keep_searching: 'matching',
} as const satisfies Record<string, StateId>

export type Decision = keyof typeof DECISIONS
