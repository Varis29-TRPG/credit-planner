import { formatPeriodId } from '../domain/period.ts'
import type { Schooling } from '../domain/records.ts'
import { availableRouteLabels } from '../domain/university.ts'
import { formatDate } from './eventText.ts'

/** 登録したスクーリングの日程を、1行の文にする */
export function describeSchooling(schooling: Schooling): string {
  if (schooling.type === 'inet') {
    return `iNet・${formatPeriodId(schooling.term)}・授業動画${schooling.videoCount}本`
  }
  return `${availableRouteLabels[schooling.type]}・${schooling.classDates.map(formatDate).join('と')}`
}
