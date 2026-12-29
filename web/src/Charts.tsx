import { useId, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, MapPinOff, ArrowUpRight } from 'lucide-react'
import { geoAzimuthalEqualArea } from 'd3-geo'
import { fmt, number, pct, type Day, type Result, type Route } from './data'
import land from './land.json'

function line(values: number[], w: number, h: number, max: number) {
  const y = values.map((v) => h - (h * v) / Math.max(1, max))
  if (y.length === 1) return 'M0 ' + y[0] + ' H' + w
  const dx = w / (y.length - 1)
  return y.reduce(
    (path, v, i) =>
      i ? path + ' C' + [(i - 0.5) * dx, y[i - 1], (i - 0.5) * dx, v, i * dx, v].join(' ') : 'M0 ' + v,
    '',
  )
}
export function Spark({ values }: { values: number[] }) {
  const id = useId()
  const data =
    values.length <= 32
      ? values
      : Array.from({ length: 32 }, (_, i) => {
          const bin = values.slice(
            Math.floor((i * values.length) / 32),
            Math.floor(((i + 1) * values.length) / 32),
          )
          return bin.reduce((sum, v) => sum + v, 0) / bin.length
        })
  const min = Math.min(...data) * 0.88,
    max = Math.max(...data) - min
  const path = line(
    data.map((v) => v - min),
    94,
    30,
    max,
  )
  return (
    <svg className="spark" viewBox="0 -2 94 40" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + ' V38 H0Z'} fill={'url(#' + id + ')'} />
      <path d={path} stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
    </svg>
  )
}
export function Activity({ r }: { r: Result }) {
  const [weekly, setWeekly] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const series: Day[] = []
  for (const [i, d] of r.daily.entries()) {
    if (!weekly || i % 7 === 0) series.push({ ...d })
    else {
      const p = series[series.length - 1]
      for (const k of ['total', 'prompts', 'labels', 'hits', 'fast'] as const) p[k] += d[k]
    }
  }
  const max = Math.max(...series.map((d) => d.prompts), 1)
  const step = 10 ** Math.floor(Math.log10(max / 4))
  const high = Math.max(4, Math.ceil(max / 4 / step) * step * 4)
  const path = (key: 'prompts' | 'fast') =>
    line(
      series.map((d) => d[key]),
      760,
      216,
      high,
    )
  const x = (i: number) => (series.length === 1 ? 50 : (i * 100) / (series.length - 1))
  const index = hover === null ? null : Math.min(hover, series.length - 1)
  const focus = index === null ? null : series[index]
  const active = focus && index !== null ? x(index) : 0
  const alone = r.settings.policy === 'speed'
  const ticks = Array.from({ length: Math.min(7, series.length) }, (_, i) =>
    Math.round((i * (series.length - 1)) / Math.max(1, Math.min(6, series.length - 1))),
  )
  return (
    <section className="card activity">
      <div className="cardHead">
        <h2>Verification activity</h2>
        <div className="tabs" aria-label="Chart interval">
          {['Daily', 'Weekly'].map((name, i) => (
            <button
              key={name}
              aria-pressed={weekly === !!i}
              onClick={() => {
                setWeekly(!!i)
                setHover(null)
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="legend">
        <span>
          <b />
          {alone ? 'Speed prompts' : 'Total prompts'}
        </span>
        {!alone && (
          <span>
            <b className="blue" />
            Speed only
          </span>
        )}
        <span>
          <i />
          Labeled takeover
        </span>
      </div>
      <div className="chartBody">
        <div
          className="chart"
          tabIndex={0}
          role="slider"
          aria-label="Explore prompts over time"
          aria-valuemin={1}
          aria-valuemax={series.length}
          aria-valuenow={(index ?? 0) + 1}
          aria-valuetext={
            (focus ?? series[0]).date + ', ' + number((focus ?? series[0]).prompts) + ' prompts'
          }
          onBlur={() => setHover(null)}
          onFocus={() => setHover((v) => v ?? 0)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setHover(null)
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              setHover(
                Math.min(
                  series.length - 1,
                  Math.max(0, (index ?? 0) + (e.key === 'ArrowRight' ? 1 : -1)),
                ),
              )
            }
          }}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            setHover(Math.max(0, Math.round(((series.length - 1) * (e.clientX - box.left)) / box.width)))
          }}
          onPointerLeave={() => setHover(null)}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="rule" style={{ bottom: i * 25 + '%' }}>
              <span>{number((i * high) / 4)}</span>
            </div>
          ))}
          <svg viewBox="0 0 760 216" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="area" x2="0" y2="1">
                <stop stopColor="var(--mint)" stopOpacity=".32" />
                <stop offset="1" stopColor="var(--mint)" stopOpacity=".015" />
              </linearGradient>
            </defs>
            <path d={path('prompts') + ' V216 H0Z'} fill="url(#area)" />
            <path
              d={path('prompts')}
              stroke="var(--mint)"
              vectorEffect="non-scaling-stroke"
              strokeWidth="2.1"
              fill="none"
            />
            {!alone && (
              <path
                d={path('fast')}
                stroke="var(--blue)"
                vectorEffect="non-scaling-stroke"
                strokeWidth="1.7"
                fill="none"
              />
            )}
          </svg>
          {series.map(
            (d, i) =>
              d.labels > 0 && (
                <i
                  key={d.date}
                  className="dot"
                  style={{ left: x(i) + '%', bottom: (d.prompts / high) * 100 + '%' }}
                />
              ),
          )}
          {ticks.map((i, j) => (
            <span
              className={
                'tick ' + (j % 2 === 1 && ticks.length >= 5 && j !== ticks.length - 1 ? 'minor' : '')
              }
              key={i}
              style={{ left: x(i) + '%' }}
            >
              {fmt(series[i].date)}
            </span>
          ))}
          {focus && index !== null && (
            <>
              <div className="cross" style={{ left: active + '%' }}>
                <i style={{ bottom: (focus.prompts / high) * 100 + '%' }} />
              </div>
              <div
                role="status"
                className="tooltip"
                style={{
                  left:
                    'clamp(0px, calc(' +
                    active +
                    '% - ' +
                    (active > 50 ? 186 : -12) +
                    'px), 100% - 174px)',
                }}
              >
                <strong>
                  {fmt(focus.date)}
                  {weekly ? ' – ' + fmt(r.daily[Math.min(r.daily.length - 1, index * 7 + 6)].date) : ''}
                </strong>
                <div>
                  Prompts <b>{number(focus.prompts)}</b>
                </div>
                <div>
                  Speed only <b>{number(focus.fast)}</b>
                </div>
                <div>
                  Labels reached{' '}
                  <b>
                    {focus.hits} / {focus.labels}
                  </b>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

const projection = geoAzimuthalEqualArea().rotate([-11, -62.9, -19]).scale(1480).translate([267, 145])
const place = (lon: number, lat: number) => projection([lon, lat])!
const tags: Record<string, [number, number]> = {
  Oslo: [13, 10],
  Stavanger: [-12, 12],
  Bergen: [-12, 2],
  Bodø: [11, 1],
  Trondheim: [11, -2],
  Ålesund: [-12, -1],
  Kristiansand: [-9, 18],
}
function arcs(route: Route) {
  const [x, y] = place(route.lon, route.lat)
  const [a, b] = place(route.x, route.y)
  const bias = route.id % 2 ? 0.32 : 0.26
  return (
    'M' +
    x +
    ' ' +
    y +
    ' Q' +
    ((x + a) / 2 + (y - b) * bias) +
    ' ' +
    ((y + b) / 2 + (a - x) * bias) +
    ' ' +
    a +
    ' ' +
    b
  )
}
export function RouteMap({
  r,
  select,
  id,
  expanded = false,
}: {
  r: Result
  id: number
  select: (id: number) => void
  expanded?: boolean
}) {
  const routes = r.routes
  const current = routes.find((t) => t.id === id) ?? routes[0]
  const idx = routes.indexOf(current)
  const cities = new Map<string, number[]>()
  for (const t of routes) {
    cities.set(t.origin, place(t.lon, t.lat))
    cities.set(t.destination, place(t.x, t.y))
  }
  const mapped = routes.reduce((n, t) => n + t.count, 0)
  const total = r.policies.speed.prompts
  const [inspect, setInspect] = useState<number | null>(null)
  const shown = routes.find((d) => d.id === inspect) ?? current
  return (
    <section className={'card geography ' + (expanded ? 'big' : '')}>
      <div className="cardHead">
        <h2>Speed alerts</h2>
        {!expanded ? (
          <a className="link" href="#routes">
            Explore routes <ArrowUpRight size={15} />
          </a>
        ) : (
          <span className="muted">City centroids</span>
        )}
      </div>
      <div className="map">
        {shown ? (
          <>
            <svg
              viewBox="0 0 540 290"
              role="img"
              aria-label="Common routes in the synthesized replay, centered on Norway"
              preserveAspectRatio="xMidYMid slice"
            >
              <defs>
                <pattern id="dots" patternUnits="userSpaceOnUse" width="4" height="4">
                  <circle fill="var(--border2)" cx="1" cy="1" r=".68" />
                </pattern>
                <filter id="blur">
                  <feGaussianBlur stdDeviation="3" />
                </filter>
              </defs>
              {land.land.map(([name, path]) => (
                <g key={name}>
                  <path
                    fill={name === 'Norway' ? 'var(--norway)' : 'var(--land)'}
                    stroke="var(--border2)"
                    strokeWidth=".85"
                    d={path}
                  />
                  <path d={path} fill="url(#dots)" opacity=".6" />
                </g>
              ))}
              <path d={land.grid} fill="none" stroke="var(--grid)" strokeWidth=".65" />
              <text x="107" y="89" fontSize="11" className="water">
                Norwegian Sea
              </text>
              <text x="370" y="197" className="country">
                SWEDEN
              </text>
              {routes.map((t) => (
                <path
                  d={arcs(t)}
                  key={t.id}
                  stroke="var(--arc)"
                  strokeOpacity=".71"
                  strokeWidth="1.45"
                  fill="none"
                />
              ))}
              <path
                d={arcs(shown)}
                stroke="var(--mint)"
                strokeWidth="6"
                filter="url(#blur)"
                fill="none"
                opacity=".45"
              />
              <path d={arcs(shown)} stroke="var(--mint)" strokeWidth="2.6" fill="none" />
              {routes.map((t) => (
                <path
                  d={arcs(t)}
                  key={t.id}
                  stroke="transparent"
                  strokeWidth="9"
                  fill="none"
                  style={{ cursor: 'pointer' }}
                  onPointerEnter={() => setInspect(t.id)}
                  onPointerLeave={() => setInspect(null)}
                  onClick={() => select(t.id)}
                />
              ))}
              {Array.from(cities).map(([name, [x, y]]) => {
                const active = name === shown.origin || name === shown.destination
                const offset = tags[name]
                return (
                  <g key={name} transform={'translate(' + x + ' ' + y + ')'} pointerEvents="none">
                    {active && <circle r="12" fill="var(--mint)" opacity=".18" stroke="var(--mint)" />}
                    <circle
                      r={active ? 4.7 : 3.35}
                      fill={active ? 'var(--mint)' : 'var(--arc)'}
                      stroke="var(--sea)"
                      strokeWidth="1.6"
                    />
                    {offset && (
                      <text
                        x={offset[0]}
                        y={offset[1]}
                        textAnchor={offset[0] > 0 ? 'start' : 'end'}
                        className={'city ' + (active ? 'selected' : '')}
                      >
                        {name}
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>
            <div className="mapnote">
              {number(mapped)} of {number(total)} mapped
            </div>
          </>
        ) : (
          <div className="empty">
            <MapPinOff />
            <strong>No common routes</strong>
            <span>
              {total
                ? 'No speed alerts match the published corridors.'
                : 'No speed alerts for this selection.'}
            </span>
          </div>
        )}
      </div>
      {shown && (
        <div className="routeRow">
          <div className="routeName">
            {shown.origin}
            <ArrowRight size={14} />
            {shown.destination}
          </div>
          <span>{number(shown.count)} alerts</span>
          <div className="navArrows">
            <button
              aria-label="Previous route"
              disabled={routes.length < 2}
              onClick={() => select(routes[(idx + routes.length - 1) % routes.length].id)}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label="Next route"
              disabled={routes.length < 2}
              onClick={() => select(routes[(idx + 1) % routes.length].id)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
export function Comparison({
  r,
  meta,
  onPick,
}: {
  r: Result
  meta: Record<string, string>
  onPick: (name: string) => void
}) {
  const most = Math.max(1, ...Object.values(r.policies).map((p) => p.prompts))
  return (
    <section className="card comparison">
      <div className="cardHead">
        <h2>Policy comparison</h2>
        <span className="muted">Same sign-ins · {number(r.settings.speed)} km/h</span>
      </div>
      <div className="compareTable">
        <div className="compareRow labels">
          <span>Policy</span>
          <span>Prompts</span>
          <span>Prompt rate</span>
          <span>Reached</span>
        </div>
        {Object.entries(r.policies).map(([name, m]) => (
          <button
            className="compareRow"
            key={name}
            aria-pressed={name === r.settings.policy}
            onClick={() => onPick(name)}
          >
            <span>
              <i />
              {meta[name]}
            </span>
            <span>
              <em>
                <b style={{ width: (m.prompts / most) * 100 + '%' }} />
              </em>
              {number(m.prompts)}
            </span>
            <span>{pct(m.rate, 3)}</span>
            <span>
              {m.hits} / {m.labels}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
