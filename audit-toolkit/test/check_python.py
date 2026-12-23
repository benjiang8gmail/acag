"""Works the toolkit's answers out a second way, in Python, and compares them.

    python3 -m venv env
    env/bin/pip install scipy numpy openpyxl python-docx holidays
    env/bin/python test/check_python.py [part of a name]

The formulas here were written from the standards and textbooks, not copied from
the app. SciPy and NumPy check the statistics, openpyxl and python-docx check
the file readers, and the holidays package checks the calendar.
"""
import base64
import csv
import io
import json
import math
import random
import subprocess
import sys
import time
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHECKS = []


def check(fn):
    CHECKS.append(fn)
    return fn


def ask(body, data=None):
    """Run JavaScript against the toolkit's engine. The data arrives as `data`."""
    script = (
        "const AT=require('./test/load.js').load();(async(data)=>{%s})(JSON.parse(require('fs').readFileSync(0,'utf8')))"
        ".then((v)=>process.stdout.write(JSON.stringify(v)),(e)=>{console.error(e);process.exit(1)})" % body
    )
    done = subprocess.run(["node", "-e", script], cwd=ROOT, input=json.dumps(data), capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(done.stderr[-1500:])
    return json.loads(done.stdout)


def cents(x):
    """Round to cents, half away from zero, the way ledgers do."""
    return float(Decimal(repr(round(x, 9))).quantize(Decimal("0.01"), ROUND_HALF_UP))


def close(a, b, within, what):
    assert abs(a - b) <= within, f"{what}: the app has {a!r}, Python has {b!r}"


# ------------------------------------------------------------- statistics


@check
def gamma_functions():
    """The gamma distribution against SciPy."""
    from scipy import special, stats

    shapes = [0.5, 1, 1.7, 2, 3, 5, 9.99, 10, 25, 60.5, 144, 500, 2000, 9000]
    points = [(a, float(x)) for a in shapes for p in (1e-6, 0.01, 0.1, 0.5, 0.9, 0.99, 1 - 1e-6) for x in [stats.gamma.ppf(p, a)]]
    levels = [(p, a) for a in shapes for p in (0.5, 0.63, 0.8, 0.9, 0.95, 0.975, 0.99, 0.999)]
    got = ask("return {p:data.points.map(([a,x])=>AT.gammaP(a,x)),q:data.levels.map(([p,a])=>AT.qgamma(p,a)),l:data.shapes.map(AT.lgamma)}", {"points": points, "levels": levels, "shapes": shapes})
    for (a, x), g in zip(points, got["p"]):
        close(g, float(special.gammainc(a, x)), 1e-10, f"P({a}, {x})")
    for (p, a), g in zip(levels, got["q"]):
        close(g / float(stats.gamma.ppf(p, a)), 1, 1e-10, f"quantile {p} for shape {a}")
    for a, g in zip(shapes, got["l"]):
        close(g, math.lgamma(a), 1e-10 * max(1, abs(math.lgamma(a))), f"log gamma of {a}")
    return f"{len(points) + len(levels) + len(shapes)} values"


@check
def sample_sizes():
    """Sample sizes: SciPy tries every size from 1 up."""
    import numpy as np
    from scipy import special

    r, plans = random.Random(16), []
    while len(plans) < 400:
        value, share = r.uniform(1e5, 5e8), r.choice([r.uniform(0.004, 0.05), r.uniform(0.05, 0.4)])
        plans.append({"value": value, "tolerable": value * share, "expected": value * share * r.choice([0, 0, r.uniform(0, 0.5)]), "confidence": r.choice([0.5, 0.63, 0.8, 0.86, 0.9, 0.95, 0.99])})
    for plan, got in zip(plans, ask("return data.map(AT.musSize)", plans)):
        n = np.arange(1, 20001)
        enough = special.gammainc(1 + n * plan["expected"] / plan["value"], n * plan["tolerable"] / plan["value"]) >= plan["confidence"]
        want = int(n[enough.argmax()]) if enough.any() else None
        assert got == want, f"{plan}: the app has {got}, SciPy has {want}"
    return f"{len(plans)} plans"


@check
def misstatement_limits():
    """The upper limit against the Stringer bound built from SciPy quantiles."""
    from scipy import stats

    r, cases = random.Random(530), []
    for _ in range(300):
        cases.append({"taints": [round(r.choice([r.uniform(0, 1), 1, r.uniform(0, 0.1)]), 6) for _ in range(r.choice([0, 1, 2, 5, 12]))], "interval": r.uniform(500, 2e6), "confidence": r.choice([0.8, 0.9, 0.95, 0.99])})
    for c, got in zip(cases, ask("return data.map((c)=>AT.musLimit(c.taints,c.interval,c.confidence))", cases)):
        taints = sorted(c["taints"], reverse=True)
        # Each misstatement adds the rise in the confidence factor, times how wrong the item was.
        bound = [stats.gamma.ppf(c["confidence"], k + 1) for k in range(len(taints) + 1)]
        want = c["interval"] * (bound[0] + sum((bound[i + 1] - bound[i]) * t for i, t in enumerate(taints)))
        close(got["upper"], want, 1e-7 * want, "upper limit")
        close(got["projected"], c["interval"] * sum(taints), 1e-6 * want, "projected misstatement")
        close(got["basic"] + got["projected"] + got["allowance"], got["upper"], 1e-6, "the three parts")
    return f"{len(cases)} limits"


@check
def random_numbers_and_selection():
    """The random numbers against NumPy, and the picks against cumulative sums."""
    import numpy as np

    def raw(seed, n):
        g = np.random.MT19937()
        g._legacy_seeding(seed)
        return g.random_raw(n)

    seeds = [0, 1, 5489, 20260630, 2**32 - 1]
    got = ask("return data.map((s)=>{const a=new AT.Random(s),b=new AT.Random(s);return{u:Array.from({length:1500},()=>a.uint32()),r:Array.from({length:50},()=>b.real())}})", seeds)
    for s, g in zip(seeds, got):
        assert g["u"] == [int(v) for v in raw(s, 1500)], f"seed {s}"
        assert g["r"] == np.random.RandomState(s).random_sample(50).tolist(), f"seed {s}, real numbers"

    r, cases = random.Random(8), []
    for _ in range(150):
        amounts = [cents(r.choice([r.expovariate(1 / 900), r.uniform(-300, 0), 0, r.uniform(1, 60000)])) for _ in range(r.randint(1, 400))]
        cases.append({"amounts": amounts, "interval": r.choice([r.uniform(100, 30000), float(r.randint(100, 30000))]), "seed": r.randrange(2**32)})
    answers = ask("return data.map((c)=>{const s=AT.musSelect(c.amounts.map((amount,i)=>({amount,i})),c.interval,c.seed);return{full:s.full.map((x)=>x.i),aside:s.aside.map((x)=>x.i),picks:s.picks.map((p)=>[p.item.i,p.hits]),start:s.start}})", cases)
    for c, got in zip(cases, answers):
        a, step = np.array(c["amounts"]), c["interval"] * 100
        assert got["full"] == np.flatnonzero(a >= c["interval"]).tolist() and got["aside"] == np.flatnonzero(a <= 0).tolist()
        left = np.flatnonzero((a > 0) & (a < c["interval"]))
        edges = np.cumsum(np.rint(a[left] * 100).astype(np.int64))
        # A draw above the largest multiple of the range is thrown away, so every start is equally likely.
        span, draws = max(1, int(step)), raw(c["seed"], 64)
        start = 1 + next(int(d) % span for d in draws if int(d) < 2**32 // span * span)
        close(got["start"], start / 100, 1e-9, "random start")
        hits = {}
        for k in range(int((edges[-1] - start) // step) + 1 if len(edges) and edges[-1] >= start else 0):
            i = int(left[np.searchsorted(edges, start + k * step - 1e-9)])
            hits[i] = hits.get(i, 0) + 1
        assert {i: h for i, h in got["picks"]} == hits, f"picks for seed {c['seed']}"
    return f"{len(seeds) * 1550} numbers and {len(cases)} samples"


@check
def outlier_scores():
    """The outlier score in planning analytics against SciPy."""
    import numpy as np
    from scipy import stats

    s = sample("analytics")
    groups = {}
    for entity, measure, value in s["inputs"]["peers"][1:]:
        groups.setdefault(measure, {})[entity] = value
    table = {(x["entity"], x["measure"]): x["score"] for x in s["tables"]["peers"]}
    for measure, values in groups.items():
        v = np.array(list(values.values()), dtype=float)
        scores = (v - np.median(v)) / stats.median_abs_deviation(v, scale="normal")
        for entity, want in zip(values, scores):
            close(table[(entity, measure)], want, 0.051, f"{entity}, {measure}")
    return f"{len(table)} scores"


# --------------------------------------------------------------- calendar


@check
def public_holidays():
    """Victorian public holidays against the holidays package."""
    import holidays

    years = range(2017, 2041)  # The rules changed in 2016 for Easter Sunday and for a Christmas Day on a Sunday.
    got = ask("return Object.fromEntries(data.map((y)=>[y,Object.fromEntries(AT.vicHolidays(y))]))", list(years))
    count = 0
    for y in years:
        theirs = {d.isoformat(): n for d, n in holidays.Australia(subdiv="VIC", years=y).items()}
        # The Friday before the AFL Grand Final and one-off days have no rule, so auditors add them in the settings.
        theirs = {d: n for d, n in theirs.items() if "Grand Final" not in n and "Mourning" not in n}
        ours = {d: n for d, n in got[str(y)].items() if d[:4] == str(y)}
        assert set(ours) == set(theirs), f"{y}: only in the app {sorted(set(ours) - set(theirs))}, only in the package {sorted((d, theirs[d]) for d in set(theirs) - set(ours))}"
        count += len(ours)
    return f"{count} days in {len(years)} years"


# ----------------------------------------------------------------- leases


@check
def lease_schedules():
    """Leases rolled forward month by month, then loaded into the tool as its register."""
    r, rows, wants = random.Random(16), [], []
    balance = date(2026, 6, 30)
    for i in range(400):
        gap = r.choice([1, 3, 6, 12])
        months = gap * r.randint(math.ceil(24 / gap), math.ceil(180 / gap))
        gone = r.randint(1, months - 1)  # months from the start to the balance date
        index = balance.year * 12 + balance.month - gone
        start = date(index // 12, index % 12 + 1, 1)
        last = start.year * 12 + start.month - 1 + months
        end = date(last // 12, last % 12 + 1, 1) - timedelta(days=1)
        pay, rate = cents(r.uniform(500, 90000)), round(r.uniform(0.005, 0.12), 4)
        rise, advance = r.choice([0, round(r.uniform(0.01, 0.06), 4)]), r.random() < 0.5
        costs, incentive = r.choice([0, cents(r.uniform(0, 20000))]), r.choice([0, cents(r.uniform(0, 400))])
        monthly = (1 + rate) ** (1 / 12) - 1
        due = {}
        for k in range(months // gap):
            due[k * gap if advance else (k + 1) * gap] = cents(pay * (1 + rise) ** (k * gap // 12))
        value = first = sum(a / (1 + monthly) ** t for t, a in due.items())
        history = {}
        for t in range(months + 1):
            # The end of month t. An arrears payment is made by then. An advance payment is made the next morning.
            if t:
                value += value * monthly
            if not advance:
                value -= due.get(t, 0)
            history[t] = value
            if advance:
                value -= due.get(t, 0)
        close(value, 0, 0.01, "the schedule ends at nil")
        paid = sum(a for t, a in due.items() if (gone - 12 <= t < gone if advance else gone - 12 < t <= gone) and t >= 0)
        opening = history[gone - 12] if gone > 12 else first
        cost, life = first + costs - incentive, (end - start).days + 1
        used, year = (balance - start).days + 1, (balance - max(start, date(2025, 7, 1))).days + 1
        want = {"liability": history[gone], "current": history[gone] - history.get(gone + 12, 0), "asset": cost * (1 - used / life), "interest": history[gone] - opening + paid, "dep": cost * year / life}
        wants.append(want)
        rows.append([f"L{i:03}", start.isoformat(), end.isoformat(), pay, {1: "Monthly", 3: "Quarterly", 6: "Half-yearly", 12: "Annually"}[gap], "Advance" if advance else "Arrears", rise, rate, costs, incentive, *(cents(want[k]) for k in ("liability", "current", "asset", "interest", "dep"))])
    header = ["Lease ID", "Start date", "End date", "First payment", "Frequency", "Paid in advance or arrears", "Fixed yearly increase", "Discount rate", "Direct costs and make-good", "Incentives received", "Lease liability", "Current part of the liability", "Right-of-use asset", "Interest expense", "Depreciation"]
    out = ask(
        "const t=AT.getTool('leases'),s={inputs:{leases:AT.loadRows(t.inputs[0],data.rows,{name:'x'})},settings:{tolerance:0.03,pct:0},entries:{}},{result,error}=AT.run(t,s,AT.sampleEngagement());"
        "return{error,rules:result.rules,wrong:result.exceptions.map((x)=>[x.rule,x.ref,x.detail,x.amount])}",
        {"rows": [header, *rows]},
    )
    wrong = [w for w in out["wrong"] if w[0] in ("liability", "current", "asset", "interest", "dep")]
    assert not out.get("error") and not wrong, wrong[:4]
    assert all(out["rules"][k]["tested"] == len(rows) for k in ("liability", "asset", "interest", "dep")), out["rules"]
    return f"{len(rows)} leases, five balances each"


# ------------------------------------------------ the samples, recalculated


def sample(tool):
    """A tool's made-up files and its results."""
    out = ask(
        "const t=AT.getTool(data),s=AT.loadSample(t),{result:r}=AT.run(t,s,AT.sampleEngagement());"
        "return{inputs:Object.fromEntries(Object.entries(s.inputs).map(([k,v])=>[k,v.rows])),tables:Object.fromEntries(r.tables.map((x)=>[x.id,x.rows])),metrics:Object.fromEntries(r.metrics.map((m)=>[m.label,m.value])),exceptions:r.exceptions}",
        tool,
    )
    return out


def records(rows):
    return [dict(zip(rows[0], r)) for r in rows[1:]]


def day(text):
    return date.fromisoformat(text)


def amounts(s, rule):
    return sorted(abs(x["amount"]) for x in s["exceptions"] if x["rule"] == rule)


@check
def pay_and_leave():
    """Every fortnight's pay and every leave balance."""
    s = sample("pay")
    rates = {}
    for x in records(s["inputs"]["rates"]):
        rates.setdefault(x["Classification"], []).append((x["Effective from"], x["Annual salary"]))
    wrong = {}
    for p in records(s["inputs"]["pay"]):
        steps = [a for a in sorted(rates.get(p["Classification"], [])) if a[0] <= p["Pay period end"]]
        if not steps:
            continue
        allowed = [cents(steps[-1][1] * p["FTE"] / 26.0893)]
        if len(steps) > 1 and (day(p["Pay period end"]) - day(steps[-1][0])).days < 14:
            allowed.append(cents(steps[-2][1] * p["FTE"] / 26.0893))
        off = p["Base pay"] - min(max(p["Base pay"], min(allowed)), max(allowed))
        if abs(off) > 1:
            wrong[p["Employee ID"]] = wrong.get(p["Employee ID"], 0) + off
    assert sorted(cents(abs(v)) for v in wrong.values()) == amounts(s, "rate"), (wrong, amounts(s, "rate"))

    annual = long = 0
    stay = [0.2, 0.3, 0.4, 0.55, 0.7, 0.8, 0.9]
    for x in records(s["inputs"]["leave"]):
        if x["Annual leave hours"] != "":
            annual += cents(x["Annual leave hours"] * x["Hourly rate"] * 1.15)
        if x["Long service leave hours"] == "":
            continue
        service = (date(2026, 6, 30) - day(x["Service start date"])).days / 365.25
        today = x["Long service leave hours"] * x["Hourly rate"] * 1.15
        # Vested leave is taken in 4 years on average. Other leave has to reach 7 years first.
        wait, chance = (4, 1) if service >= 7 else (7 - service, stay[int(service)])
        long += cents(today * chance * 1.0415**wait / 1.04844**wait)
    close(s["metrics"]["Leave liability recalculated"], annual + long, 0.05, "leave liability")
    return f"{len(s['inputs']['pay']) - 1} pays and {len(s['inputs']['leave']) - 1} people"


@check
def rates_and_commitments():
    """Every rates bill and every contract."""
    s = sample("rates")
    tariff = {x["Rating category"]: x for x in records(s["inputs"]["tariff"])}
    want, seen, wrong = 0, set(), []
    for b in records(s["inputs"]["bills"]):
        t = tariff.get(b["Rating category"])
        if b["Assessment number"] in seen or not t:
            seen.add(b["Assessment number"])
            continue
        seen.add(b["Assessment number"])
        bill = b["Service charges"]
        if t["Rate in the dollar"]:
            bill = cents(b["Property value"] * t["Rate in the dollar"]) + t["Fixed charge"] + b["Service charges"] - b["Rebates"]
        want += bill
        if abs(b["Amount billed"] - bill) > 1:
            wrong.append(cents(abs(b["Amount billed"] - bill)))
    close(s["metrics"]["Recalculated"], want, 0.05, "rates")
    assert sorted(wrong) == sorted(amounts(s, "calc") + amounts(s, "unbilled") + amounts(s, "exempt")), wrong

    c = sample("commitments")
    left, seen = 0, set()
    for x in records(c["inputs"]["contracts"]):
        if x["Contract number"] not in seen:
            left += cents(max(0, x["Contract value"] + x["Approved variations"] - x["Paid to date"] - x["Accrued at balance date"]) * 1.1)
        seen.add(x["Contract number"])
    close(c["metrics"]["Commitments recalculated"], left, 0.05, "commitments")
    return f"{len(s['inputs']['bills']) - 1} bills and {len(seen)} contracts"


@check
def estimate_models():
    """Present values, loss allowances and replacement costs."""
    s = sample("estimates")
    flows = [f for f in records(s["inputs"]["flows"]) if f["Years from valuation date"] >= 0]
    for shift, name in ((0, "As set"), (0.01, "Up 1.0%"), (-0.01, "Down 1.0%"), (0.005, "Up 0.5%")):
        value = sum(cents(f["Cash flow"] * math.exp(-f["Years from valuation date"] * math.log1p(0.045 + shift))) for f in flows)
        close(next(x["value"] for x in s["tables"]["sense"] if x["shift"] == name), value, 0.05, f"present value, {name}")
    debts, costs = records(s["inputs"]["debts"]), records(s["inputs"]["costs"])
    close(s["metrics"]["Loss allowance, rebuilt"], sum(cents(d["Balance"] * d["Loss rate used"]) for d in debts), 0.05, "loss allowance")
    close(s["metrics"]["Replacement cost, rebuilt"], sum(cents(c["Quantity"] * c["Unit rate"] / c["Useful life (years)"] * c["Remaining life (years)"]) for c in costs), 0.05, "replacement cost")
    return f"{len(flows)} cash flows, {len(debts)} debts, {len(costs)} buildings"


@check
def depreciation():
    """Straight-line depreciation for every asset held all year."""
    s = sample("assets")
    tested, wrong = 0, set()
    for a in records(s["inputs"]["register"]):
        moved = any(a[k] for k in ("Additions", "Disposals", "Transfers"))
        if a["Asset class"] == "Land" or moved or a["In-service date"] >= "2025-07-01":
            continue
        years, base = (a["Remaining life at start of year (years)"], a["Opening WDV"]) if a["Remaining life at start of year (years)"] else (a["Useful life (years)"], a["Gross value"])
        if not years:
            continue
        tested += 1
        want = base / years
        if abs(a["Depreciation"] - want) > max(500, want * 0.05):
            wrong.add(a["Asset ID"])
    found = {x["ref"].split(" · ")[0].split("/")[0] for x in s["exceptions"] if x["rule"] == "dep"}
    assert wrong <= found and len(found - wrong) <= 1, (wrong, found)
    return f"{tested} assets, {len(found)} differences"


# ------------------------------------------------------------------ files

TEXTS = ["Café Zoë", "O'Brien & Sons <Pty> \"Ltd\"", "tab\tinside", "two\nlines", "  spaced  ", "‘Quoted’ – dash", "00123", "=not a formula", "_x000D_", "日本語", "a" * 5000, "", "🏛 hall", "1/7/2026", "TRUE"]


@check
def reads_excel():
    """Workbooks written by openpyxl, read by the app."""
    import openpyxl

    r, book = random.Random(4), openpyxl.Workbook()
    ws, want = book.active, []
    ws.title = "Fund & trust's <1>"
    for n in range(600):
        row, shown = [], []
        for _ in range(8):
            kind = r.randrange(7)
            if kind == 0:
                v = r.choice(TEXTS[:-3]); cell = v
            elif kind == 1:
                v = round(r.uniform(-1e9, 1e9), 2); cell = v
            elif kind == 2:
                v = r.randrange(-(10**6), 10**6); cell = v
            elif kind == 3:
                v = date(1950, 1, 1) + timedelta(days=r.randrange(36000)); cell = v.isoformat()
            elif kind == 4:
                v = datetime(2026, 1, 1) + timedelta(minutes=r.randrange(500000)); cell = v.isoformat()[:16]
            elif kind == 5:
                v = r.random() < 0.5; cell = "TRUE" if v else "FALSE"
            else:
                v, cell = None, ""
            row.append(v); shown.append(cell)
        ws.append(row); want.append(shown)
        for c in ws[ws.max_row]:
            if c.value == "=not a formula":
                c.data_type = "s"  # openpyxl would write it as a formula.
    hidden = book.create_sheet("Hidden"); hidden.sheet_state = "hidden"; hidden["C3"] = 0.075; hidden["C3"].number_format = "0.0%"
    raw = io.BytesIO(); book.save(raw)
    got = ask("const b=await AT.openWorkbook(new Uint8Array(Buffer.from(data,'base64')));return{sheets:b.sheets.map((s)=>[s.name,s.hidden]),rows:(await b.readSheet(0)).rows,hidden:(await b.readSheet(1)).rows}", base64.b64encode(raw.getvalue()).decode())
    assert got["sheets"] == [["Fund & trust's <1>", False], ["Hidden", True]]
    assert got["hidden"][2][2] == "7.5%", got["hidden"]
    for n, (a, b) in enumerate(zip(got["rows"], want, strict=True)):
        a = a + [""] * (8 - len(a))
        for x, y in zip(a, b, strict=True):
            if isinstance(y, str) and "T00:00" in y:
                y = y[:10]
            assert x == y, f"row {n + 1}: the app read {x!r}, openpyxl wrote {y!r}"
    return f"{len(want) * 8} cells"


@check
def writes_excel():
    """Workpapers written by the app, opened by openpyxl."""
    import openpyxl

    out = ask(
        "const out={};for(const t of AT.tools){const s=AT.loadSample(t),{result}=AT.run(t,s,AT.sampleEngagement()),st={...AT.newToolState(),inputs:s.inputs,settings:s.settings,entries:s.entries,result,ranAt:'2026-09-11T10:05',ranBy:'Sam',ranWith:AT.VERSION};"
        "out[t.id]={file:Buffer.from(await AT.writeWorkbook(AT.workpaperSheets(t,st,AT.sampleEngagement()),{title:t.name})).toString('base64'),exceptions:result.exceptions.map((x)=>[x.ref,x.detail,x.amount])}}"
        "out.odd={file:Buffer.from(await AT.writeWorkbook([{name:'Odd',rows:data.map((t)=>[t,1.5,-2])}],{title:'Odd'})).toString('base64')};return out",
        TEXTS,
    )
    cells = 0
    for tool, x in out.items():
        book = openpyxl.load_workbook(io.BytesIO(base64.b64decode(x["file"])))
        cells += sum(1 for ws in book for row in ws.iter_rows() for c in row if c.value is not None)
        if tool == "odd":
            assert [[c.value or "" for c in row] for row in book["Odd"].iter_rows()] == [[t, 1.5, -2] for t in TEXTS], "odd text"
            assert all(c.data_type != "f" for row in book["Odd"].iter_rows() for c in row), "text that looks like a formula stays text"
            continue
        ws = book["Exceptions"]
        head = [str(c.value) for c in ws[1]]
        at = next(i for i, h in enumerate(head) if h.startswith("Amount"))
        rows = [[c.value for c in row] for row in ws.iter_rows(min_row=2)]
        assert len(rows) == len(x["exceptions"]), tool
        for row, (ref, detail, amount) in zip(rows, x["exceptions"], strict=True):
            assert ref in row and detail in row, (tool, row)
            assert row[at] is None or isinstance(row[at], (int, float)), (tool, row)
            close(row[at] or 0, amount or 0, 1e-9, f"{tool} {ref}")
    return f"{len(out)} workbooks, {cells:,} cells"


@check
def reads_word():
    """A Word report written by python-docx, read by the app."""
    import docx

    r, doc, want = random.Random(9), docx.Document(), []
    for n in range(40):
        if n % 5 == 0:
            text = f"Note {n // 5 + 1} Payables & receivables <{n}>"
            doc.add_heading(text, level=r.choice([1, 2, 3])); want.append(["p", text, True])
        elif n % 5 == 3:
            rows = [[r.choice(["", "Café “fund”", "1,234", "(5,678)", "–"]) for _ in range(4)] for _ in range(r.randint(2, 6))]
            t = doc.add_table(rows=len(rows), cols=4)
            for i, row in enumerate(rows):
                for j, v in enumerate(row):
                    t.cell(i, j).text = v
            rows[0][1:3] = ["Merged heading", ""]
            t.cell(0, 1).text = t.cell(0, 2).text = ""
            t.cell(0, 1).merge(t.cell(0, 2)).text = "Merged heading"
            want.append(["table", rows])
        else:
            p = doc.add_paragraph(f"Paragraph {n} "); p.add_run("in bold").bold = True; p.add_run(" and plain.")
            want.append(["p", f"Paragraph {n} in bold and plain.", False])
    raw = io.BytesIO(); doc.save(raw)
    got = ask("return (await AT.openDocument('draft.docx',new Uint8Array(Buffer.from(data,'base64')))).blocks.map((b)=>b.type==='p'?['p',b.text,!!b.heading]:['table',b.rows])", base64.b64encode(raw.getvalue()).decode())
    assert got == want, next((a, b) for a, b in zip(got, want) if a != b)
    return f"{len(want)} paragraphs and tables"


@check
def reads_and_writes_csv():
    """Delimited text both ways against Python's csv module."""
    r = random.Random(2)
    table = [[r.choice(TEXTS + ["1,234.50", "a;b", 'say "yes"', "5|6"]) for _ in range(5)] for _ in range(300)]
    table[0] = ["A", "B", "C", "D", "E"]
    for sep in ",;\t|":
        for quoting in (csv.QUOTE_MINIMAL, csv.QUOTE_ALL):
            out = io.StringIO(); csv.writer(out, delimiter=sep, quoting=quoting).writerows(table)
            got = ask("return AT.parseCSV(data).rows", out.getvalue())
            assert got == table, next((a, b) for a, b in zip(got, table) if a != b)
    numbers = [[-1234.5, 7, "plain"], [0.1, 1e15, "a,b\n\"c\""]]
    back = list(csv.reader(io.StringIO(ask("return AT.toCSV(data)", table + numbers), newline="")))
    # Text that a spreadsheet would run as a formula gets an apostrophe in front.
    assert back[: len(table)] == [[f"'{v}" if v[:1] in ("=", "\t") else v for v in row] for row in table]
    assert [[float(v) for v in row[:2]] for row in back[len(table):]] == [[-1234.5, 7], [0.1, 1e15]]
    return f"{len(table) * 5 * 8:,} cells"


# ----------------------------------------------------------------- runner


def main():
    want = sys.argv[1].lower() if len(sys.argv) > 1 else ""
    chosen = [f for f in CHECKS if want in f.__name__ or want in f.__doc__.lower()]
    failed = 0
    for f in chosen:
        start = time.perf_counter()
        try:
            print(f"ok    {f.__doc__} {f()} ({time.perf_counter() - start:.1f} s)")
        except Exception as e:  # noqa: BLE001 - show every failure, then carry on
            failed += 1
            print(f"FAIL  {f.__doc__}\n      {type(e).__name__}: {str(e)[:900]}")
    print(f"{failed} of {len(chosen)} checks failed" if failed else f"all {len(chosen)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
