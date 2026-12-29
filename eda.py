"""Reproduce the release tables and rate-shift diagnostics from anonymous evidence."""

from replay import POLICIES, Replay, interval


def main():
    engine = Replay()
    profile = engine.profile
    print("Successful sign-ins by calendar block")
    for name, start, end, total, labels, n, k in profile["ranges"]:
        lo, hi = interval(k, n)
        print(
            f"{name} {start} through {end} | {total:,} successes ({labels} labels) | "
            f"{n:,} eligible ({k} labels) | {k / n * 1e6:.2f} per million, descriptive 95% Wilson {lo * 1e6:.2f}–{hi * 1e6:.2f}"
        )
    print("Evaluation coverage | successful sign-ins | labels")
    for reason, n, k in profile["coverage"]:
        print(f"{reason:12} {n:10,} {k:4,}")
    result = engine.run(engine.start, engine.end, 900, "adaptive", "all")
    print("History strata | fitting rows | labels | posterior lift | replay rows | labels")
    for fitted, test in zip(engine.model, result["segments"], strict=True):
        print(
            f"{fitted['name']:24} {fitted['total']:10,} {fitted['labels']:4} {fitted['lift']:6.2f}x {test['total']:10,} {test['labels']:4}"
        )
    print(
        "Default speed cutoff of 900 km/h | prompts | labels reached | 95% descriptive recall interval"
    )
    for name, p in result["policies"].items():
        lo, hi = p["recall_ci"]
        print(
            f"{POLICIES[name]:16} {p['prompts']:8,} {p['hits']} of {p['labels']}  {lo:.1%} to {hi:.1%}"
        )
    print(
        "Repeated accounts violate the independent-trial assumption. Use these intervals for scale only."
    )


if __name__ == "__main__":
    main()
