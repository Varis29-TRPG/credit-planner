/** 警告の表示（仕様書 S-01、3.7） */
import type { Warning } from '../plan/warnings.ts'

interface Props {
  warnings: Warning[]
  /** 科目の警告を押したときの動き。なければ文字だけ出す */
  onSelect?: (code: string) => void
}

export function WarningList({ warnings, onSelect }: Props) {
  const urgent = warnings.filter(({ level }) => level === 'urgent')
  const info = warnings.filter(({ level }) => level === 'info')
  const renderItems = (items: Warning[]) => (
    <ul>
      {items.map(({ subjectCode, message }) => (
        <li key={message}>
          {message}{' '}
          {subjectCode !== null && onSelect && (
            <button type="button" className="link" onClick={() => onSelect(subjectCode)}>
              科目を見る
            </button>
          )}
        </li>
      ))}
    </ul>
  )
  return (
    <>
      {urgent.length > 0 && (
        <div role="alert" className="alert">
          {renderItems(urgent)}
        </div>
      )}
      {info.length > 0 && (
        <details className="note">
          <summary>お知らせ（{info.length}件）</summary>
          {renderItems(info)}
        </details>
      )}
    </>
  )
}
