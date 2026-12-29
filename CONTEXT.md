# Travel Check

**Question**  How many second-factor prompts would a speed rule or a history-aware rule produce, and which labelled takeovers would each surface?

**Scope**  Defensive, offline policy replay on the synthesized [RBA dataset](https://zenodo.org/records/6782156). All locations are approximate and simulated. Never ingest operational credentials. Never release identifiers, addresses, raw timestamps, user agents or account histories. Exclude attack and takeover flags from features. The takeover flag is an evaluation outcome only.

## Working agreement

Read this file, the portfolio context and ARCHITECTURE.md before work. Use a separate feature branch per writer. Append a handoff for each module with commands, schema, exclusions, checks and limitations. Return read-only reviews in the handoff message for the lead to record. Keep local work logs, caches and raw sources outside version control.

The ingestion specialist owns reproducible acquisition and normalization. The lead owns chronology, policy engine, validation, API, reports, interface and publication. Validate time order, missingness, label support and denominators before building the UI. Python 3.11 with uv, React and TypeScript with npm, pytest and Playwright. The service must run offline from a small, audited, anonymous artifact.
