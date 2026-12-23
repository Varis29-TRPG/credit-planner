/** クラウドに保存する（F-14）。Firestoreとのやりとりは remote に任せ、ここでは順番と食い違いを扱う */
import { emptyPlannerData, type PlannerData } from '../domain/plannerData.ts'
import { readPlannerText, writePlannerText } from './plannerText.ts'
import type { PlannerStore } from './plannerStore.ts'

/** クラウドに置く1つの文書 */
export interface RemoteDocument {
  json: string
  /** 保存するたびに1つ増える番号。ほかの端末が先に変えたかを見分ける */
  revision: number
}

export interface RemoteStorage {
  /** まだ保存していなければ null */
  read(): Promise<RemoteDocument | null>
  /** 今の番号が expected のときだけ書く。違っていたら ConflictError */
  write(json: string, expected: number): Promise<void>
  watch(onChange: (document: RemoteDocument | null) => void, onError: (error: Error) => void): () => void
}

/** Firestoreの1つの文書に入る大きさは1MiBまでなので、少し手前で止める */
export const maxBytes = 1_000_000

export function createCloudStore(remote: RemoteStorage): PlannerStore {
  /** この端末が知っている、一番新しい番号 */
  let revision = 0
  /** 保存を1つずつ順番に行うための列。同時に送ると、自分どうしで食い違ってしまう */
  let queue: Promise<unknown> = Promise.resolve()
  let pendingCount = 0
  /** 保存中に届いた、ほかの端末での変更 */
  let arrived: RemoteDocument | null = null
  let notify: ((document: RemoteDocument) => void) | null = null

  /** 保存が全部終わっていて、知らない変更が届いていれば知らせる */
  const deliver = () => {
    if (pendingCount > 0 || !arrived || arrived.revision <= revision) return
    const next = arrived
    arrived = null
    revision = next.revision
    notify?.(next)
  }

  const write = async (json: string) => {
    const expected = revision
    await remote.write(json, expected)
    revision = expected + 1
  }

  return {
    async load() {
      const document = await remote.read()
      revision = document?.revision ?? 0
      return document ? readPlannerText(document.json) : emptyPlannerData
    },
    save(data: PlannerData) {
      const json = writePlannerText(data)
      if (new TextEncoder().encode(json).length > maxBytes) {
        return Promise.reject(
          new Error('記録が大きくなりすぎて、クラウドに保存できません。古い記録を減らす必要があります。'),
        )
      }
      pendingCount++
      const result = queue.then(() => write(json))
      queue = result
        .catch(() => undefined)
        .then(() => {
          pendingCount--
          deliver()
        })
      return result
    },
    subscribe(onChange, onError) {
      notify = ({ json }) => {
        try {
          onChange(readPlannerText(json))
        } catch (reason) {
          onError(reason instanceof Error ? reason : new Error(String(reason)))
        }
      }
      const stop = remote.watch((document) => {
        if (document && document.revision > (arrived?.revision ?? 0)) arrived = document
        deliver()
      }, onError)
      return () => {
        notify = null
        stop()
      }
    },
  }
}
