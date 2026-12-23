/** Firestoreのエラーを、何をすればよいか分かる文にする */
import { ConflictError } from './plannerStore.ts'

const messages: Record<string, string> = {
  'permission-denied':
    'クラウドの記録を読み書きする許可がありません。Firestoreのルールを設定したか確かめてください（docs/setup.md のB）。',
  unavailable: 'クラウドにつながりませんでした。インターネットにつながっているか確かめてください。',
  'not-found': 'クラウドの保存場所（Firestoreのデータベース）が見つかりません。',
  'resource-exhausted':
    'クラウドの無料枠を使い切りました。日付が変わってから、もう一度試してください。',
}

export function describeStorageError(reason: unknown): Error {
  if (reason instanceof ConflictError) return reason
  const code =
    typeof reason === 'object' && reason !== null && 'code' in reason ? String(reason.code) : ''
  const known = messages[code.replace('firestore/', '')]
  if (known) return new Error(known, { cause: reason })
  return reason instanceof Error ? reason : new Error(String(reason))
}
