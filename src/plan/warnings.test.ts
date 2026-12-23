import { describe, expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { sampleEvents } from '../calendar/sampleEvents.ts'
import { addBlockedDay } from '../domain/blockedDays.ts'
import type { DateString } from '../domain/date.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { setExamPeriod, updateReport, updateSubject } from '../domain/subjectEdit.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { importSyllabus } from '../syllabus/studyTasks.ts'
import { assignPeriods } from './assignPeriods.ts'
import { findWarnings } from './warnings.ts'
import { setTargetCredits } from './yearPlan.ts'

/** 2月期：リポート締切は12月8日、申込は1月15〜19日、試験は2月5〜11日 */
const february = 'exam:2026:2月期'
const importedAt = new Date('2026-11-20T03:00:00Z')
const start: DateString = '2026-11-20'

const noResult = { status: null, date: null }
const record = (code: string, credits: 2 | 4): GradeRecord => ({
  code,
  shortName: `略称${code}`,
  credits,
  category: 'specialized',
  abolishDate: null,
  grade: null,
  basicReport: noResult,
  advancedReport: noResult,
  exam: null,
  liveSchooling: null,
  inetSchooling: null,
  issues: [],
})
const other = { arrival: 'other', earliestExamPeriod: null, availableFrom: null } as const
const setUp = (records: GradeRecord[], events = sampleEvents): PlannerData => {
  const registered = applyImport(emptyPlannerData, records, {
    sides: {},
    arrivals: Object.fromEntries(records.map(({ code }) => [code, other])),
    removedCodes: [],
  })
  const data = applyCalendars(importSyllabus(registered, sampleSyllabus), { examCalendar: events }, importedAt)
  // 目標単位の警告は、それを確かめるテストでだけ出す
  return setTargetCredits(data, 2026, null)
}
const four = setExamPeriod(setUp([record('ZB01', 4)]), 'ZB01', february)
const two = setExamPeriod(setUp([record('ZB03', 2)]), 'ZB03', february)

const warningsAt = (data: PlannerData, today: DateString) => findWarnings(data, today, importedAt)
const messages = (data: PlannerData, today: DateString, level: 'urgent' | 'info' = 'urgent') =>
  warningsAt(data, today)
    .filter((warning) => warning.level === level)
    .map(({ message }) => message)
    .join('\n')

test('問題がなければ、何も出さない', () => {
  expect(warningsAt(two, start)).toEqual([])
  expect(warningsAt(emptyPlannerData, start)).toEqual([])
})

describe('4単位科目のリポート', () => {
  test('締切まで余裕日数を切ったら、出していないリポートを知らせる', () => {
    const basic = updateReport(four, 'ZB01:basic', { status: 'awaitingResult' })
    expect(messages(basic, '2026-12-01')).not.toContain('まだ出していません')
    expect(messages(basic, '2026-12-02')).toContain('応用リポートをまだ出していません。締切まであと6日')
    expect(messages(basic, '2026-12-02')).not.toContain('基本リポート')
    const both = updateReport(basic, 'ZB01:advanced', { status: 'awaitingResult' })
    expect(messages(both, '2026-12-02')).toBe('')
  })

  test('2単位科目では出さない', () => {
    expect(messages(two, '2026-12-05')).not.toContain('まだ出していません')
  })
})

describe('期限が近い', () => {
  const passed = updateReport(two, 'ZB03:basic', { status: 'passed' })

  test('受けられる試験が残り1回なら知らせる。2回以上なら出さない', () => {
    const last = updateSubject(passed, 'ZB03', { abolishDate: '2027-03-31' })
    expect(messages(last, '2026-12-24')).toContain('2027年2月期（2026年度）の1回だけです')
    const text = updateSubject(passed, 'ZB03', { textbookDeadline: '2027-03-31' })
    expect(messages(text, '2026-12-24')).toContain('1回だけです')
    const later = updateSubject(passed, 'ZB03', { abolishDate: '2027-05-31' })
    expect(messages(later, '2026-12-24')).toBe('')
  })

  test('自分で決めた期があっても、期限に間に合わないなら知らせる', () => {
    const next = setExamPeriod(passed, 'ZB03', 'exam:2027:2月期')
    const data = updateSubject(next, 'ZB03', { abolishDate: '2026-12-31' })
    expect(messages(data, '2026-12-24')).toContain('残っていません')
  })

  test('もう計画に入れられない科目は、お知らせだけにする', () => {
    const data = assignPeriods(
      updateSubject(setUp([record('ZB01', 4)]), 'ZB01', { abolishDate: '2027-03-31' }),
      '2026-12-24',
    )
    expect(messages(data, '2026-12-24')).toBe('')
    expect(messages(data, '2026-12-24', 'info')).toContain('計画に入れられません')
  })
})

describe('間に合わない', () => {
  const trip = (end: DateString) =>
    addBlockedDay(two, { id: 'x', start: '2026-11-21', end, memo: '' })

  test('締切に間に合わなければすぐ対応、目標日を過ぎるだけならお知らせにする', () => {
    // 11月20日と、旅行のあとの日で、作業4つを終える。1日の上限で一度には終わらない
    const slow = (data: PlannerData) => ({
      ...data,
      settings: { ...data.settings, dailyMaxCredits: 1 },
    })
    expect(messages(slow(trip('2026-12-07')), start)).toBe('')
    expect(messages(slow(trip('2026-12-07')), start, 'info')).toContain('余裕がなくなる')
    expect(messages(slow(trip('2026-12-08')), start)).toContain('間に合いません')
  })
})

describe('締切の取り込み', () => {
  test('7日以上読み直せていない', () => {
    const at = (time: string) => findWarnings(two, start, new Date(time)).map((w) => w.message).join()
    expect(at('2026-11-27T02:59:59Z')).toBe('')
    expect(at('2026-11-27T03:00:00Z')).toContain('7日以上読み直せていません')
  })

  test('一度もそろって読み込めていない。使い始めで科目がなければ知らせない', () => {
    const never = (data: PlannerData): PlannerData => ({ ...data, settings: { ...data.settings, lastImportedAt: null } })
    expect(messages(never(two), start)).toContain('まだ全部は読み込めていません')
    expect(messages(never(emptyPlannerData), start)).toBe('')
  })

  test('終わっていない期の締切が足りない・読めない予定がある', () => {
    const events = [
      ...sampleEvents.filter(({ summary }) => summary !== '2月期体験版締切日'),
      { id: 'u', summary: '謎の予定', start: { date: '2027-01-05' }, end: { date: '2027-01-06' } },
    ]
    const text = messages(setUp([record('ZB03', 2)], events), start)
    expect(text).toContain('2027年2月期（2026年度）：体験版締切を読み取れていません')
    expect(text).toContain('読み取れなかった予定が1件')
  })
})

test('目標単位に届かない見込みは、お知らせにする', () => {
  expect(messages(setTargetCredits(two, 2026, 2), start, 'info')).toBe('')
  expect(messages(setTargetCredits(two, 2026, 10), start, 'info')).toContain('8単位足りない')
})

test('科目の警告には科目コードが付く（一覧の印に使う）', () => {
  const codes = warningsAt(four, '2026-12-05').map(({ subjectCode }) => subjectCode)
  expect(new Set(codes)).toEqual(new Set(['ZB01']))
})
