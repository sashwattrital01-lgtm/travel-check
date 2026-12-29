"""Export the very same scenario that the dashboard renders."""

import csv
from io import BytesIO, StringIO

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas

from replay import COHORTS, POLICIES


def csv_report(result):
    s = result["settings"]
    output = StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(
        [
            "date",
            "policy",
            "threshold_kmh",
            "cohort",
            "eligible",
            "labels",
            "prompts",
            "hits",
            "speed_prompts",
            "extra_prompts",
        ]
    )
    for d in result["daily"]:
        writer.writerow(
            [
                d["date"],
                s["policy"],
                s["speed"],
                s["cohort"],
                d["total"],
                d["labels"],
                d["prompts"],
                d["hits"],
                d["fast"],
                d["prompts"] - d["fast"],
            ]
        )
    return output.getvalue()


def pct(x):
    return "N/A" if x is None else f"{x:.3%}"


def pdf_report(result, meta):
    stream = BytesIO()
    c = Canvas(stream, pagesize=A4)
    c.setTitle("Travel Check | Policy replay")
    c.setAuthor("Travel Check")
    navy = "#102337"
    ink = "#172c3c"
    gray = "#485c6c"
    green = "#007958"

    def rect(x, y, w, h, color):
        c.setFillColor(HexColor(color))
        c.rect(x, y, w, h, fill=1, stroke=0)

    def label(x, y, text, size=10, color=gray, bold=False):
        c.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        c.setFillColor(HexColor(color))
        c.drawString(x, y, str(text))

    s = result["settings"]
    m = result["metrics"]
    rect(0, 700, A4[0], 142, navy)
    label(38, 803, "TRAVEL CHECK    /    POLICY REPLAY", 11, "#8ff3be", True)
    label(38, 756, f"{POLICIES[s['policy']]}   /   {s['speed']} km/h", 25, "#ffffff", True)
    label(
        38,
        725,
        f"{s['start']}   to   {s['end']}      |      {COHORTS[s['cohort']]}      |      Synthesized sign-ins",
        11,
        "#e2edf1",
    )
    for i, (title, value) in enumerate(
        [
            ("Eligible sign-ins", f"{m['total']:,}"),
            ("Prompts", f"{m['prompts']:,}"),
            ("Prompt rate", pct(m["rate"])),
            ("Labels reached", f"{m['hits']} of {m['labels']}"),
        ]
    ):
        label(38 + i * 132, 665, title)
        label(38 + i * 132, 638, value, 17, ink, True)
    label(38, 593, "Daily verification prompts", 14, ink, True)
    series = result["daily"]
    peak = max(d["prompts"] for d in series)
    w = 519 / len(series)
    for i, d in enumerate(series):
        for key, color in [("prompts", "#71d9b6"), ("fast", "#1b4c60")]:
            rect(38 + i * w, 478, max(1, w * 0.82), 90 * d[key] / max(peak, 1), color)
    rect(38, 477, 519, 1, "#acceca")
    label(38, 458, s["start"], 9)
    label(188, 458, f"Daily peak   {peak:,}     /     Dark bars show speed triggers", 9)
    label(499, 458, s["end"], 9)
    label(38, 418, "Policy comparison", 14, ink, True)
    for x, t in zip(
        [38, 188, 285, 378, 472], ["Policy", "Prompts", "Rate", "Reached", "Precision"], strict=True
    ):
        label(x, 392, t, 9)
    for i, (name, p) in enumerate(result["policies"].items()):
        y = 366 - i * 26
        if name == s["policy"]:
            rect(31, y - 7, 533, 24, "#e4f7ef")
        for x, t in zip(
            [38, 188, 285, 378, 472],
            [
                POLICIES[name],
                f"{p['prompts']:,}",
                pct(p["rate"]),
                f"{p['hits']} / {p['labels']}",
                pct(p["precision"]),
            ],
            strict=True,
        ):
            label(x, y, t, 10, ink, name == s["policy"])
    ci = m["recall_ci"]
    band = " to ".join(map(pct, ci)) if ci else "Unavailable without labels"
    label(38, 277, f"Recall, descriptive 95% Wilson interval    {band}", 10, green, True)
    label(
        38,
        254,
        f"Usable speed estimates   {result['coverage'].get('measured', 0):,} of {m['total']:,}.   Precision   {pct(m['precision'])}.",
    )
    label(38, 214, "Reading the evidence", 14, ink, True)
    for i, t in enumerate(
        [
            "Successful sign-ins only. First observations, time ties and their immediate successors are excluded.",
            "Speed needs two unique city matches and at least 100 km. Dual novelty adds a new country and",
            "device class together. Learned risk adds groups at or above 5x the smoothed training baseline.",
            "All policies use the same cohort. A reached label is a prompt opportunity, not a prevented incident.",
            "Rows can share an account. Intervals describe counts and do not establish statistical significance.",
            "Synthetic geography and timestamps cannot establish real movement. Scenario changes are exploratory.",
        ]
    ):
        label(38, 191 - i * 16, t, 9.5)
    rect(38, 84, 519, 1, "#cbdadb")
    label(
        38,
        62,
        "Wiefling et al. (2022)   /   RBA dataset   /   doi.org/10.5281/zenodo.6782156   /   GeoNames   /   CC BY 4.0",
        8.5,
    )
    label(
        38,
        45,
        f"Evidence {meta['version']}     |     History through {meta['train'][2]}     |     Offline evaluation",
        8.5,
    )
    c.showPage()
    c.save()
    return stream.getvalue()
