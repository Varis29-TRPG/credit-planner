/** 結果の入力（仕様書 S-01） */
import { useState } from 'react'
import { todayInJapan } from '../domain/date.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import {
  examStatusLabels,
  reportTypeLabels,
  type SchoolingStatus,
  type Subject,
} from '../domain/records.ts'
import {
  setExamResult,
  takeExamSnapshot,
  undoExamResult,
  updateReport,
  type ExamResult,
  type ExamSnapshot,
} from '../domain/subjectEdit.ts'
import {
  findPendingExams,
  findPendingReports,
  findPendingSchoolings,
  type PendingReport,
  type PendingSchooling,
} from '../plan/results.ts'
import { recordSchoolingResult, undoSchoolingResult } from '../schooling/schoolingResult.ts'
import { formatDate } from './eventText.ts'
import { describeSchooling } from './schoolingText.ts'

interface Props {
  data: PlannerData
  onChange: (data: PlannerData) => void
  onSelect: (code: string) => void
}

interface Entered {
  message: string
  undo:
    | { reportId: string }
    | { exam: ExamSnapshot }
    | { schoolingId: string; status: SchoolingStatus }
}

const nameOf = (subject: Subject) => subject.name ?? subject.shortName
const examResults: ExamResult[] = ['passed', 'failed', 'absent']

export function ResultList({ data, onChange, onSelect }: Props) {
  const [entered, setEntered] = useState<Entered | null>(null)
  const today = todayInJapan()
  const exams = findPendingExams(data, today)
  const reports = findPendingReports(data)
  const schoolings = findPendingSchoolings(data, today)

  const enterExam = (subject: Subject, result: ExamResult) => {
    const next = { passed: '修得済みにしました', failed: '次の試験期で受け直す計画にします', absent: '次の試験期で受ける計画にします' }
    setEntered({
      message: `${nameOf(subject)}の試験を「${examStatusLabels[result]}」にしました。${next[result]}。`,
      undo: { exam: takeExamSnapshot(data, subject.code) },
    })
    onChange(setExamResult(data, subject.code, result))
  }
  const enterReport = ({ subject, report }: PendingReport, isPassed: boolean) => {
    const name = `${nameOf(subject)}の${reportTypeLabels[report.type]}リポート`
    const paper =
      report.submitMethod === 'web' ? '' : '郵送の場合は、大学から新しい用紙が届いてから書いてください。'
    setEntered({
      message: isPassed
        ? `${name}を「合格」にしました。`
        : `${name}を「不合格」にして、書き直しの作業を足しました。${paper}`,
      undo: { reportId: report.id },
    })
    onChange(
      updateReport(
        data,
        report.id,
        isPassed ? { status: 'passed', passedDate: today } : { status: 'failed' },
      ),
    )
  }
  const enterSchooling = ({ subject, schooling }: PendingSchooling, isPassed: boolean) => {
    setEntered({
      message: isPassed
        ? `${nameOf(subject)}のスクーリングを「合格」にしました。修得済みにしました。`
        : `${nameOf(subject)}のスクーリングを「不合格」にしました。取り方を決め直して、計画に入れます。`,
      undo: { schoolingId: schooling.id, status: schooling.status },
    })
    onChange(recordSchoolingResult(data, schooling.id, isPassed ? 'passed' : 'failed'))
  }
  const undo = ({ undo: target }: Entered) => {
    setEntered(null)
    if ('exam' in target) onChange(undoExamResult(data, target.exam))
    else if ('schoolingId' in target) {
      onChange(undoSchoolingResult(data, target.schoolingId, target.status))
    } else onChange(updateReport(data, target.reportId, { status: 'awaitingResult' }))
  }

  const count = exams.length + reports.length + schoolings.length
  if (count === 0 && entered === null) return null
  return (
    <>
      <h3>結果の入力</h3>
      <ul className="cards">
        {exams.map(({ subject, period }) => (
          <li key={subject.code} className="card">
            <strong>
              <button type="button" className="link" onClick={() => onSelect(subject.code)}>
                {nameOf(subject)}
              </button>
              の試験結果を入れてください
            </strong>
            <p className="note">{formatPeriodId(period)}の結果開示日になりました</p>
            <div className="row">
              {examResults.map((result) => (
                <button key={result} type="button" onClick={() => enterExam(subject, result)}>
                  {examStatusLabels[result]}
                </button>
              ))}
            </div>
          </li>
        ))}
        {schoolings.map((pending) => (
          <li key={pending.schooling.id} className="card">
            <strong>
              <button
                type="button"
                className="link"
                onClick={() => onSelect(pending.subject.code)}
              >
                {nameOf(pending.subject)}
              </button>
              のスクーリングの結果を入れてください
            </strong>
            <p className="note">{describeSchooling(pending.schooling)}</p>
            <div className="row">
              <button type="button" onClick={() => enterSchooling(pending, true)}>
                合格
              </button>
              <button type="button" onClick={() => enterSchooling(pending, false)}>
                不合格
              </button>
            </div>
          </li>
        ))}
        {reports.map((pending) => (
          <li key={pending.report.id} className="card">
            <strong>{reportTypeLabels[pending.report.type]}リポートの結果待ち</strong>
            <p className="note">
              <button
                type="button"
                className="link"
                onClick={() => onSelect(pending.subject.code)}
              >
                {nameOf(pending.subject)}
              </button>
              {pending.expectedDate && `／結果は${formatDate(pending.expectedDate)}ごろの見込み`}
            </p>
            <div className="row">
              <button type="button" onClick={() => enterReport(pending, true)}>
                合格
              </button>
              <button type="button" onClick={() => enterReport(pending, false)}>
                不合格
              </button>
            </div>
          </li>
        ))}
      </ul>
      {entered !== null && (
        <p className="success">
          {entered.message}{' '}
          <button type="button" className="small" onClick={() => undo(entered)}>
            取り消す
          </button>
        </p>
      )}
    </>
  )
}
