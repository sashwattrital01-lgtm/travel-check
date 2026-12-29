# Travel Check

[![Verify Travel Check](https://github.com/sashwattrital01-lgtm/travel-check/actions/workflows/verify.yml/badge.svg)](https://github.com/sashwattrital01-lgtm/travel-check/actions/workflows/verify.yml)

**What does an extra verification prompt buy?** Replay 2,892,103 eligible sign-ins, compare three rules, and see exactly where a travel-speed check has no evidence. The application runs offline after installation, including the map.

[Phone layout](docs/phone.png) · [Route explorer](docs/routes.png) · [Download the sample brief](docs/brief.pdf) · [Run locally](#run-locally) · [Data and attribution](#data-and-attribution)

![Travel Check overview with daily prompts, labeled events, map and policy comparison](docs/overview.png)

## The decision

At 900 km/h, the learned rule would have added **15,431 prompts** over the speed rule. It would have reached four more labeled events. All four lacked a usable speed estimate and appeared in a new country with a previously observed device class. The extra verification workload is measurable. The evidence for generalizing from four labels is weak.

| Policy | Prompts | Prompt rate | Labels reached | Precision |
| --- | ---: | ---: | ---: | ---: |
| Speed only | 2,163 | 0.075% | 0 / 4 | 0.000% |
| Dual novelty | 5,596 | 0.193% | 0 / 4 | 0.000% |
| Learned risk | 17,594 | 0.608% | 4 / 4 | 0.023% |

The decision is whether the additional friction merits a prospective study. A reached label means a rule would have requested verification. No verification outcomes or prevented incidents were observed. Geography and timestamps are synthesized. **This historical replay cannot establish physical travel or production effectiveness.**

### Try a two-minute investigation

1. Open **Overview**. Change the speed threshold or click a policy row. Hover over the timeline or focus it and use the arrow keys. Orange markers are dates with a labeled takeover.
2. Select **No speed estimate**. Compare Speed only with Learned risk. The denominator stays fixed within this cohort.
3. Reset and open **Routes**. At 900 km/h, the 15 published directions cover 618 of 2,163 speed alerts. The map omits rare corridors. The overview includes all qualifying events.
4. Open **Evidence** to compare history groups and review exclusions. Set the last seven days to see how a window with no labels is reported. **Export** produces daily CSV counts or a one-page PDF for your selection.

## Run locally

Use Python 3.11, [uv](https://docs.astral.sh/uv/), Node.js 24 and npm. All commands run from the repository root. The small evidence bundle is included. There are no API keys or source downloads on startup.

```sh
git clone https://github.com/sashwattrital01-lgtm/travel-check.git
cd travel-check
uv sync --frozen --dev
npm --prefix web ci --ignore-scripts --no-audit --no-fund
npm --prefix web run build
uv run --no-sync uvicorn api:app --host 127.0.0.1 --port 8000
```

Open [the local dashboard](http://127.0.0.1:8000). Windows users can also run `.\run.ps1 -Port 8000`. For hot reload, start the API on port 8000 and run `npm --prefix web run dev` in a second terminal.

### Docker

```sh
docker build -t travel-check .
docker run --rm -p 127.0.0.1:8000:8000 travel-check
```

The production image includes the built UI, service and aggregate evidence. It runs as UID 10001. For a hosted demo, deploy the container with port 8000 behind HTTPS, verify `/health`, then add the confirmed URL to GitHub’s About field. The sample brief and screenshots above are available without a running server.

## Design

```mermaid
flowchart LR
  A[Zenodo archive] --> B[Checksum and CSV validation]
  B --> C[(Private Parquet)]
  D[GeoNames cities] --> E[Prior-only account histories]
  C --> E
  E --> F[First 70% of days]
  E --> G[Last 30% of days]
  F --> H[Training counts]
  G --> I[Daily counts and common routes]
  H --> J[Integrity-checked policy engine]
  I --> J
  J --> K[FastAPI]
  K --> L[React dashboard]
  K --> M[CSV and PDF reports]
```

The [build](build.py) partitions by account so a history never straddles workers. The [runtime](replay.py) sees only anonymous sufficient counts. The [browser](web/src/main.tsx) sends validated date, threshold and cohort selections. All exports use the same calculation. [Architecture](ARCHITECTURE.md) and [field contracts](CONTEXT.md) describe the boundary.

## Method

**Eligibility.** The verified CSV contains 31,269,264 attempts despite the source description’s larger headline figure. Of those, 12,541,442 succeeded, including 140 takeovers. The source also labels one failed attempt. Build chronological successful histories before the time split. Exclude first observations, all timestamp ties and comparisons immediately following ties. Observe only strictly earlier successes when checking whether a country or device class has appeared. Missing values never create novelty. A device class such as mobile cannot identify a physical device. Neither attack flags nor outcome labels are predictive inputs.

**Forward evaluation.** Fit on February 3 through November 2, 2020, then freeze the rule for November 3, 2020 through February 28, 2021. Account histories keep updating from earlier observations during evaluation. Of 3,602,611 held-out successes, 710,508 first observations account for three of the seven labels. There were no tied comparisons in this window. The eligible label rate falls from 82 / 6,344,837 to 4 / 2,892,103, or 12.92 to 1.38 per million.

**Speed.** Require unique matches on country code and trimmed, case-insensitive canonical city name in GeoNames cities15000. Both consecutive cities must match. With latitude and longitude in radians, use the haversine distance

$$d=2R\arcsin\sqrt{\sin^2(\Delta\phi/2)+\cos\phi_1\cos\phi_2\sin^2(\Delta\lambda/2)},\quad R=6371\text{ km}.$$

Trigger when distance is at least 100 km and distance divided by elapsed hours meets the chosen threshold. The supported cutoffs are 300 to 1,500 km/h in steps of 100. Storing floored hundreds and capping at 15 preserves these inclusive comparisons exactly. Only 792,073 eligible pairs had measurable speeds. The others have missing, unmatched or ambiguous locations. Unknown speed stays separate from zero. For the map alone, keep directions observed at least 25 times at 300 km/h or above during evaluation, up to the 300 most frequent. Displayed distance uses rounded city coordinates.

**Two additions to the baseline.** Dual novelty requests verification when both country and device class are new, or when speed triggers. Learned risk groups sign-ins by those two novelty flags. In each group with $k_g$ labels among $n_g$ historical comparisons, shrink the group rate toward the historical rate $p_0$ using a fixed prior weight of 50,000.

$$\hat p_g = \frac{k_g + 50000 p_0}{n_g + 50000}.$$

Learned risk triggers on speed or $\hat p_g \ge 5 p_0$. Count a sign-in only once. The prior weight and fivefold threshold are modeling choices fixed before examining the held-out results. The model is a smoothed frequency estimate, with no external inference service. Inspection of alternate cutoffs is exploratory.

**Uncertainty.** Prompt rate is prompts divided by eligible events. Recall is labels reached divided by available labels. Precision is labels reached divided by prompts. Return null for an empty denominator. For an observed fraction $p$ over $n$ trials, report a descriptive 95% Wilson interval with $z=1.96$.

$$\frac{p+z^2/(2n)\ \pm\ z\sqrt{p(1-p)/n+z^2/(4n^2)}}{1+z^2/n}.$$

The interval for 4 / 4 is approximately 51% to 100%. Accounts recur, so rows are dependent. These intervals illustrate scarcity and do not test differences between policies.

## Reproduce and verify

```sh
uv run python eda.py
uv run ruff check .
uv run pytest
cd web
npx playwright install chromium
npm test
```

Keep the production server running on port 8000 during browser tests. Set `APP_URL` for a different address. Tests cover cache corruption, schema drift, ties, future-label mutations, temporal isolation, all supported speed thresholds, zero denominators, exports, input failures and browser journeys.

### Optional full rebuild

Allow approximately 16 GB free disk space. The [ingestion pipeline](ingest.py) verifies Zenodo's byte count and published MD5, checks the header and parses the CSV strictly. It reuses only a checked cache. Raw records and intermediates remain in the ignored `data/` directory.

```sh
uv run --group build python ingest.py
uv run --group build python build.py
uv run python eda.py
```

Use `ingest.py --offline` to require the cached archive or `--force` to rebuild the normalized file. Compare the decompressed SHA-256 in [profile.json](artifacts/profile.json) across platforms. Restart the service after replacing evidence. The release includes no account keys, raw IPs, user agents or individual timestamps.

### API

`GET /api/meta` returns fit counts, parameters, cohorts and bounds. `GET /health` exposes an evidence version. The following routes accept the same query string, for example `?start=2020-11-03&end=2021-02-28&speed=900&policy=adaptive&cohort=all`.

| GET | Response |
| --- | --- |
| `/api/replay` | Policy totals, daily series, novelty groups, selected route counts and coverage |
| `/api/daily.csv` | One row per calendar day, including days with zero events |
| `/api/brief.pdf` | Single-page decision brief |

Policies are `speed`, `context` and `adaptive`. Cohorts are `all`, `country`, `device` and `unlocated`. Invalid windows, cutoffs and categories return HTTP 422.

## Data and attribution

- Stephan Wiefling, Paul René Jørgensen, Sigurd Thunem and Luigi Lo Iacono (2022). [Pump Up Password Security! Evaluating and Enhancing Risk-Based Authentication on a Real-World Large-Scale Online Service](https://doi.org/10.1145/3546069), ACM Transactions on Privacy and Security. [Synthesized RBA dataset](https://zenodo.org/records/6782156), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This project filters successful attempts, derives historical comparisons and redistributes aggregate counts.
- [GeoNames](https://www.geonames.org/export/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), supplied by [geonamescache](https://github.com/yaph/geonamescache). The published routes contain selected city names and rounded centroids. The derived data in `artifacts/` is available under CC BY 4.0 with these attributions.
- [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) public-domain boundaries via [world-atlas](https://github.com/topojson/world-atlas). The client projects and crops the 1:50m geometry locally. Typography uses [Inter](https://rsms.me/inter/) under the SIL Open Font License.
