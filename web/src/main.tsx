import { Component, useState, useEffect, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity as Pulse,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  Compass,
  Download,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Globe2,
  Layers,
  MapPinned,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sun,
  UserRoundCheck,
  UsersRound,
  X,
} from 'lucide-react'

import { Activity, Comparison, RouteMap, Spark } from './Charts'
import {
  days,
  defaults,
  fmt,
  get,
  number,
  pct,
  plus,
  qs,
  type Meta,
  type Params,
  type Result,
} from './data'
import './style.css'
import './responsive.css'

class Boundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? <Failure retry={() => location.reload()} /> : this.props.children
  }
}
function Failure({ retry }: { retry: () => void }) {
  return (
    <div className="card empty failure" role="alert">
      <CircleHelp />
      <h2>Replay unavailable</h2>
      <p>Check the local service and try again. No results are shown for this request.</p>
      <button className="primary" onClick={retry}>
        Try again
      </button>
    </div>
  )
}
function Loading() {
  return (
    <div className="loading" role="status" aria-label="Loading replay">
      <div />
      <div />
      <div />
      <div />
      <div />
    </div>
  )
}
function Dates({ m, p, onApply }: { m: Meta; p: Params; onApply: (start: string, end: string) => void }) {
  const [a, setA] = useState(p.start),
    [b, setB] = useState(p.end)
  const max = days(m.start, m.end)
  const valid = !!a && !!b && a >= m.start && b <= m.end && a <= b
  return (
    <div className="pop dates" role="group" aria-label="Replay dates">
      <strong>Evaluation window</strong>
      <div className="presets">
        {[7, 30, 0].map((n) => (
          <button
            key={n}
            onClick={() => {
              setB(m.end)
              setA(n ? plus(m.end, 1 - n) : m.start)
            }}
          >
            {n ? 'Last ' + n + ' days' : 'All dates'}
          </button>
        ))}
      </div>
      <div className="pair">
        <label>
          From
          <input type="date" value={a} min={m.start} max={m.end} onChange={(e) => setA(e.target.value)} />
        </label>
        <label>
          Through
          <input type="date" value={b} min={m.start} max={m.end} onChange={(e) => setB(e.target.value)} />
        </label>
      </div>
      <div className="pair">
        <input
          aria-label="Window start"
          type="range"
          min={0}
          max={max}
          value={days(m.start, a) || 0}
          onChange={(e) => setA(plus(m.start, +e.target.value))}
        />
        <input
          aria-label="Window end"
          type="range"
          min={0}
          max={max}
          value={days(m.start, b) || 0}
          onChange={(e) => setB(plus(m.start, +e.target.value))}
        />
      </div>
      <div className="pair">
        <span>{valid ? days(a, b) + 1 + ' days selected' : 'Check both dates'}</span>
        <button className="primary" disabled={!valid} onClick={() => onApply(a, b)}>
          Apply dates
        </button>
      </div>
    </div>
  )
}
function Method({ m, close }: { m: Meta; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="method-title"
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close()
      }}
    >
      <article>
        <div className="cardHead">
          <h2 id="method-title">How this model works</h2>
          <button className="square" aria-label="Close methodology" onClick={() => ref.current?.close()}>
            <X />
          </button>
        </div>
        <p>
          This offline replay asks which successful sign-ins would trigger a second factor. A prompt on a
          labeled takeover counts as reached. It does not prove prevention.
        </p>
        <h3>What is eligible?</h3>
        <p>
          Each comparison needs one earlier successful sign-in on the same account. First observations,
          simultaneous events and comparisons with tied predecessors are excluded. The replay runs from{' '}
          {fmt(m.start, true)} through {fmt(m.end, true)}.
        </p>
        <h3>Three policies</h3>
        <p>
          <b>Speed only</b> uses great-circle distance between two unambiguous city centroids divided by
          elapsed hours. The journey must span at least 100 km and meet your speed threshold. Unknown
          speeds never trigger this rule.
        </p>
        <p>
          <b>Dual novelty</b> adds a prompt if the country and device type both appear for the first time.
          Missing values cannot count as new. A device type is a broad class such as mobile.
        </p>
        <p>
          <b>Learned risk</b> adds a prompt for groups with a smoothed takeover rate at least {m.multiple}{' '}
          times the historical average. The model learns four groups from {number(m.train[5])} prior
          comparisons through {fmt(m.train[2], true)}. Each group borrows the overall rate at a weight of{' '}
          {number(m.prior)} sign-ins. A sign-in triggers at most one prompt.
        </p>
        <h3>How much can we infer?</h3>
        <p>
          The source synthesizes locations and times. Map arcs connect approximate city centers. They
          cannot establish physical travel. Only {m.test[6]} labels qualify across the evaluation period.
          The 95% Wilson intervals are descriptive because accounts repeat. Exploring settings on the
          holdout cannot validate a deployment.
        </p>
        <p className="sources">
          <a href="https://zenodo.org/records/6782156" target="_blank" rel="noreferrer">
            RBA dataset <ArrowUpRight />
          </a>
          <a href="https://www.geonames.org/export/" target="_blank" rel="noreferrer">
            GeoNames <ArrowUpRight />
          </a>
        </p>
      </article>
    </dialog>
  )
}
function Stats({ r }: { r: Result }) {
  const m = r.metrics,
    b = r.policies.speed
  const diff = m.prompts - b.prompts
  const points = 100 * ((m.rate ?? 0) - (b.rate ?? 0))
  const values = r.daily
  return (
    <div className="stats">
      <section className="card stat">
        <h3>
          <UsersRound />
          Eligible sign-ins
        </h3>
        <strong>{number(m.total)}</strong>
        <span>
          {m.total
            ? pct((r.coverage.measured ?? 0) / m.total, 1) + ' with speed data'
            : 'No eligible sign-ins'}
        </span>
        <Spark values={values.map((x) => x.total)} />
      </section>
      <section className="card stat">
        <h3>
          <ShieldCheck />
          Verification prompts
        </h3>
        <strong>{number(m.prompts)}</strong>
        <span>
          {diff > 0 ? (
            <>
              <em>+{number(diff)}</em> vs speed only
            </>
          ) : (
            'Same as speed only'
          )}
        </span>
        <Spark values={values.map((x) => x.prompts)} />
      </section>
      <section className="card stat">
        <h3>
          <Pulse />
          Prompt rate
        </h3>
        <strong>{pct(m.rate, 3)}</strong>
        <span>
          {points > 0 ? (
            <>
              <em>+{points.toFixed(3)} pp</em> vs speed only
            </>
          ) : (
            'Same as speed only'
          )}
        </span>
        <Spark values={values.map((x) => (x.total ? (100 * x.prompts) / x.total : 0))} />
      </section>
      <section className="card stat">
        <h3>
          <UserRoundCheck />
          Takeovers reached
        </h3>
        <strong>
          {m.hits} <small>/ {m.labels}</small>
        </strong>
        <span>
          {m.recall_ci
            ? '95% interval  ' + m.recall_ci.map((v) => pct(v, 0)).join(' – ')
            : 'No labels in this window'}
        </span>
        <div className="pips">
          {Array.from({ length: m.labels }, (_, i) => (
            <i key={i} className={i < m.hits ? 'on' : ''} />
          ))}
        </div>
      </section>
    </div>
  )
}
function Coverage({ r }: { r: Result }) {
  const m = r.metrics
  const entries = [
    ['measured', 'Usable speed'],
    ['missing', 'Missing location'],
    ['unmatched', 'Unmatched city'],
    ['ambiguous', 'Ambiguous city'],
  ]
  return (
    <section className="card coverage">
      <div className="cardHead">
        <h2>Location coverage</h2>
        <Globe2 size={18} />
      </div>
      <div className="stack">
        {entries.map(([k, name]) => (
          <i
            title={name + ' · ' + number(r.coverage[k] ?? 0)}
            key={k}
            style={{ width: ((r.coverage[k] ?? 0) / Math.max(1, m.total)) * 100 + '%' }}
          />
        ))}
      </div>
      {entries.map(([k, name]) => (
        <div className="keyRow" key={k}>
          <i />
          {name}
          <span>{number(r.coverage[k] ?? 0)}</span>
          <b>{pct(m.total ? (r.coverage[k] ?? 0) / m.total : null, 1)}</b>
        </div>
      ))}
    </section>
  )
}
function Evidence({ r, m }: { r: Result; m: Meta }) {
  const rows = [
    ['Archive attempts', m.source.attempted],
    ['Successful sign-ins', m.source.successful],
    ['Eligible in training', m.train[5]],
    ['Eligible in evaluation', m.test[5]],
  ] as const
  return (
    <>
      <div className="split">
        <section className="card essay">
          <h2>From source to replay</h2>
          <p>
            The <a href="https://zenodo.org/records/6782156">synthesized RBA archive</a> contains
            successful and failed attempts. We use successful sign-ins only. These totals describe the
            full release.
          </p>
          {rows.map(([label, n]) => (
            <div className="keyRow" key={label}>
              {label}
              <b>{number(n)}</b>
            </div>
          ))}
          <p>
            Before cohort filters, the selected dates exclude {number(r.excluded.first ?? 0)} first
            observations and {number(r.excluded.tie ?? 0)} comparisons involving time ties, including{' '}
            {r.excluded.labels ?? 0} labeled events.
          </p>
        </section>
        <Coverage r={r} />
      </div>
      <section className="card essay">
        <h2>What the model learned</h2>
        <p>
          The training window ended on {fmt(m.train[2], true)}. Each group’s smoothed rate is compared
          with the training average. Groups at {m.multiple}× or above trigger the learned rule
          independently of speed.
        </p>
        <div className="evidenceTable">
          <table>
            <thead>
              <tr>
                <th>History signal</th>
                <th>Training labels</th>
                <th>Risk multiple</th>
                <th>Triggers</th>
                <th>Selected sign-ins</th>
                <th>Reached</th>
              </tr>
            </thead>
            <tbody>
              {m.groups.map((g, i) => (
                <tr key={g.name}>
                  <td>{g.name}</td>
                  <td>
                    {g.labels} / {number(g.total)}
                  </td>
                  <td>{g.lift?.toFixed(2) ?? '—'}×</td>
                  <td className={g.active ? 'accent' : ''}>{g.active ? 'Yes' : 'No'}</td>
                  <td>{number(r.segments[i].total)}</td>
                  <td>
                    {r.segments[i].hits} / {r.segments[i].labels}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Reached counts reflect the selected policy. Labels fell from{' '}
          {((1e6 * m.train[6]) / m.train[5]).toFixed(2)} to {((1e6 * m.test[6]) / m.test[5]).toFixed(2)}{' '}
          per million eligible sign-ins across the two periods. Repeated accounts and scarce labels limit
          inference.
        </p>
      </section>
    </>
  )
}
const tabs = [
  ['overview', 'Overview', ChartNoAxesCombined],
  ['routes', 'Routes', MapPinned],
  ['evidence', 'Evidence', Layers],
] as const
function Dashboard({ m, tab, method }: { m: Meta; tab: string; method: () => void }) {
  const [p, update] = useState<Params>(() => defaults(m))
  const [result, setResult] = useState<Result>()
  const [fail, error] = useState(false),
    [tries, retry] = useState(0)
  const [menu, open] = useState(''),
    [id, select] = useState(1)
  const toolbar = useRef<HTMLDivElement>(null)
  const query = qs(p)
  const ready = result && qs(result.settings) === query && !fail
  useEffect(() => {
    error(false)
    const ctrl = new AbortController()
    const timer = setTimeout(
      () =>
        get<Result>('replay?' + query, ctrl.signal)
          .then((v) => {
            if (!ctrl.signal.aborted) setResult(v)
          })
          .catch(() => {
            if (!ctrl.signal.aborted) error(true)
          }),
      75,
    )
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [query, tries])
  useEffect(() => {
    const dismiss = (e: PointerEvent) => {
      if (!toolbar.current?.contains(e.target as Node)) open('')
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open('')
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  const set = (d: Partial<Params>) => {
    update({ ...p, ...d })
    open('')
  }
  const r = result
  const view =
    tab === 'routes' ? 'Route explorer' : tab === 'evidence' ? 'Model evidence' : 'Sign-in replay'
  return (
    <>
      <div className="toolbar" ref={toolbar}>
        <div className="title">
          <h1>{view}</h1>
          <span className="badge">
            <FlaskConical />
            Synthetic data
          </span>
        </div>
        <div className="tools">
          <div>
            <button
              className="control"
              aria-expanded={menu === 'dates'}
              onClick={() => open(menu === 'dates' ? '' : 'dates')}
            >
              <CalendarDays />
              {fmt(p.start, true)} – {fmt(p.end, true)}
              <ChevronDown />
            </button>
            {menu === 'dates' && <Dates p={p} m={m} onApply={(start, end) => set({ start, end })} />}
          </div>
          <div>
            <button
              className="primary"
              disabled={!ready}
              aria-expanded={menu === 'export'}
              onClick={() => open(menu === 'export' ? '' : 'export')}
            >
              <Download />
              Export
              <ChevronDown />
            </button>
            {menu === 'export' && ready && (
              <div className="pop exports">
                <a href={'/api/brief.pdf?' + query} download onClick={() => open('')}>
                  <FileText />
                  Policy brief <span>PDF</span>
                </a>
                <a href={'/api/daily.csv?' + query} download onClick={() => open('')}>
                  <FileSpreadsheet />
                  Daily counts <span>CSV</span>
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
      <section aria-label="Scenario controls" className="card filters">
        <label>
          <span>Policy</span>
          <div className="select">
            <select
              aria-label="Policy"
              value={p.policy}
              onChange={(e) => set({ policy: e.target.value })}
            >
              {Object.entries(m.policies).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <ChevronDown />
          </div>
        </label>
        <label className="speed">
          <span>Speed threshold</span>
          <input
            aria-label="Speed threshold"
            type="range"
            min="300"
            max="1500"
            step="100"
            value={p.speed}
            style={{
              background:
                'linear-gradient(to right,var(--mint) ' + (p.speed - 300) / 12 + '%,var(--border2) 0)',
            }}
            onChange={(e) => set({ speed: +e.target.value })}
          />
          <strong>{number(p.speed)} km/h</strong>
        </label>
        <label>
          <span>Cohort</span>
          <div className="select">
            <select
              aria-label="Cohort"
              value={p.cohort}
              onChange={(e) => set({ cohort: e.target.value })}
            >
              {Object.entries(m.cohorts).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <ChevronDown />
          </div>
        </label>
        <button
          className="reset"
          aria-label="Reset scenario"
          title="Restore all defaults"
          onClick={() => {
            set(defaults(m))
            select(1)
          }}
        >
          <RotateCcw />
          <span>Reset</span>
        </button>
      </section>
      {fail ? (
        <Failure retry={() => retry(tries + 1)} />
      ) : !ready || !r ? (
        <Loading />
      ) : (
        <>
          <Stats r={r} />
          {tab === 'overview' ? (
            <>
              <div className="split">
                <Activity r={r} />
                <RouteMap r={r} select={select} id={id} />
              </div>
              <div className="split">
                <Comparison r={r} meta={m.policies} onPick={(policy) => set({ policy })} />
                <Coverage r={r} />
              </div>
              <div className="note">
                <FlaskConical />
                <span>
                  Only {m.test[6]} labeled takeovers qualify across the full evaluation period. These
                  synthesized sign-ins cannot establish real travel.
                </span>
                <button className="link" onClick={method}>
                  Methodology <ArrowUpRight />
                </button>
              </div>
            </>
          ) : tab === 'routes' ? (
            <>
              <div className="split routes">
                <RouteMap r={r} id={id} select={select} expanded />
                <section className="card routeList">
                  <div className="cardHead">
                    <h2>Common routes</h2>
                    <span className="muted">{r.routes.length} shown</span>
                  </div>
                  <div className="list">
                    {r.routes.length ? (
                      r.routes.map((t) => (
                        <button
                          key={t.id}
                          aria-pressed={t.id === (r.routes.find((a) => a.id === id) ?? r.routes[0]).id}
                          onClick={() => select(t.id)}
                        >
                          <span>
                            {t.origin}
                            <ArrowRight />
                            {t.destination}
                          </span>
                          <small>{number(t.km)} km</small>
                          <b>{number(t.count)}</b>
                        </button>
                      ))
                    ) : (
                      <p>No mapped alerts in this selection.</p>
                    )}
                  </div>
                </section>
              </div>
              <section className="card essay">
                <h2>What appears on this map?</h2>
                <p>
                  The map shows {number(r.routes.reduce((n, x) => x.count + n, 0))} of{' '}
                  {number(r.policies.speed.prompts)} speed triggers. Each published direction had at least
                  25 comparisons at 300 km/h or more over the full holdout. Rarer pairs stay in totals.
                  The route list displays approximate distance and alert count. Prompts based only on
                  history have no route here.
                </p>
                <p>
                  Each arc joins approximate city centers for two synthesized sign-ins. The dataset cannot
                  verify a journey.
                </p>
              </section>
            </>
          ) : (
            <Evidence m={m} r={r} />
          )}
        </>
      )}
    </>
  )
}
function App() {
  const [m, setMeta] = useState<Meta>(),
    [err, setErr] = useState(false),
    [tries, retry] = useState(0)
  const [modal, show] = useState(false)
  const [tab, setTab] = useState(location.hash.slice(1) || 'overview')
  const [light, theme] = useState(() => localStorage.getItem('tc-theme') === 'light')
  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark'
    localStorage.setItem('tc-theme', light ? 'light' : 'dark')
  }, [light])
  useEffect(() => {
    const change = () => {
      setTab(location.hash.slice(1) || 'overview')
      window.scrollTo(0, 0)
    }
    addEventListener('hashchange', change)
    return () => removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    const ctrl = new AbortController()
    setErr(false)
    get<Meta>('meta', ctrl.signal)
      .then(setMeta)
      .catch(() => {
        if (!ctrl.signal.aborted) setErr(true)
      })
    return () => ctrl.abort()
  }, [tries])
  return (
    <>
      <header>
        <div className="wrap top">
          <a className="brand" href="#overview">
            <img src="/mark.svg" alt="" />
            Travel Check
          </a>
          <nav>
            {tabs.map(([id, name, Icon]) => (
              <a href={'#' + id} aria-current={id === tab ? 'page' : undefined} key={id}>
                <Icon />
                {name}
              </a>
            ))}
          </nav>
          <div className="actions">
            <button onClick={() => show(true)} disabled={!m} aria-label="How it works">
              <BookOpen />
              <span>How it works</span>
            </button>
            <button
              className="square"
              aria-label={light ? 'Dark mode' : 'Light mode'}
              onClick={() => theme(!light)}
            >
              {light ? <Moon /> : <Sun />}
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {err ? (
          <Failure retry={() => retry(tries + 1)} />
        ) : m ? (
          <Dashboard tab={tab} m={m} method={() => show(true)} />
        ) : (
          <Loading />
        )}
        <footer>
          <span>
            <Compass /> Historical replay · RBA dataset
          </span>
          <span>GeoNames &amp; Natural Earth</span>
        </footer>
      </main>
      {modal && m && <Method m={m} close={() => show(false)} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(
  <Boundary>
    <App />
  </Boundary>,
)
