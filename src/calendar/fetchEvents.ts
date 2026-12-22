/** Google Calendar APIから、大学の公開カレンダーの予定を取ってくる */
import type { DateString } from '../domain/date.ts'
import type { GoogleEvent } from './parseEvents.ts'

/** 大学が公開している「科目修得試験」のカレンダー */
export const examCalendarId = 'j10n38377tbbmt0ga0htbaojk4@group.calendar.google.com'

interface EventsPage {
  items: GoogleEvent[]
  nextPageToken?: string
}

function describeFailure(status: number): string {
  if (status === 400) return 'APIキーが正しくないようです。.env.local のキーを確かめてください。'
  if (status === 403) {
    return 'APIキーでの読み取りが許可されていません。Calendar APIが有効か、キーの制限にこのアプリのアドレスが入っているかを確かめてください。'
  }
  if (status === 404) return '大学のカレンダーが見つかりません。場所が変わった可能性があります。'
  if (status === 429) return '読み取りの回数が多すぎます。しばらく待ってから、もう一度試してください。'
  return 'Googleのカレンダーから読み取れませんでした。時間をおいて、もう一度試してください。'
}

async function fetchPage(url: URL, fetcher: typeof fetch): Promise<EventsPage> {
  let response: Response
  try {
    response = await fetcher(url)
  } catch {
    throw new Error('通信できませんでした。インターネットにつながっているか確かめてください。')
  }
  // キーが漏れないように、エラーの文にはアドレスを入れない
  if (!response.ok) throw new Error(`${describeFailure(response.status)}（番号：${response.status}）`)
  const page = (await response.json()) as Partial<EventsPage>
  if (!Array.isArray(page.items)) throw new Error('カレンダーの内容が、思っていた形ではありませんでした。')
  return { items: page.items, nextPageToken: page.nextPageToken }
}

export async function fetchCalendarEvents(
  calendarId: string,
  apiKey: string | undefined,
  from: DateString,
  fetcher: typeof fetch = (...args) => fetch(...args),
): Promise<GoogleEvent[]> {
  if (!apiKey) {
    throw new Error('APIキーがまだ設定されていません。docs/setup.md の手順で設定してください。')
  }
  const events: GoogleEvent[] = []
  let pageToken: string | undefined
  do {
    const url = new URL(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
    )
    url.searchParams.set('key', apiKey)
    url.searchParams.set('timeMin', `${from}T00:00:00+09:00`)
    // 繰り返しの予定も、1回ずつの予定として受け取る
    url.searchParams.set('singleEvents', 'true')
    url.searchParams.set('maxResults', '2500')
    if (pageToken) url.searchParams.set('pageToken', pageToken)
    const page = await fetchPage(url, fetcher)
    events.push(...page.items)
    pageToken = page.nextPageToken
  } while (pageToken)
  return events
}
