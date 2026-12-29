import csv
from io import BytesIO, StringIO

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from api import app, engine
from replay import COHORTS, POLICIES, ROOT, Replay, groups, interval, summary

client = TestClient(app)


def test_empty_history_cannot_fit():
    with pytest.raises(ValueError, match="training event"):
        groups([])


def test_no_outcomes_and_empirical_smoothing():
    assert interval(0, 0) is None
    assert interval(0, 10)[1] == pytest.approx(0.2775328, abs=1e-6)
    assert summary(40, 0, 0, 0)["precision"] is None
    assert summary(40, 0, 0, 0)["recall"] is None
    model = groups([(0, 0, 950000, 0), (-1, 3, 50000, 50)])
    assert model[3]["lift"] == pytest.approx(10.5)
    assert [m["active"] for m in model] == [False, False, False, True]
    assert model[1]["lift"] == 1


def test_digest_guard(tmp_path):
    (tmp_path / "profile.json").write_bytes((ROOT / "artifacts/profile.json").read_bytes())
    (tmp_path / "replay.json.gz").write_bytes(b"corrupt")
    with pytest.raises(ValueError, match="digest"):
        Replay(tmp_path)


def test_ledger():
    assert client.get("/health").json()["integrity_ok"]
    assert client.get("/api/meta").json()["end"] == engine.end
    result = client.get("/api/replay").json()
    m = result["metrics"]
    assert (
        m["total"] + sum(result["excluded"].get(k, 0) for k in ["tie", "first"])
        == engine.meta["test"][3]
    )
    assert m["labels"] + result["excluded"].get("labels", 0) == engine.meta["test"][4]
    assert (
        sum(d["total"] for d in result["daily"]) == sum(result["coverage"].values()) == m["total"]
    )
    assert sum(x["hits"] for x in result["segments"]) == m["hits"]
    assert sum(d["fast"] for d in result["daily"]) == result["policies"]["speed"]["prompts"]
    assert m["total"] == engine.meta["test"][5]
    assert engine.meta["train"][2] < engine.start
    assert m["labels"] == engine.meta["test"][6]


@pytest.mark.parametrize("cohort", COHORTS)
def test_thresholds(cohort):
    previous = None
    for speed in range(300, 1501, 100):
        result = engine.run(engine.start, engine.end, speed, "adaptive", cohort)
        p = result["policies"]
        baseline = p["speed"]
        assert sum(r["count"] for r in result["routes"]) <= baseline["prompts"]
        for name, m in p.items():
            assert m["total"] == baseline["total"]
            assert baseline["hits"] <= m["hits"] <= m["labels"]
            assert baseline["prompts"] <= m["prompts"] <= m["total"]
            if previous:
                assert previous[name]["prompts"] >= m["prompts"]
        previous = p
        if cohort == "unlocated":
            assert not result["routes"] and baseline["prompts"] == 0


@pytest.mark.parametrize(
    "params",
    [
        {"start": "2010-01-01"},
        {"end": engine.start, "start": engine.end},
        {"speed": 855},
        {"speed": 1600},
        {"policy": "not-a-policy"},
        {"cohort": "nope"},
    ],
)
def test_invalid_query(params):
    for route in ("replay", "daily.csv", "brief.pdf"):
        assert client.get("/api/" + route, params=params).status_code == 422


@pytest.mark.parametrize("policy", POLICIES)
def test_report_parity(policy):
    q = {
        "speed": 1100,
        "policy": policy,
        "cohort": "country",
        "start": engine.data["counts"][len(engine.data["counts"]) // 2][0],
    }
    result = client.get("/api/replay", params=q).json()
    m = result["metrics"]
    export = client.get("/api/daily.csv", params=q)
    rows = list(csv.DictReader(StringIO(export.text)))
    assert len(rows) == len(result["daily"])
    assert rows[0]["date"] == q["start"]
    for k in ("prompts", "labels", "hits", "eligible"):
        assert sum(int(row[k]) for row in rows) == m["total" if k == "eligible" else k]
    pdf = PdfReader(BytesIO(client.get("/api/brief.pdf", params=q).content))
    assert len(pdf.pages) == 1
    text = pdf.pages[0].extract_text()
    assert POLICIES[policy] in text and f"{m['prompts']:,}" in text
    assert q["start"] in text and engine.end in text and "1100 km/h" in text


def test_zero_denominator_export():
    q = {"start": engine.start, "end": engine.start, "policy": "speed", "cohort": "unlocated"}
    assert client.get("/api/replay", params=q).json()["metrics"]["precision"] is None
    assert (
        "N/A"
        in PdfReader(BytesIO(client.get("/api/brief.pdf", params=q).content))
        .pages[0]
        .extract_text()
    )
