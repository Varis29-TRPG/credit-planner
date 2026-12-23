/** スクーリングの登録（仕様書 S-05） */
import { useState } from 'react'
import { groupByInetTerm } from '../calendar/deadlines.ts'
import { withTentativeEvents } from '../calendar/tentative.ts'
import { addDays, todayInJapan, type DateString } from '../domain/date.ts'
import { formatPeriodId, type PeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import type { Schooling, Subject } from '../domain/records.ts'
import { findActiveSchooling, periodOfSchooling } from '../domain/schoolings.ts'
import { defaultVideoCount } from '../domain/settings.ts'
import { availableRouteLabels } from '../domain/university.ts'
import { findSchoolingApplications } from '../plan/schoolingPlan.ts'
import {
  findSchoolingProblem,
  findSchoolingSubjects,
  registerSchooling,
  schoolingRoutesOf,
  type SchoolingRoute,
} from '../schooling/registerSchooling.ts'
import { findSyllabusEntry } from '../syllabus/studyTasks.ts'
import { describeTiming, formatRange } from './eventText.ts'
import { DateField, SelectField } from './fields.tsx'

interface Props {
  data: PlannerData
  /** 科目の詳細から開いたときの科目。トップ画面から開いたときは null */
  initialCode: string | null
  onSave: (data: PlannerData, code: string) => void
  onClose: () => void
}

const nameOf = (subject: Subject) =>
  `${subject.name ?? subject.shortName}（${subject.credits}単位）`

export function SchoolingScreen({ data, initialCode, onSave, onClose }: Props) {
  const [code, setCode] = useState(initialCode)
  const subjects = findSchoolingSubjects(data)
  const subject = subjects.find((s) => s.code === code)
  return (
    <section>
      <div className="band">
        <button type="button" className="back" onClick={onClose}>
          ← 戻る
        </button>
        <h2>スクーリングの登録</h2>
      </div>
      <div className="fields">
        <SelectField
          label="科目"
          labels={Object.fromEntries(subjects.map((s) => [s.code, nameOf(s)]))}
          value={subject ? subject.code : null}
          emptyLabel="選んでください"
          onChange={setCode}
        />
      </div>
      {subjects.length === 0 && (
        <p>スクーリングがある科目がありません。シラバスのデータを読み込むと、ここに出ます。</p>
      )}
      {subject && (
        <SchoolingForm
          key={subject.code}
          data={data}
          subject={subject}
          onSave={(schooling) => onSave(registerSchooling(data, schooling), subject.code)}
        />
      )}
    </section>
  )
}

interface FormProps {
  data: PlannerData
  subject: Subject
  onSave: (schooling: Schooling) => void
}

function SchoolingForm({ data, subject, onSave }: FormProps) {
  const [newId] = useState(() => `${subject.code}:schooling:${crypto.randomUUID()}`)
  const today = todayInJapan()
  const current = findActiveSchooling(data, subject.code)
  const routes = schoolingRoutesOf(findSyllabusEntry(data, subject.code))
  const terms = groupByInetTerm(withTentativeEvents(data.calendarEvents, today)).filter(
    ({ events }) => (events.inetExam?.end ?? '') >= today,
  )

  const [type, setType] = useState<SchoolingRoute>(current?.type ?? routes[0])
  const [term, setTerm] = useState<PeriodId | null>(
    current?.type === 'inet' ? current.term : (terms[0]?.period ?? null),
  )
  const [videoCount, setVideoCount] = useState(
    String(current?.type === 'inet' ? current.videoCount : defaultVideoCount),
  )
  const dates = current && current.type !== 'inet' ? current.classDates : []
  const [first, setFirst] = useState<DateString | null>(dates[0] ?? null)
  const [second, setSecond] = useState<DateString | null>(dates[1] ?? null)
  const [isApplied, setIsApplied] = useState(
    current !== undefined && current.status !== 'notApplied',
  )

  const base = {
    // 直すときは同じIDを使い、見終わった動画などの記録を引き継ぐ
    id: current?.id ?? newId,
    subjectCode: subject.code,
    status: isApplied
      ? current && current.status !== 'notApplied'
        ? current.status
        : ('applied' as const)
      : ('notApplied' as const),
  }
  const schooling: Schooling | null =
    type === 'inet'
      ? term && { ...base, type, term, videoCount: Number(videoCount.normalize('NFKC')) }
      : {
          ...base,
          type,
          classDates: [first, second].filter((date) => date !== null),
          absenceDeclared: false,
        }
  const problem = schooling ? findSchoolingProblem(schooling) : '学期を選んでください'
  const basic = data.reports.find((report) => report.id === `${subject.code}:basic`)

  return (
    <form
      className="card"
      onSubmit={(event) => {
        event.preventDefault()
        if (schooling && problem === null) onSave(schooling)
      }}
    >
      {subject.credits === 4 && basic?.status !== 'passed' && (
        <p className="notice">
          4単位科目は、基本リポートに合格してからでないと申し込めません。申込期間に間に合うように、基本リポートの作業を計画します。
        </p>
      )}
      <div className="fields">
        <SelectField
          label="種類"
          labels={
            Object.fromEntries(
              routes.map((route) => [route, availableRouteLabels[route]]),
            ) as Record<SchoolingRoute, string>
          }
          value={type}
          isRequired
          onChange={(value) => value && setType(value)}
        />
        {type === 'inet' ? (
          <>
            <SelectField
              label="学期"
              labels={Object.fromEntries(
                terms.map(({ period }) => [period, formatPeriodId(period)]),
              )}
              value={term}
              emptyLabel="選んでください"
              onChange={(value) => setTerm(value as PeriodId | null)}
            />
            <label>
              授業動画の本数
              <input
                inputMode="numeric"
                value={videoCount}
                onChange={(event) => setVideoCount(event.target.value)}
              />
            </label>
          </>
        ) : (
          <>
            <DateField
              label="受講日（1日目）"
              value={first}
              onChange={(date) => {
                setFirst(date)
                // 多くは2日間連続なので、次の日を入れておく
                setSecond(date && addDays(date, 1))
              }}
            />
            <DateField label="受講日（2日目）" value={second} onChange={setSecond} />
          </>
        )}
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={isApplied}
          onChange={(event) => setIsApplied(event.target.checked)}
        />
        もう申し込んだ
      </label>
      {schooling && <Applications data={data} schooling={schooling} today={today} />}
      {problem !== null && <p className="note">{problem}</p>}
      <button type="submit" className="primary" disabled={problem !== null}>
        {current ? '直した内容を保存する' : '登録する'}
      </button>
    </form>
  )
}

interface ApplicationsProps {
  data: PlannerData
  schooling: Schooling
  today: DateString
}

/** 選んだ日程の申込期間と、iNetの視聴・試験期間 */
function Applications({ data, schooling, today }: ApplicationsProps) {
  const period = periodOfSchooling(schooling)
  if (period === null) return null
  const applications = findSchoolingApplications(data, period, today)
  const term = groupByInetTerm(withTentativeEvents(data.calendarEvents, today)).find(
    (group) => group.period === period,
  )
  const isOver = applications.length > 0 && applications.every(({ end }) => end < today)
  return (
    <>
      <p className="note">
        {formatPeriodId(period)}の申込期間：
        {applications.length === 0
          ? '大学のカレンダーに、まだ載っていません'
          : applications
              .map((event) => `${formatRange(event)} ${describeTiming(event, today)}`)
              .join('、')}
        {term?.events.inetViewing && `／視聴期間：${formatRange(term.events.inetViewing)}`}
        {term?.events.inetExam && `／試験期間：${formatRange(term.events.inetExam)}`}
      </p>
      {isOver && schooling.status === 'notApplied' && (
        <p className="alert">申込期間が終わっています。もう申し込んだ場合は、上にチェックを入れてください。</p>
      )}
    </>
  )
}
