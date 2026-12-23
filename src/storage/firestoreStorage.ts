/** Firestoreの1つの文書に、記録をまとめて読み書きする */
import type { FirebaseApp } from 'firebase/app'
import {
  doc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type DocumentSnapshot,
} from 'firebase/firestore'
import type { RemoteDocument, RemoteStorage } from './cloudStore.ts'
import { describeStorageError } from './firestoreError.ts'
import { ConflictError } from './plannerStore.ts'

function toDocument(snapshot: DocumentSnapshot): RemoteDocument | null {
  if (!snapshot.exists()) return null
  const { json, revision } = snapshot.data()
  if (typeof json !== 'string' || typeof revision !== 'number') {
    throw new Error('クラウドの記録が、思っていた形ではありませんでした。')
  }
  return { json, revision }
}

export function createFirestoreStorage(app: FirebaseApp, uid: string): RemoteStorage {
  const database = getFirestore(app)
  // ルール（firestore.rules）で、この場所は本人だけが読み書きできる
  const reference = doc(database, 'users', uid, 'planner', 'current')
  return {
    async read() {
      try {
        return toDocument(await getDocFromServer(reference))
      } catch (reason) {
        throw describeStorageError(reason)
      }
    },
    async write(json, expected) {
      try {
        await runTransaction(database, async (transaction) => {
          const current = toDocument(await transaction.get(reference))
          if ((current?.revision ?? 0) !== expected) throw new ConflictError()
          transaction.set(reference, {
            json,
            revision: expected + 1,
            updatedAt: serverTimestamp(),
          })
        })
      } catch (reason) {
        throw describeStorageError(reason)
      }
    },
    watch: (onChange, onError) =>
      onSnapshot(
        reference,
        (snapshot) => {
          // 通信が切れている間の、手元だけの古い内容は使わない
          if (snapshot.metadata.fromCache) return
          try {
            onChange(toDocument(snapshot))
          } catch (reason) {
            onError(describeStorageError(reason))
          }
        },
        (reason) => onError(describeStorageError(reason)),
      ),
  }
}
