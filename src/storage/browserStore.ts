import { emptyPlannerData } from '../domain/plannerData.ts'
import { readPlannerText, writePlannerText } from './plannerText.ts'
import type { PlannerStore } from './plannerStore.ts'

const storageKey = 'credit-planner'

/** ブラウザの中に保存する */
export function createBrowserStore(storage: Pick<Storage, 'getItem' | 'setItem'>): PlannerStore {
  return {
    async load() {
      const text = storage.getItem(storageKey)
      return text === null ? emptyPlannerData : readPlannerText(text)
    },
    async save(data) {
      storage.setItem(storageKey, writePlannerText(data))
    },
  }
}
