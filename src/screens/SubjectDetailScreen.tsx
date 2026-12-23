/** 科目の詳細（仕様書 S-03）：1科目のすべてを見て、直す */
import { fiscalYearOf, todayInJapan } from '../domain/date.ts'
import { formatPeriodId } from '../domain/period.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import {
  examStatusLabels,
  gradeLabels,
  reportStatusLabels,
  reportTypeLabels,
  schoolingStatusLabels,
  subjectStatusLabels,
  submitMethodLabels,
  type Report,
  type Subject,
} from '../domain/records.ts'
import {
  findCurrentExamResult,
  findPastExams,
  isFinishedSubject,
  setExamPeriod,
  setExamResult,
  setSubjectStatus,
  undoExamResult,
  updateReport,
  updateSubject,
} from '../domain/subjectEdit.ts'
import { findActiveSchooling, isActiveSchooling } from '../domain/schoolings.ts'
import { isCompletedIn } from '../domain/subjectSummary.ts'
import {
  creditLabels,
  type Credits,
  reportFormatLabels,
  subjectCategoryLabels,
  type SyllabusEntry,
} from '../domain/university.ts'
import { isExamApplied, setExamApplied } from '../plan/procedures.ts'
import { findWarnings } from '../plan/warnings.ts'
import { removeSchooling, schoolingRoutesOf } from '../schooling/registerSchooling.ts'
import {
  declareAbsence,
  recordSchoolingResult,
  undoSchoolingResult,
} from '../schooling/schoolingResult.ts'
import { applySyllabus, findSyllabusEntry } from '../syllabus/studyTasks.ts'
import { ArrivalFields, DateField, SelectField, TextField } from './fields.tsx'
import { ExamPeriodSection } from './ExamPeriodSection.tsx'
import { ProcedureList } from './ProcedureList.tsx'
import { describeSchooling } from './schoolingText.ts'
import { TaskList } from './TaskList.tsx'
import { WarningList } from './WarningList.tsx'

interface Props {
  data: PlannerData
  subject: Subject
  onChange: (data: PlannerData) => void
  onBack: () => void
  /** スクーリングの登録画面を開く */
  onOpenSchooling: () => void
}

type SectionProps = Omit<Props, 'onBack' | 'onOpenSchooling'>

export function SubjectDetailScreen(allProps: Props) {
  const { data, subject, onChange, onBack, onOpenSchooling } = allProps
  const entry = findSyllabusEntry(data, subject.code)
  const props = { data, subject, onChange }
  const warnings = findWarnings(data, todayInJapan()).filter(
    ({ subjectCode }) => subjectCode === subject.code,
  )
  return (
    <section>
      <div className="band">
        <button type="button" className="back" onClick={onBack}>
          ← 科目一覧に戻る
        </button>
        <h2>{subject.name ?? subject.shortName}</h2>
      </div>
      <WarningList warnings={warnings} />
      <BasicInfo {...props} entry={entry} />
      {!isFinishedSubject(subject) && <RouteSection {...props} entry={entry} onOpenSchooling={onOpenSchooling} />}
      <ResultSection {...props} />
      <TaskList {...props} />
      <ProcedureList data={data} onChange={onChange} subjectCode={subject.code} />
      <EditSection {...props} />
    </section>
  )
}

function BasicInfo({ data, subject, onChange, entry }: SectionProps & { entry?: SyllabusEntry }) {
  const isFinished = isFinishedSubject(subject)
  const textbook = entry?.textbook
  const facts: [string, string][] = [
    ['科目コード', subject.code],
    ['単位数', `${subject.credits}単位`],
    ['区分', subjectCategoryLabels[subject.category]],
    [
      '教材',
      textbook
        ? [`『${textbook.title}』`, textbook.author, textbook.publisher].filter(Boolean).join('、')
        : 'シラバスのデータがありません',
    ],
  ]
  if (subject.grade !== null) facts.push(['評価', gradeLabels[subject.grade]])
  if (!isFinished) {
    facts.push([
      '受けられる最初の試験期',
      subject.earliestExamPeriod ? formatPeriodId(subject.earliestExamPeriod) : '制限なし',
    ])
    if (subject.availableFrom) facts.push(['学習を始められる日', subject.availableFrom])
  }
  return (
    <>
      {!isFinished && subject.abolishDate && (
        <p className="alert">
          この科目は {subject.abolishDate} で廃止される予定です。それまでに修得する必要があります。
        </p>
      )}
      {!isFinished && subject.textbookDeadline && (
        <p className="alert">
          手元のテキストで試験やリポートに対応するのは {subject.textbookDeadline} までです。
        </p>
      )}
      <dl className="facts">
        {facts.map(([label, value]) => (
          <div key={label} style={{ display: 'contents' }}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="row">
        <SelectField
          label="今の状態"
          labels={subjectStatusLabels}
          value={subject.statusFixed ? subject.status : null}
          emptyLabel={`アプリに任せる${subject.statusFixed ? '' : `（今は「${subjectStatusLabels[subject.status]}」）`}`}
          onChange={(status) => onChange(setSubjectStatus(data, subject.code, status))}
        />
        {subject.statusFixed && <span className="tag">自分で決めた状態</span>}
      </div>
    </>
  )
}

interface RouteSectionProps extends SectionProps {
  entry?: SyllabusEntry
  onOpenSchooling: () => void
}

function RouteSection({ data, subject, onChange, entry, onOpenSchooling }: RouteSectionProps) {
  const schooling = findActiveSchooling(data, subject.code)
  const canTakeSchooling = schoolingRoutesOf(entry).length > 0
  const choose = (isFixed: boolean) => {
    // 取り方をアプリに任せるなら、自分で決めた試験期も外す
    const base = isFixed ? data : setExamPeriod(data, subject.code, null)
    onChange(
      applySyllabus(
        updateSubject(base, subject.code, {
          route: isFixed ? 'reportAndExam' : 'undecided',
          routeFixed: isFixed,
        }),
      ),
    )
  }
  if (schooling) {
    return (
      <>
        <h3>取り方：スクーリング</h3>
        <p>
          {describeSchooling(schooling)}{' '}
          <span className="tag">{schoolingStatusLabels[schooling.status]}</span>
        </p>
        <div className="row">
          <button type="button" onClick={onOpenSchooling}>
            日程や申込の状況を直す
          </button>
          <button type="button" onClick={() => onChange(removeSchooling(data, subject.code))}>
            登録を取り消す
          </button>
          {schooling.type !== 'inet' && schooling.status === 'applied' && (
            <button
              type="button"
              onClick={() =>
                onChange(declareAbsence(data, schooling.id, !schooling.absenceDeclared))
              }
            >
              {schooling.absenceDeclared ? 'やっぱり出られる' : '出られなくなった'}
            </button>
          )}
        </div>
        {(schooling.status === 'attended' || schooling.status === 'awaitingResult') && (
          <div className="row">
            結果が分かったら：
            <button
              type="button"
              onClick={() => onChange(recordSchoolingResult(data, schooling.id, 'passed'))}
            >
              合格
            </button>
            <button
              type="button"
              onClick={() => onChange(recordSchoolingResult(data, schooling.id, 'failed'))}
            >
              不合格
            </button>
          </div>
        )}
        <p className="note">取り消すと、アプリが試験で取る計画に戻します。</p>
      </>
    )
  }
  return (
    <>
      <h3>取り方</h3>
      <div className="row">
        <label>
          <input type="radio" checked={!subject.routeFixed} onChange={() => choose(false)} />
          アプリに任せる
        </label>
        <label>
          <input
            type="radio"
            checked={subject.routeFixed && subject.route === 'reportAndExam'}
            onChange={() => choose(true)}
          />
          リポートと試験で取る
        </label>
        {canTakeSchooling && (
          <button type="button" onClick={onOpenSchooling}>
            スクーリングで取る
          </button>
        )}
      </div>
      <ExamPeriodSection data={data} subject={subject} onChange={onChange} />
    </>
  )
}

const examResultLabels = {
  passed: examStatusLabels.passed,
  failed: examStatusLabels.failed,
  absent: examStatusLabels.absent,
}

function ResultSection({ data, subject, onChange }: SectionProps) {
  const hasSchooling = findActiveSchooling(data, subject.code) !== undefined
  const reports = data.reports.filter((report) => {
    if (report.subjectCode !== subject.code) return false
    // スクーリングで取るなら、4単位科目の基本リポートのほかは出さなくてよい
    const isNeeded = !hasSchooling || (subject.credits === 4 && report.type === 'basic')
    return isNeeded || report.status !== 'notSubmitted'
  })
  const pastExams = findPastExams(data, subject.code)
  const pastSchoolings = data.schoolings.filter(
    (schooling) => schooling.subjectCode === subject.code && !isActiveSchooling(schooling),
  )
  const isApplied = isExamApplied(data, subject)
  const pastCount = pastExams.length + pastSchoolings.length
  if (hasSchooling && reports.length === 0 && pastCount === 0) return null
  return (
    <>
      <h3>リポートと試験の状況</h3>
      {reports.map((report) => (
        <ReportFields
          key={report.id}
          report={report}
          onEdit={(changes) => onChange(updateReport(data, report.id, changes))}
        />
      ))}
      {isApplied !== null && (
        <label className="check">
          <input
            type="checkbox"
            checked={isApplied}
            onChange={(event) => onChange(setExamApplied(data, subject, event.target.checked))}
          />
          試験に申し込んだ（{subject.plannedPeriod && formatPeriodId(subject.plannedPeriod)}）
        </label>
      )}
      {!hasSchooling && (
        <div className="fields">
          <SelectField
            label={`試験の結果${subject.plannedPeriod ? `（${formatPeriodId(subject.plannedPeriod)}）` : ''}`}
            labels={examResultLabels}
            value={findCurrentExamResult(data, subject.code)}
            emptyLabel="まだない"
            onChange={(result) => onChange(setExamResult(data, subject.code, result))}
          />
        </div>
      )}
      {pastSchoolings.map((schooling) => (
        <p key={schooling.id} className="note">
          スクーリング：{describeSchooling(schooling)} {schoolingStatusLabels[schooling.status]}{' '}
          {!hasSchooling && (
            <button
              type="button"
              className="small"
              onClick={() =>
                onChange(
                  undoSchoolingResult(
                    data,
                    schooling.id,
                    schooling.status === 'absent' ? 'applied' : 'awaitingResult',
                  ),
                )
              }
            >
              この結果を取り消す
            </button>
          )}
        </p>
      ))}
      {pastExams.map((exam) => (
        <p key={exam.id} className="note">
          前の試験：{exam.period ? formatPeriodId(exam.period) : '時期は不明'}{' '}
          {examStatusLabels[exam.status]}{' '}
          {exam.period && (
            <button
              type="button"
              className="small"
              onClick={() =>
                onChange(
                  undoExamResult(data, {
                    code: subject.code,
                    period: exam.period,
                    periodFixed: true,
                    examStatus: 'applied',
                    taskStatus: 'done',
                  }),
                )
              }
            >
              この結果を取り消す
            </button>
          )}
        </p>
      ))}
    </>
  )
}

interface ReportFieldsProps {
  report: Report
  onEdit: (changes: Partial<Report>) => void
}

function ReportFields({ report, onEdit }: ReportFieldsProps) {
  const format = report.format === null ? '形式は不明' : reportFormatLabels[report.format]
  const isWaitingToSend = report.status === 'notSubmitted' && report.submitMethod !== 'web'
  return (
    <fieldset className="card">
      <legend>
        {reportTypeLabels[report.type]}リポート（{format}）
      </legend>
      <div className="fields">
        <SelectField
          label="状態"
          labels={reportStatusLabels}
          value={report.status}
          isRequired
          onChange={(status) => status && onEdit({ status })}
        />
        <SelectField
          label="提出方法"
          labels={submitMethodLabels}
          value={report.submitMethod}
          isRequired
          onChange={(submitMethod) => submitMethod && onEdit({ submitMethod })}
        />
        {report.status !== 'notSubmitted' && (
          <DateField
            label="提出日"
            value={report.submittedDate}
            onChange={(submittedDate) => onEdit({ submittedDate })}
          />
        )}
        {report.status === 'passed' && (
          <DateField
            label="合格日"
            value={report.passedDate}
            onChange={(passedDate) => onEdit({ passedDate })}
          />
        )}
      </div>
      {isWaitingToSend && (
        <p className="note">
          Web以外で出すときは、書き終えると「残っている手続き」に出ます。送ったら「済み」を押してください。
        </p>
      )}
    </fieldset>
  )
}

const completionLabels = { inYear: '今年度', earlier: '今年度より前' }

function EditSection({ data, subject, onChange }: SectionProps) {
  const fiscalYear = fiscalYearOf(todayInJapan())
  const edit = (changes: Parameters<typeof updateSubject>[2]) =>
    onChange(updateSubject(data, subject.code, changes))
  const { arrival, earliestExamPeriod, availableFrom } = subject
  const completedThisYear = isCompletedIn(subject, data, fiscalYear)
  return (
    <details className="group">
      <summary>内容を直す</summary>
      <div className="fields">
        <TextField
          label="正式な科目名"
          value={subject.name ?? ''}
          onSave={(name) => edit({ name: name || null })}
        />
        <SelectField
          label="単位数"
          labels={creditLabels}
          value={subject.credits}
          isRequired
          onChange={(credits) => credits && edit({ credits: Number(credits) as Credits })}
        />
        <SelectField
          label="区分"
          labels={subjectCategoryLabels}
          value={subject.category}
          isRequired
          onChange={(category) => category && edit({ category })}
        />
        <SelectField
          label="評価"
          labels={gradeLabels}
          value={subject.grade}
          onChange={(grade) => edit({ grade })}
        />
        <DateField
          label="廃止予定日"
          value={subject.abolishDate}
          onChange={(abolishDate) => edit({ abolishDate })}
        />
        <TextField
          label="手元のテキストの版"
          value={subject.textbookEdition ?? ''}
          onSave={(edition) => edit({ textbookEdition: edition || null })}
        />
        <DateField
          label="テキストの対応期限"
          value={subject.textbookDeadline}
          onChange={(textbookDeadline) => edit({ textbookDeadline })}
        />
        {isFinishedSubject(subject) && subject.completedDate === null && (
          <SelectField
            label="修得した時期"
            labels={completionLabels}
            value={completedThisYear === null ? null : completedThisYear ? 'inYear' : 'earlier'}
            emptyLabel="分からない"
            onChange={(value) =>
              edit({ completionMark: value && { fiscalYear, isInYear: value === 'inYear' } })
            }
          />
        )}
      </div>
      {!isFinishedSubject(subject) && (
        <ArrivalFields choice={{ arrival, earliestExamPeriod, availableFrom }} onChange={edit} />
      )}
    </details>
  )
}
