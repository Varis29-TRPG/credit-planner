/** 成績の取り込み（仕様書 S-06）：貼り付け → 確認 → 登録 */
import { useState, type ClipboardEvent } from 'react'
import type { PlannerData } from '../domain/plannerData.ts'
import { subjectStatusLabels, type SubjectStatus } from '../domain/records.ts'
import type { GradeRecord } from '../gradeImport/parseGradePage.ts'
import { readGradePage } from '../gradeImport/readGradePage.ts'
import { ImportReview } from './ImportReview.tsx'
import { NewYearSection } from './NewYearSection.tsx'
import { SyllabusSection } from './SyllabusSection.tsx'

interface Props {
  data: PlannerData
  onSave: (data: PlannerData) => Promise<void>
  /** 架空の成績ページ。デモのときだけ渡す */
  sampleGradePage?: string
}

interface Parsed {
  records: GradeRecord[]
  issues: string[]
}

export function ImportScreen({ data, onSave, sampleGradePage }: Props) {
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [registered, setRegistered] = useState(false)

  const readPage = (html: string) => {
    setRegistered(false)
    const result = readGradePage(html)
    setError(result.ok ? null : result.message)
    setParsed(result.ok ? result : null)
  }
  const handlePaste = (event: ClipboardEvent) => {
    event.preventDefault()
    readPage(event.clipboardData.getData('text/html'))
  }

  const handleRegister = async (next: PlannerData) => {
    await onSave(next)
    setParsed(null)
    setRegistered(true)
  }

  return (
    <>
      <section>
        <div className="band">
          <h2>成績の取り込み</h2>
        </div>
        {parsed === null ? (
          <>
            {registered && <p className="success">登録しました。</p>}
            <RegisteredSummary data={data} />
            <ol>
              <li>自分でiNetCampusを開き、成績閲覧ページを表示する</li>
              <li>表の見出しの行から一番下の科目までを選んで、コピーする（Ctrl＋C）</li>
              <li>下の欄を押して、貼り付ける（Ctrl＋V）</li>
            </ol>
            <textarea
              className="paste-area"
              aria-label="成績ページの貼り付け欄"
              placeholder="ここに貼り付ける"
              value=""
              onChange={() => setError('文字の入力では登録できません。表をコピーして貼り付けてください。')}
              onPaste={handlePaste}
            />
            {sampleGradePage !== undefined && (
              <button type="button" onClick={() => readPage(sampleGradePage)}>
                見本の成績ページを読み込む
              </button>
            )}
            {error !== null && (
              <p role="alert" className="alert">
                {error}
              </p>
            )}
            <p className="note">
              このアプリは大学のサイトに接続しません。読み取るのは、ここに貼り付けた内容だけです。
            </p>
          </>
        ) : (
          <ImportReview
            data={data}
            initialRecords={parsed.records}
            pageIssues={parsed.issues}
            onCancel={() => setParsed(null)}
            onRegister={handleRegister}
          />
        )}
      </section>
      {parsed === null && (
        <>
          <SyllabusSection data={data} onSave={onSave} />
          <NewYearSection data={data} onSave={onSave} />
        </>
      )}
    </>
  )
}

function RegisteredSummary({ data }: { data: PlannerData }) {
  if (data.subjects.length === 0) return <p>まだ科目が登録されていません。</p>
  const statuses = Object.keys(subjectStatusLabels) as SubjectStatus[]
  const counts = statuses
    .map((status) => ({ status, count: data.subjects.filter((s) => s.status === status).length }))
    .filter(({ count }) => count > 0)
  return (
    <p>
      登録済み：{data.subjects.length}科目（
      {counts.map(({ status, count }) => `${subjectStatusLabels[status]} ${count}`).join('、')}）
    </p>
  )
}
