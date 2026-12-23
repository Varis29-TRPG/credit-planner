/** 画面のファイルを端末に保存する仕組みを動かし、新しい版があれば知らせる（docs/spec.md の3.18） */
import { useRef } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { checkOnReturn } from './checkOnReturn.ts'
import { switchVersion } from './switchVersion.ts'
import { UpdateNotice } from './UpdateNotice.tsx'

export function AppUpdate() {
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined)
  const {
    needRefresh: [hasUpdate, setHasUpdate],
  } = useRegisterSW({
    onRegisteredSW(_url, registered) {
      registration.current = registered
      if (registered) checkOnReturn(document, () => registered.update())
    },
    // 別のタブで更新したときに、このタブまで勝手に読み込み直さない（入力の途中かもしれない）
    onNeedReload: () => undefined,
    // 保存できなくても、アプリはふつうに使える。電波がないときに開けないだけなので、画面では知らせない
    onRegisterError(reason) {
      console.error('画面のファイルを端末に保存できませんでした。', reason)
    },
  })
  if (!hasUpdate) return null
  return (
    <UpdateNotice
      onUpdate={() => switchVersion(registration.current?.waiting, () => window.location.reload())}
      onLater={() => setHasUpdate(false)}
    />
  )
}
