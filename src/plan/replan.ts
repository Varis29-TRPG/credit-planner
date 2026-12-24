/** 記録や締切が変わるたびと、アプリを開いたときに、足りない作業を作って計画を組み直す */
import type { DateString } from '../domain/date.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import { fillStudyTasks } from '../syllabus/studyTasks.ts'
import { assignPeriods } from './assignPeriods.ts'

/** 変えるところがなければ、同じ記録をそのまま返す */
export const replan = (data: PlannerData, today: DateString): PlannerData =>
  assignPeriods(fillStudyTasks(data), today)
