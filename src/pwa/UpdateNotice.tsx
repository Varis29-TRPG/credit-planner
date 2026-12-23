export function UpdateNotice({
  onUpdate,
  onLater,
}: {
  onUpdate: () => void
  onLater: () => void
}) {
  return (
    <div role="status" className="notice update">
      <p>アプリの新しい版があります。入力の途中なら、保存してから更新してください。</p>
      <div className="actions">
        <button type="button" className="primary" onClick={onUpdate}>
          更新する
        </button>
        <button type="button" onClick={onLater}>
          あとで
        </button>
      </div>
    </div>
  )
}
