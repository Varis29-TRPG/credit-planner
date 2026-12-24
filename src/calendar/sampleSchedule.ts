/** テストで使う、架空の日程表。形だけ本物に合わせてあり、日付は作り物 */
import type { ExamSchedule } from '../domain/university.ts'

export const sampleSchedule: ExamSchedule = {
  fiscalYear: 2027,
  periods: [
    { label: '4月期', reportDeadline: '2027-03-01', application: { start: '2027-03-25', end: '2027-03-29' }, ticketIssue: '2027-04-06', exam: { start: '2027-04-15', end: '2027-04-21' }, resultRelease: '2027-05-17' },
    { label: '6月期', reportDeadline: '2027-05-03', application: { start: '2027-05-27', end: '2027-05-31' }, ticketIssue: '2027-06-08', exam: { start: '2027-06-17', end: '2027-06-23' }, resultRelease: '2027-07-12' },
    { label: '8月期', reportDeadline: '2027-07-01', application: { start: '2027-07-22', end: '2027-07-26' }, ticketIssue: '2027-08-03', exam: { start: '2027-08-12', end: '2027-08-18' }, resultRelease: '2027-09-06' },
    { label: '10月期', reportDeadline: '2027-08-26', application: { start: '2027-09-15', end: '2027-09-20' }, ticketIssue: '2027-09-28', exam: { start: '2027-10-07', end: '2027-10-13' }, resultRelease: '2027-11-01' },
    { label: '12月期', reportDeadline: '2027-10-21', application: { start: '2027-11-11', end: '2027-11-15' }, ticketIssue: '2027-11-23', exam: { start: '2027-12-02', end: '2027-12-08' }, resultRelease: '2028-01-11' },
    { label: '2月期', reportDeadline: '2027-12-09', application: { start: '2028-01-13', end: '2028-01-17' }, ticketIssue: '2028-01-25', exam: { start: '2028-02-03', end: '2028-02-09' }, resultRelease: '2028-02-28' },
  ],
}
