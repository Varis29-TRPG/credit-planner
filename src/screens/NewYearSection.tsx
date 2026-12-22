/** 新年度の科目の登録（仕様書 S-06、F-26） */
import { useState } from 'react'
import { fiscalYearOf, todayInJapan } from '../domain/date.ts'
import { errorText } from '../domain/errorText.ts'
import type { PlannerData } from '../domain/plannerData.ts'
import {
  findCandidates,
  findCourses,
  newFiscalYear,
  registerCandidates,
  yearLevelIn,
} from '../syllabus/newYearSubjects.ts'
import { SelectField } from './fields.tsx'

interface Props {
  data: PlannerData
  onSave: (data: PlannerData) => Promise<void>
}

const yearLevelLabels = { 1: '1年次', 2: '2年次', 3: '3年次', 4: '4年次' }

export function NewYearSection({ data, onSave }: Props) {
  const [excluded, setExcluded] = useState<string[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const today = todayInJapan()
  const thisYear = fiscalYearOf(today)
  const newYear = newFiscalYear(today)
  const { enrollment } = data
  const { syllabusYear, canRegister, entries } = findCandidates(data, newYear)
  const chosen = entries.filter((entry) => !excluded.includes(entry.code))
  const courses = Object.fromEntries(findCourses(data).map((course) => [course, course]))

  const save = async (next: PlannerData, doneMessage: string | null) => {
    try {
      await onSave(next)
      setError(null)
      setMessage(doneMessage)
    } catch (reason) {
      setError(errorText(reason))
    }
  }
  const register = () => {
    const codes = chosen.map((entry) => entry.code)
    // 登録できない理由があれば、保存せずに知らせる
    try {
      void save(registerCandidates(data, codes, newYear), `${codes.length}科目を登録しました。`)
    } catch (reason) {
      setError(errorText(reason))
    }
  }
  return (
    <section>
      <h2>新年度（{newYear}年度）の科目</h2>
      <div className="fields">
        <SelectField
          label={`今（${thisYear}年度）の学年`}
          labels={yearLevelLabels}
          value={enrollment && (yearLevelIn(enrollment, thisYear) as keyof typeof yearLevelLabels)}
          emptyLabel="選んでください"
          onChange={(level) =>
            void save(
              {
                ...data,
                enrollment: level && {
                  fiscalYear: thisYear,
                  yearLevel: Number(level),
                  course: enrollment?.course ?? null,
                },
              },
              null,
            )
          }
        />
        {enrollment && (
          <SelectField
            label="コース"
            labels={courses}
            value={enrollment.course}
            emptyLabel="未定"
            onChange={(course) => void save({ ...data, enrollment: { ...enrollment, course } }, null)}
          />
        )}
      </div>
      {error !== null && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {message !== null && <p className="success">{message}</p>}
      {enrollment === null && <p>学年を選ぶと、新年度に届きそうな科目を並べます。</p>}
      {enrollment !== null && syllabusYear === null && (
        <p>シラバスのデータを読み込むと、新年度に届きそうな科目を並べます。</p>
      )}
      {enrollment !== null && syllabusYear !== null && (
        <>
          <h3>
            {yearLevelIn(enrollment, newYear)}年次に届きそうな科目（{entries.length}科目・
            {entries.reduce((sum, entry) => sum + entry.credits, 0)}単位）
          </h3>
          {!canRegister && (
            <p className="notice">
              {newYear}年度のシラバスのデータがまだないので、{syllabusYear}
              年度のシラバスによる見込みです。科目や教材が変わることがあるため、登録は{newYear}
              年度のデータを読み込んでからできます。
            </p>
          )}
          {enrollment.course === null && (
            <p className="note">コースが未定なので、全員に共通の科目だけを並べています。</p>
          )}
          {entries.length === 0 && <p>まだ登録していない科目はありません。</p>}
          <ul className="cards">
            {entries.map((entry) => (
              <li key={entry.code} className="card">
                <label>
                  {canRegister && (
                    <input
                      type="checkbox"
                      checked={!excluded.includes(entry.code)}
                      onChange={(event) => {
                        const { checked } = event.target
                        setExcluded((codes) =>
                          checked
                            ? codes.filter((code) => code !== entry.code)
                            : [...codes, entry.code],
                        )
                      }}
                    />
                  )}
                  <strong>{entry.name}</strong>
                </label>
                <p className="note">
                  {entry.code}／{entry.credits}単位／教材：『{entry.textbook.title}』
                </p>
              </li>
            ))}
          </ul>
          {canRegister && entries.length > 0 && (
            <button
              type="button"
              className="primary"
              disabled={chosen.length === 0}
              onClick={register}
            >
              チェックした{chosen.length}科目を登録する
            </button>
          )}
        </>
      )}
    </section>
  )
}
