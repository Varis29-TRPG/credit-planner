/** デモの架空のシラバス。科目名・教材・著者は、すべて作り物 */
import type { SyllabusEntry } from '../domain/university.ts'

type Draft = Pick<SyllabusEntry, 'code' | 'name' | 'credits'> &
  Partial<Pick<SyllabusEntry, 'category' | 'readingSteps' | 'reportFormats' | 'routes' | 'courses'>>

const current: Draft[] = [
  { code: 'ZZ01', name: '伝わる文章のつくり方', credits: 2, category: 'basic' },
  { code: 'ZZ02', name: 'ゼロからの英会話ノート', credits: 1, category: 'basic', routes: ['online'] },
  { code: 'ZZ03', name: '数字に強くなる会計', credits: 2 },
  { code: 'ZZ04', name: '身近な例で学ぶ経済', credits: 4, reportFormats: { basic: 'multipleChoice', advanced: 'essay' } },
  { code: 'ZZ05', name: 'データで読む社会', credits: 2, readingSteps: ['1・2章', '3・4章', '5章'] },
  { code: 'ZZ06', name: 'チームで働く心理学', credits: 2, readingSteps: ['1・2章', '3・4章', '5・6章'] },
  {
    code: 'ZZ07',
    name: '売れる商品の企画術',
    credits: 4,
    readingSteps: ['1〜3章', '4〜6章', '7〜9章', '10〜12章'],
    reportFormats: { basic: 'multipleChoice', advanced: 'essay' },
  },
  { code: 'ZZ08', name: 'くらしの中の契約と法律', credits: 2, readingSteps: ['1・2章', '3章', '4・5章', '6章'] },
  { code: 'ZZ09', name: '世界の食文化めぐり', credits: 2, category: 'basic', routes: ['reportAndExam', 'online', 'onCampus'] },
  { code: 'ZZ10', name: '情報を守るしくみ', credits: 2, readingSteps: ['1〜3章', '4〜6章', '7・8章'], routes: ['reportAndExam', 'inet'] },
  { code: 'ZZ11', name: '環境とまちのデザイン', credits: 2, readingSteps: ['1・2章', '3・4章', '5・6章'] },
]
const nextYear: Draft[] = [
  { code: 'ZZ21', name: '小さな会社のはじめ方', credits: 2 },
  { code: 'ZZ22', name: '人が動くプレゼンの科学', credits: 2, category: 'basic' },
  { code: 'ZZ23', name: 'アプリで解く地域の課題', credits: 4, reportFormats: { basic: 'essay', advanced: 'essay' }, courses: ['デジタルコース'] },
]

const toEntry = (draft: Draft, fiscalYear: number, yearLevel: number): SyllabusEntry => ({
  category: 'specialized',
  readingSteps: [],
  reportFormats: { basic: 'multipleChoice', advanced: null },
  routes: ['reportAndExam'],
  courses: [],
  ...draft,
  fiscalYear,
  yearLevel,
  textbook: { title: `${draft.name}（見本の教科書）`, author: '見本 太郎', publisher: '見本出版' },
})

export const demoCourses = ['ビジネスコース', 'デジタルコース']

/** 今の科目と、新年度に届く科目 */
export const createDemoSyllabus = (
  fiscalYear: number,
  next: { fiscalYear: number; yearLevel: number },
): SyllabusEntry[] => [
  ...current.map((draft) => toEntry(draft, fiscalYear, 2)),
  ...nextYear.map((draft) => toEntry(draft, next.fiscalYear, next.yearLevel)),
]
