"""Evaluate frozen policies over anonymous daily counts, never over individual identities."""

import gzip
import hashlib
import json
from collections import Counter
from datetime import date, timedelta
from math import asin, cos, radians, sin, sqrt
from pathlib import Path

ROOT = Path(__file__).resolve().parent
POLICIES = {"speed": "Speed only", "context": "Dual novelty", "adaptive": "Learned risk"}
COHORTS = {
    "all": "All sign-ins",
    "country": "New country",
    "device": "New device type",
    "unlocated": "No speed estimate",
}
GROUPS = ["No new signal", "New country only", "New device type only", "Both new"]
PRIOR_WEIGHT = 50_000
RISK_MULTIPLE = 5


def interval(k, n):
    if not n:
        return None
    z = 1.959963984540054
    p = k / n
    a = p + z * z / (2 * n)
    margin = z * sqrt((p * (1 - p) + z * z / (4 * n)) / n)
    d = 1 + z * z / n
    return [max(0, (a - margin) / d), min(1, (a + margin) / d)]


def summary(total, labels, prompts, hits):
    return {
        "total": total,
        "labels": labels,
        "prompts": prompts,
        "hits": hits,
        "rate": prompts / total if total else None,
        "recall": hits / labels if labels else None,
        "precision": hits / prompts if prompts else None,
        "recall_ci": interval(hits, labels),
        "precision_ci": interval(hits, prompts),
    }


def groups(rows):
    train = [[0, 0] for _ in GROUPS]
    for _, g, n, k in rows:
        train[g][0] += n
        train[g][1] += k
    total = sum(x[0] for x in train)
    if total <= 0:
        raise ValueError("At least one eligible training event is required")
    base = sum(x[1] for x in train) / total
    result = []
    for i, (n, k) in enumerate(train):
        risk = (k + PRIOR_WEIGHT * base) / (n + PRIOR_WEIGHT)
        result.append(
            {
                "name": GROUPS[i],
                "total": n,
                "labels": k,
                "risk": risk,
                "lift": risk / base if base else None,
                "active": bool(base and risk >= RISK_MULTIPLE * base),
            }
        )
    return result


def distance(a, b, c, d):
    return round(
        12742
        * asin(
            sqrt(
                min(
                    1,
                    sin(radians(a - c) / 2) ** 2
                    + cos(radians(a)) * cos(radians(c)) * sin(radians(b - d) / 2) ** 2,
                )
            )
        )
    )


def include(cohort, group, band):
    return (
        cohort == "all"
        or (cohort == "country" and group & 1)
        or (cohort == "device" and group & 2)
        or (cohort == "unlocated" and band < 0)
    )


class Replay:
    def __init__(self, folder=ROOT / "artifacts"):
        self.profile = json.loads((folder / "profile.json").read_text())
        compressed = (folder / "replay.json.gz").read_bytes()
        if hashlib.sha256(compressed).hexdigest() != self.profile["sha256"]:
            raise ValueError("Evidence digest mismatch")
        self.data = json.loads(gzip.decompress(compressed))
        train, test = self.profile["ranges"]
        for rows, r in [(self.data["train"], train), (self.data["counts"], test)]:
            if [sum(x[-2] for x in rows), sum(x[-1] for x in rows)] != r[5:] or any(
                not 0 <= x[-1] <= x[-2] for x in rows
            ):
                raise ValueError("Evidence does not reconcile")
        if train[2] >= test[1] or any(not test[1] <= r[0] <= test[2] for r in self.data["counts"]):
            raise ValueError("Overlapping history and replay")
        self.start, self.end = test[1:3]
        self.model = groups(self.data["train"])
        self.meta = {
            "start": self.start,
            "end": self.end,
            "train": train,
            "test": test,
            "groups": self.model,
            "policies": POLICIES,
            "cohorts": COHORTS,
            "prior": PRIOR_WEIGHT,
            "multiple": RISK_MULTIPLE,
            "source": self.profile["ingestion"],
            "version": self.profile["content_sha256"][:12],
        }

    def run(self, start, end, speed, policy, cohort):
        if not self.start <= start <= end <= self.end:
            raise ValueError(f"Select dates between {self.start} and {self.end}.")
        if speed not in range(300, 1501, 100) or policy not in POLICIES or cohort not in COHORTS:
            raise ValueError("Unknown policy, cohort or speed.")
        begin = date.fromisoformat(start)
        days = {
            str(begin + timedelta(days=i)): {
                "date": str(begin + timedelta(days=i)),
                "total": 0,
                "labels": 0,
                "prompts": 0,
                "hits": 0,
                "fast": 0,
            }
            for i in range((date.fromisoformat(end) - begin).days + 1)
        }
        tallies = {name: [0, 0] for name in POLICIES}
        bygroup = [[0, 0, 0, 0] for _ in GROUPS]
        coverage = Counter()
        for day, reason, band, g, n, k in self.data["counts"]:
            if day not in days or not include(cohort, g, band):
                continue
            d = days[day]
            d["total"] += n
            d["labels"] += k
            coverage[reason] += n
            fast = band * 100 >= speed
            d["fast"] += n if fast else 0
            decisions = {
                "speed": fast,
                "context": fast or g == 3,
                "adaptive": fast or self.model[g]["active"],
            }
            bygroup[g][0] += n
            bygroup[g][1] += k
            for name, trigger in decisions.items():
                if trigger:
                    tallies[name][0] += n
                    tallies[name][1] += k
            if decisions[policy]:
                d["prompts"] += n
                d["hits"] += k
                bygroup[g][2] += n
                bygroup[g][3] += k
        total = sum(coverage.values())
        labels = sum(d["labels"] for d in days.values())
        policies = {name: summary(total, labels, *t) for name, t in tallies.items()}
        missing = Counter()
        for day, reason, n, k in self.data["excluded"]:
            if day in days:
                missing[reason] += n
                missing["labels"] += k
        flows = Counter()
        for day, rid, band, g, n in self.data["flows"]:
            if day in days and band * 100 >= speed and include(cohort, g, band):
                flows[rid] += n
        routes = []
        for rid, city, cc, lat, lon, to, code, y, x in self.data["routes"]:
            if flows[rid]:
                routes.append(
                    {
                        "id": rid,
                        "origin": city,
                        "cc": cc,
                        "lat": lat,
                        "lon": lon,
                        "destination": to,
                        "code": code,
                        "y": y,
                        "x": x,
                        "km": distance(lat, lon, y, x),
                        "count": flows[rid],
                    }
                )
        routes.sort(key=lambda r: (-r["count"], r["id"]))
        return {
            "settings": {
                "start": start,
                "end": end,
                "speed": speed,
                "policy": policy,
                "cohort": cohort,
            },
            "metrics": policies[policy],
            "policies": policies,
            "daily": list(days.values()),
            "coverage": dict(coverage),
            "excluded": dict(missing),
            "routes": routes,
            "segments": [dict(name=name, **summary(*bygroup[i])) for i, name in enumerate(GROUPS)],
        }
