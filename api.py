from datetime import date
from functools import lru_cache
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query, Response
from fastapi.staticfiles import StaticFiles

from replay import ROOT, Replay
from reports import csv_report, pdf_report

engine = Replay()
cached_replay = lru_cache(maxsize=64)(engine.run)
app = FastAPI(title="Travel Check", version="1.0.0", docs_url=None, redoc_url=None)


@app.middleware("http")
async def headers(request, call_next):
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health")
def health():
    return {"integrity_ok": True, "version": engine.meta["version"]}


@app.get("/api/meta")
def meta():
    return engine.meta


def scenario(
    start: date | None = None,
    end: date | None = None,
    speed: Annotated[int, Query(ge=300, le=1500, multiple_of=100)] = 900,
    policy: str = "adaptive",
    cohort: str = "all",
):
    try:
        return cached_replay(
            start.isoformat() if start else engine.start,
            end.isoformat() if end else engine.end,
            speed,
            policy,
            cohort,
        )
    except ValueError as exc:
        raise HTTPException(422, detail=str(exc)) from exc


Scenario = Annotated[dict, Depends(scenario)]


@app.get("/api/replay")
def replay(result: Scenario):
    return result


@app.get("/api/daily.csv")
def daily(result: Scenario):
    return Response(
        csv_report(result),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="travel-check-daily.csv"'},
    )


@app.get("/api/brief.pdf")
def brief(result: Scenario):
    return Response(
        pdf_report(result, engine.meta),
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="travel-check-brief.pdf"'},
    )


if (ROOT / "web/dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "web/dist", html=True), name="site")
