# Travel Check architecture

1. A private build workspace under data/ holds the source archive and normalized observations. Check the published digest before extraction. Keep the minimum fields needed to order successful sign-ins and derive prior-only signals.
2. Build histories before splitting by date. Reject ambiguous locations for speed computation. Track first observations and missingness separately. Compare verification policies with the same eligible denominator and quantify uncertainty.
3. Ship only anonymous, aggregated evaluation evidence and provenance. Check its integrity at startup. Serve JSON, CSV, PDF and the compiled browser application from one origin. The browser never reads the source.
4. Test acquisition failure, chronological isolation, statistical invariants, export parity, desktop and mobile journeys and non-root container startup. No external runtime services or telemetry.
