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
