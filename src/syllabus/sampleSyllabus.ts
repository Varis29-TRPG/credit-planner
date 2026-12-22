import type { SyllabusEntry } from '../domain/university.ts'

/** テスト用の架空のシラバス。科目名も教材も、すべて作り物 */
export const sampleSyllabus: SyllabusEntry[] = [
  {
    fiscalYear: 2026,
    code: 'ZB01',
    name: '架空の経営入門',
    credits: 4,
    textbook: { title: '架空の経営の本', author: '架空 太郎', publisher: '架空出版' },
    readingSteps: [],
    reportFormats: { basic: 'multipleChoice', advanced: 'essay' },
    category: 'specialized',
    yearLevel: 2,
    courses: [],
    routes: ['reportAndExam', 'online'],
  },
  {
    fiscalYear: 2026,
    code: 'ZB02',
    name: '架空の会計学',
    credits: 2,
    textbook: { title: '架空の会計の本', author: '', publisher: '架空出版' },
    readingSteps: ['プロローグ・1章', '2・3章'],
    reportFormats: { basic: 'essay', advanced: null },
    category: 'specialized',
    yearLevel: 2,
    courses: [],
    routes: ['reportAndExam'],
  },
  {
    fiscalYear: 2026,
    code: 'ZB03',
    name: '架空の統計入門',
    credits: 2,
    textbook: { title: '架空の統計の本', author: '架空 花子', publisher: '架空出版' },
    readingSteps: ['第1章', '第2章', '第3章'],
    reportFormats: { basic: 'multipleChoice', advanced: null },
    category: 'specialized',
    yearLevel: 2,
    courses: [],
    routes: ['reportAndExam', 'inet'],
  },
]
