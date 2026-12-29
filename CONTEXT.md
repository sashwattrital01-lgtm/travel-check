# Travel Check

**Question**  How many second-factor prompts would a speed rule or a history-aware rule produce, and which labelled takeovers would each surface?

**Scope**  Defensive, offline policy replay on the synthesized [RBA dataset](https://zenodo.org/records/6782156). All locations are approximate and simulated. Never ingest operational credentials. Never release identifiers, addresses, raw timestamps, user agents or account histories. Exclude attack and takeover flags from features. The takeover flag is an evaluation outcome only.

## Working agreement

Read this file, the portfolio context and ARCHITECTURE.md before work. Use a separate feature branch per writer. Append a handoff for each module with commands, schema, exclusions, checks and limitations. Return read-only reviews in the handoff message for the lead to record. Keep local work logs, caches and raw sources outside version control.

The ingestion specialist owns reproducible acquisition and normalization. The lead owns chronology, policy engine, validation, API, reports, interface and publication. Validate time order, missingness, label support and denominators before building the UI. Python 3.11 with uv, React and TypeScript with npm, pytest and Playwright. The service must run offline from a small, audited, anonymous artifact.

## Ingestion handoff

`uv sync --frozen --dev` includes the build dependencies. Run `uv run --group build python ingest.py` from the repository root. Add `--offline` to require the local archive and `--force` to regenerate the derived files. Reserve space for the 1.09 GB download, 9 GB extracted CSV, staging database, spill and output. Only the archive and compact outputs remain after a successful run.

- `data/raw/rba-dataset.zip` must match Zenodo's published byte count and MD5. A damaged existing archive stops the run. Move it aside before retrying. A new download gets three attempts. The verified ZIP member is streamed to private temporary storage.
- `data/logins.parquet` holds only successful sign-ins. Fields are `event_id BIGINT` (source index), `ts TIMESTAMP` (source wall time), `uid BIGINT` (signed), `country VARCHAR` (uppercase), `city VARCHAR`, `device VARCHAR` (lowercase device class), and `ato BOOLEAN` (evaluation label only). Trimmed blanks, dashes and unknown category values become null. The output is sorted by index. Build histories by timestamp and handle ties explicitly. Device class cannot establish physical device identity.
- `data/ingestion.json` records version, archive_md5, parquet_sha256, attempted, successful, failed, successful_ato, failed_ato and rejected. Invalid required fields stop the build with counts. Malformed CSV or a changed header aborts ingestion. Do not commit anything under `data/`.
- `uv run pytest tests/test_ingest.py` covers ZIP64, integrity checks, retries, cache repair, schema drift, label validity and counts using local fixtures. The lead runs the complete source separately. The source and derived locations are synthetic.

## Analytical handoff

The lead built the successful-event history, model and parity tests. Antigravity recommended rejecting ambiguous cities. Nemotron recommended common eligibility and time splits. DeepSeek specified inclusive ties and descriptive intervals. Sonnet proposed daily anonymous counts and parity checks. FreeLLM Auto flagged timestamp ordering. The implementation excludes all simultaneous observations and the next comparison when the prior timestamp is tied.

Run `uv run python build.py` to generate `artifacts/profile.json` and `artifacts/replay.json.gz`, then `uv run python eda.py` for the split diagnostics. Read positions in each array in this order.

- train holds speed band, novelty mask, eligible count and takeover count. Counts adds a day and location status before these fields. Excluded holds day, exclusion, count and labels.
- Routes holds a local integer key and two public city names, countries and rounded centroids. Flows holds day, route key, speed band, novelty mask and count. No outcome is linked to a corridor.
- The speed band is minus one for unavailable, zero for less than 100 km or less than 100 km/h and otherwise the floored hundreds of km/h capped at 15. Novelty bits are 1 for country and 2 for device class.
- GET /api/meta supplies bounds and fitted strata. GET /api/replay, /api/brief.pdf and /api/daily.csv share start, end, speed, policy and cohort. Date bounds are inclusive. Empty rates return null. GET /health reports the evidence version after startup checks.

## Browser and release handoff

The lead implemented all browser views, reports and CI. OpenCode Flint flagged the empty-fit edge case. The service now rejects training without observations. The policy table in the PDF includes precision alongside reached counts. The client fetches evidence only from this service. Production builds generate the cropped map from the locked Natural Earth dependency. Keep web/src/land.json generated and untracked.

The release has 28 Python checks and six user journeys in each of two Chromium viewports. Run them with the commands in README.md. Recheck the content digest, exclusions, aggregate-only release and API-to-report counts whenever evidence changes.
