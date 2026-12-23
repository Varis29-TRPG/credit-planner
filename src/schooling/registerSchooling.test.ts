import { describe, expect, test } from 'vitest'
import { applyCalendars } from '../calendar/deadlines.ts'
import { inetSamples, sampleEvents, schoolingSamples } from '../calendar/sampleEvents.ts'
import type { DateString } from '../domain/date.ts'
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import type { InetSchooling, LiveSchooling } from '../domain/records.ts'
import {
  addTask,
  setExamPeriod,
  setTaskStatus,
  tasksOfSubject,
  updateReport,
} from '../domain/subjectEdit.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { applyImport } from '../gradeImport/reconcile.ts'
import { assignPeriods } from '../plan/assignPeriods.ts'
import { findNearestDeadline } from '../plan/nearestDeadline.ts'
import { completeProcedure, findProcedures, undoProcedure } from '../plan/procedures.ts'
import { buildStudyPlan } from '../plan/studyPlan.ts'
import { buildYearPlan } from '../plan/yearPlan.ts'
import { sampleSyllabus } from '../syllabus/sampleSyllabus.ts'
import { applySyllabus, importSyllabus } from '../syllabus/studyTasks.ts'
import {
  findSchoolingProblem,
  findSchoolingSubjects,
  registerSchooling,
  removeSchooling,
} from './registerSchooling.ts'

/**
 * オンライン2月開講：一次12月21日〜1月8日、二次1月15〜16日
 * iNet後学期：申込12月3〜8日、視聴12月14日〜1月14日、試験1月7〜14日
 */
const today: DateString = '2026-12-24'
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
const registered = applyImport(
  emptyPlannerData,
  [record('ZB01', 4), record('ZB02', 2), record('ZB03', 2)],
  { sides: {}, arrivals: { ZB01: other, ZB02: other, ZB03: other }, removedCodes: [] },
)
/** ZB01は4単位でオンラインあり、ZB02はスクーリングなし、ZB03はiNetあり */
const base = applyCalendars(
  importSyllabus(registered, sampleSyllabus),
  { examCalendar: sampleEvents, inetCalendar: inetSamples, schoolingCalendar: schoolingSamples },
  new Date(),
)
const online = (changes: Partial<LiveSchooling> = {}): LiveSchooling => ({
  id: 's1',
  subjectCode: 'ZB01',
  type: 'online',
  classDates: ['2027-02-06', '2027-02-07'],
  absenceDeclared: false,
  status: 'notApplied',
  ...changes,
})
const inet = (changes: Partial<InetSchooling> = {}): InetSchooling => ({
  id: 's2',
  subjectCode: 'ZB03',
  type: 'inet',
  term: 'inetTerm:2026:後学期',
  videoCount: 3,
  status: 'applied',
  ...changes,
})
const subjectOf = (data: PlannerData, code: string) => data.subjects.find((s) => s.code === code)!
const titles = (data: PlannerData, code: string) => tasksOfSubject(data, code).map((t) => t.title)
const dates = (data: PlannerData, code: string, day = today) => {
  const { plannedDates } = buildStudyPlan(data, day)
  return tasksOfSubject(data, code).map((task) => plannedDates.get(task.id))
}
const problems = (data: PlannerData, day: DateString) =>
  buildStudyPlan(data, day).problems.map(({ message }) => message).join('\n')
const passed = updateReport(base, 'ZB01:basic', { status: 'passed' })

describe('登録', () => {
  test('スクーリングがある、まだ修得していない科目だけを選べる', () => {
    expect(findSchoolingSubjects(base).map(({ code }) => code)).toEqual(['ZB01', 'ZB03'])
  })

  test('取り方を固定し、試験の計画から外して、受講日の作業を作る', () => {
    const planned = setExamPeriod(passed, 'ZB01', 'exam:2026:2月期')
    const data = registerSchooling(planned, online())
    expect(subjectOf(data, 'ZB01')).toMatchObject({
      route: 'online',
      routeFixed: true,
      plannedPeriod: null,
      periodFixed: false,
    })
    expect(data.exams).toEqual([])
    // 読む作業と応用リポートは作らず、終わった基本リポートだけ残す
    expect(titles(data, 'ZB01')).toEqual([
      '基本リポートを書く',
      'スクーリングを受ける（1日目）',
      'スクーリングを受ける（2日目）',
    ])
    expect(subjectOf(assignPeriods(data, today), 'ZB01').plannedPeriod).toBeNull()
    // シラバスを読み込み直しても、試験で取るための作業は戻らない
    expect(tasksOfSubject(applySyllabus(data), 'ZB01')).toEqual(tasksOfSubject(data, 'ZB01'))
  })

  test('iNetは、動画を本数分と、試験の作業を作る', () => {
    expect(titles(registerSchooling(base, inet()), 'ZB03')).toEqual([
      '第1回の授業動画を見る',
      '第2回の授業動画を見る',
      '第3回の授業動画を見る',
      'iNetスクーリングの試験を受ける',
    ])
  })

  test('日程や本数を直しても、見終わった動画の記録は残る。二重には登録しない', () => {
    const watched = setTaskStatus(registerSchooling(base, inet()), 's2:video:1', 'done', today)
    const longer = registerSchooling(watched, inet({ videoCount: 5 }))
    expect(longer.schoolings).toHaveLength(1)
    expect(tasksOfSubject(longer, 'ZB03').map((t) => t.status)).toEqual([
      'done',
      ...Array<string>(5).fill('notStarted'),
    ])
  })

  test('取り消すと、取り方も作業リストも元に戻る', () => {
    expect(removeSchooling(registerSchooling(base, inet()), 'ZB03')).toEqual(base)
  })

  test('取り消しても、終わった作業と自分で足した作業は残る', () => {
    const read = setTaskStatus(base, 'ZB03:read:1', 'done', today)
    const own = addTask(read, 'ZB03', '用語をまとめる', 'own')
    const back = removeSchooling(registerSchooling(own, inet()), 'ZB03')
    expect(tasksOfSubject(back, 'ZB03').map(({ title, status }) => [title, status])).toEqual([
      ['第1章を読む', 'done'],
      ['第2章を読む', 'notStarted'],
      ['第3章を読む', 'notStarted'],
      ['基本リポートを書く', 'notStarted'],
      ['用語をまとめる', 'notStarted'],
      ['科目修得試験を受ける', 'notStarted'],
    ])
  })

  test.each([
    [online({ classDates: [] }), '受講日'],
    [online({ classDates: ['2027-02-07', '2027-02-06'] }), '2日目'],
    [online({ classDates: ['2027-02-06', '2027-04-06'] }), '1か月以上'],
    [inet({ videoCount: 0 }), '本数'],
    [inet({ videoCount: Number.NaN }), '本数'],
  ])('おかしい内容は登録しない', (schooling, expected) => {
    expect(findSchoolingProblem(schooling)).toContain(expected)
    expect(() => registerSchooling(base, schooling)).toThrow(expected)
  })
})

describe('計画', () => {
  test('受講日に、日付が決まった作業として出す。過ぎても、済むまで出す', () => {
    const data = registerSchooling(passed, online({ status: 'applied' }))
    expect(dates(data, 'ZB01').slice(1)).toEqual(['2027-02-06', '2027-02-07'])
    const day2 = setTaskStatus(data, 's1:attend:1', 'done', '2027-02-06')
    expect(buildStudyPlan(day2, '2027-02-07').today.map(({ task }) => task.id)).toEqual(['s1:attend:2'])
    expect(buildStudyPlan(day2, '2027-02-09').today.map(({ task }) => task.id)).toEqual(['s1:attend:2'])
  })

  test('動画は視聴期間の中で、試験期間が始まる前に見終わる。試験は初日に受ける', () => {
    const data = registerSchooling(base, inet({ videoCount: 13 }))
    const videoDates = dates(data, 'ZB03').slice(0, 13)
    expect(videoDates.every((date) => date && date >= today && date <= '2027-01-06')).toBe(true)
    expect(dates(data, 'ZB03').at(-1)).toBe('2027-01-07')
    // 視聴期間より前には出さない
    expect(dates(data, 'ZB03', '2026-12-01')[0]).toBe('2026-12-14')
  })

  test('動画の分だけ1日の余裕が減ることを、ほかの科目の割り振りでも数える', () => {
    const busy = { ...registerSchooling(base, inet()), settings: { ...base.settings, dailyMaxCredits: 0.5 } }
    const ids = buildStudyPlan(assignPeriods(busy, today), today).today.map(({ task }) => task.subjectCode)
    expect(ids).toEqual(['ZB03'])
  })

  test('視聴期間が終わったのに、見ていない動画があれば知らせる', () => {
    expect(problems(registerSchooling(base, inet()), '2027-01-15')).toContain('視聴期間が終わりました')
  })

  test('申し込まないまま申込期間が終わったら、作業を計画しない', () => {
    const data = registerSchooling(base, inet({ status: 'notApplied' }))
    expect(buildStudyPlan(data, today).today.filter(({ subject }) => subject.code === 'ZB03')).toEqual([])
  })
})

describe('4単位科目の基本リポート', () => {
  const march: DateString[] = ['2027-02-06', '2027-02-07']
  const early = registerSchooling(base, online({ classDates: march }))

  test('申込期間の始まりまでに合格できるように、結果待ちの日数を引いて計画する', () => {
    // 解答選択式は7日。申込は12月21日からなので、目標は12月14日
    expect(titles(early, 'ZB01')).toEqual([
      '基本リポートを書く',
      'スクーリングを受ける（1日目）',
      'スクーリングを受ける（2日目）',
    ])
    expect(problems(early, '2026-12-14')).toBe('')
    expect(dates(early, 'ZB01', '2026-12-14')[0]).toBe('2026-12-14')
  })

  test('二次の申込にも間に合わなくなったら警告する', () => {
    // 二次の終わりは1月16日なので、1月9日まで
    expect(problems(early, '2027-01-09')).not.toContain('間に合わない見込み')
    expect(problems(early, '2027-01-10')).toContain('基本リポートの合格が、スクーリングの申込期間に間に合わない見込み')
  })

  test('合格するまで、申込の手続きは出さない', () => {
    expect(findProcedures(early, today)).toEqual([])
    const done = updateReport(early, 'ZB01:basic', { status: 'passed' })
    expect(findProcedures(done, today).map(({ kind }) => kind)).toEqual(['applySchooling'])
  })
})

describe('申込の手続き', () => {
  const data = registerSchooling(passed, online())

  test('申込期間が始まったら出し、一次を過ぎたら二次の締切で出し直す', () => {
    const deadline = (day: DateString) => findProcedures(data, day)[0]?.deadline
    expect(deadline('2026-12-20')).toBeUndefined()
    expect(deadline('2026-12-21')).toBe('2027-01-08')
    expect(deadline('2027-01-09')).toBe('2027-01-16')
    expect(findProcedures(data, '2027-01-17')[0].overdueAdvice).toContain('登録を取り消して')
  })

  test('済みにすると申込済みになり、科目は学習中になる。取り消せる', () => {
    const [apply] = findProcedures(data, today)
    const done = completeProcedure(data, apply, today)
    expect(done.schoolings[0].status).toBe('applied')
    expect(subjectOf(done, 'ZB01').status).toBe('studying')
    expect(findProcedures(done, today)).toEqual([])
    expect(undoProcedure(done, apply)).toEqual(data)
  })

  test('「一番近い締切」に、申込の終わりと受講日が出る', () => {
    expect(findNearestDeadline(data, today)).toMatchObject({ label: '体験版締切' })
    const trialDone = { ...data, settings: { ...data.settings, webTrialDone: true } }
    expect(findNearestDeadline(trialDone, today)).toMatchObject({ label: 'スクーリング申込の終わり', daysLeft: 15 })
    const applied = registerSchooling(trialDone, online({ status: 'applied' }))
    expect(findNearestDeadline({ ...applied, calendarEvents: [] }, today)).toMatchObject({ label: 'スクーリング受講日', date: '2027-02-06' })
  })
})

test('年間計画に日程の順に並べ、単位の見込みに入れる', () => {
  const data = registerSchooling(registerSchooling(passed, online()), inet())
  const plan = buildYearPlan(data, 2026, today)
  expect(plan.schoolings.map(({ subject, date }) => [subject.code, date])).toEqual([
    ['ZB03', '2027-01-07'],
    ['ZB01', '2027-02-06'],
  ])
  expect(plan.planned).toBe(6)
  expect(buildYearPlan(data, 2027, today)).toMatchObject({ schoolings: [], planned: 0 })
})
