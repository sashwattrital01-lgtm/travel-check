export type Params = { start: string; end: string; policy: string; cohort: string; speed: number }
export type Metric = {
  total: number
  labels: number
  prompts: number
  hits: number
  rate: number | null
  precision: number | null
  recall: number | null
  recall_ci: number[] | null
}
export type Day = {
  date: string
  total: number
  labels: number
  hits: number
  prompts: number
  fast: number
}
export type Route = {
  id: number
  origin: string
  cc: string
  destination: string
  code: string
  lat: number
  lon: number
  x: number
  y: number
  km: number
  count: number
}
type Period = [string, string, string, number, number, number, number]
export type Meta = {
  start: string
  end: string
  train: Period
  test: Period
  groups: { name: string; total: number; labels: number; risk: number; lift: number; active: boolean }[]
  policies: Record<string, string>
  cohorts: Record<string, string>
  prior: number
  multiple: number
  source: Record<string, number>
  version: string
}
export type Result = {
  settings: Params
  metrics: Metric
  policies: Record<string, Metric>
  daily: Day[]
  coverage: Record<string, number>
  excluded: Record<string, number>
  routes: Route[]
  segments: (Metric & { name: string })[]
}
export const number = (v: number) => v.toLocaleString('en-US')
export const pct = (x: number | null, n = 2) => (x === null ? '—' : (100 * x).toFixed(n) + '%')
export const stamp = (d: string) => Date.parse(d + 'T00:00:00Z')
export const fmt = (d: string, year = false) =>
  new Date(stamp(d)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: year ? 'numeric' : undefined,
    timeZone: 'UTC',
  })
export const plus = (d: string, i: number) => new Date(stamp(d) + i * 86400000).toISOString().slice(0, 10)
export const days = (a: string, b: string) => (stamp(b) - stamp(a)) / 86400000
export const defaults = (m: Meta): Params => ({
  start: m.start,
  end: m.end,
  speed: 900,
  policy: 'adaptive',
  cohort: 'all',
})
export const qs = (p: Params) => new URLSearchParams({ ...p, speed: String(p.speed) }).toString()
export async function get<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + url, { signal })
  if (!response.ok) throw new Error('Could not retrieve the replay.')
  return response.json()
}
