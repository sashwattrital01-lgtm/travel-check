# Travel Check architecture

1. A private build workspace under data/ holds the source archive and normalized observations. Check the published digest before extraction. Keep the minimum fields needed to order successful sign-ins and derive prior-only signals.
2. Build histories before splitting by date. Reject ambiguous locations for speed computation. Track first observations and missingness separately. Compare verification policies with the same eligible denominator and quantify uncertainty.
3. Ship only anonymous, aggregated evaluation evidence and provenance. Check its integrity at startup. Serve JSON, CSV, PDF and the compiled browser application from one origin. The browser never reads the source.
4. Test acquisition failure, chronological isolation, statistical invariants, export parity, desktop and mobile journeys and non-root container startup. No external runtime services or telemetry.

## Runtime boundary

The application serves a single origin. The service verifies the compressed artifact and count totals at startup. It derives the four smoothed rates from training counts, validates all date and policy inputs, and caches the last 64 distinct replay calculations. The same result object feeds JSON, CSV and PDF. A failed request removes stale metrics and disables downloads. Model and evidence refreshes require a process restart.

Use an isolated offline build for source processing. The API accepts scenario parameters only. No upload, auth integration, identity lookup, classification endpoint or remote map service is present. The Docker allowlist excludes source data, private outputs, test recordings, local state and the build environment.
