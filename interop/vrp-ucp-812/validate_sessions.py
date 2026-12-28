# Validate every session in cases.json against UCP's lodging booking schema
# pinned at commit 7358f35d075dcd28e4a4898d528c2897965160bf, using a local
# $id registry built from the downloaded schema files (data only). Offline.
# NOTE: this validates against the base booking schema (additionalProperties:
# true). It does NOT compose Rouiada's example offer-in-booking extension
# definition the way her check_ucp_format.py does; that difference is
# reported as a limitation in RESULTS.md.
import json, pathlib, sys
from jsonschema import Draft202012Validator
from jsonschema import RefResolver

root = pathlib.Path.home()/"workspace/dec28-programme/p1-ucp-812/work/ucp-7358f35-schemas/source/schemas"
store = {}
for p in root.rglob("*.json"):
    s = json.loads(p.read_text())
    if "$id" in s: store[s["$id"]] = s
booking = json.loads((root/"lodging/booking.json").read_text())
resolver = RefResolver(base_uri=booking["$id"], referrer=booking, store=store)
v = Draft202012Validator(booking, resolver=resolver)
cases = json.loads((pathlib.Path.home()/"workspace/dec28-programme/p1-ucp-812/work/vrp-fresh/examples/ucp-lodging/cases.json").read_text())
fail=0
for c in cases["cases"]:
    errs = sorted(v.iter_errors(c["session"]), key=lambda e: list(e.path))
    print(("FAIL " if errs else "ok   ")+c["name"]+(" :: "+"; ".join(f"{list(e.path)} {e.message}" for e in errs) if errs else ""))
    fail += bool(errs)
# negative control: a session without totals must be refused
c0 = cases["cases"][0]["session"]
broken = {k: val for k, val in c0.items() if k != "totals"}
errs = list(v.iter_errors(broken))
print(("ok   " if errs else "FAIL ")+"negative-control: session without totals refused" if errs else "negative-control FAILED: session without totals accepted")
if not errs: fail+=1
print(f"schema validation: {len(cases['cases'])-fail if fail<=len(cases['cases']) else 0} pass, failures={fail}")
sys.exit(1 if fail else 0)
