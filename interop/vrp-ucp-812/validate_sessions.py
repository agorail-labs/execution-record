#!/usr/bin/env python3
"""Validate the worked example's sessions against UCP's lodging booking schema.

Portable version (2026-12-31): no machine-specific paths. All inputs are
explicit arguments, so this runs from a clean checkout anywhere:

    git clone https://github.com/Universal-Commerce-Protocol/ucp   # schemas, pinned below
    git clone https://github.com/vacationrentalprotocol/vrp-spec    # cases.json + extension
    pip install jsonschema referencing
    python3 validate_sessions.py \
        --cases   <vrp-spec>/examples/ucp-lodging/cases.json \
        --schemas <ucp>/source/schemas \
        --extension <vrp-spec>/examples/ucp-lodging/offer-in-booking.schema.json

Pins: UCP schemas @ 7358f35d075dcd28e4a4898d528c2897965160bf
(schemas/lodging/booking.json); vrp-spec @
30781b39bcd358d046cda89e04aa36efa64e22a2 (examples/ucp-lodging/cases.json).

Two validations are kept SEPARATE, because they answer different questions:

1. BASE: every session against the pinned UCP base booking schema
   (additionalProperties: true). This checks the session's shape only —
   not its fidelity to any signed offer, and not the vrp_offer extension.
2. COMPOSED (only when --extension is given): sessions against the
   example's own composed definition — the base booking schema extended
   with the example `vrp_offer` member, composed the way the example's
   own checker composes it (a registry over the $ids of every schema
   file, plus the extension schema). Under the composed definition the
   `vrp_offer`-carrying session is checked WITH its extension member,
   and a malformed `vrp_offer` is refused — a check the base schema
   alone cannot make.

Negative controls (a validator that cannot fail shows nothing): a
session with `totals` removed must be refused under both schemas, and,
under the composed schema, a `vrp_offer` whose `jws` is not a compact
JWS must be refused.

This script does NOT verify any VRP signature (that is
verify_independent.mjs, under VRP's own EdDSA rules) and does NOT run
the execution-record checker (that is run.mjs). Schema validity,
signature validity, and historical-evidence grading are three separate
questions and are reported separately.
"""
import argparse, json, pathlib, sys

from jsonschema import Draft202012Validator


def load(path):
    return json.loads(pathlib.Path(path).read_text(encoding="utf-8"))


def build_registry(schemas_dir, extension_path=None):
    """Registry over the $id of every schema file under schemas_dir,
    plus the extension schema when given. Prefers the `referencing`
    library; falls back to a jsonschema RefResolver store."""
    schemas = {}
    for p in sorted(pathlib.Path(schemas_dir).rglob("*.json")):
        s = load(p)
        if "$id" in s:
            schemas[s["$id"]] = s
    extension = load(extension_path) if extension_path else None
    if extension is not None:
        schemas[extension["$id"]] = extension
    try:
        from referencing import Registry, Resource
        registry = Registry()
        for uri, schema in schemas.items():
            registry = registry.with_resource(uri, Resource.from_contents(schema))
        return registry, None, schemas, extension
    except ImportError:
        return None, schemas, schemas, extension


def make_validator(schema, registry, store):
    if registry is not None:
        return Draft202012Validator(schema, registry=registry)
    from jsonschema import RefResolver
    resolver = RefResolver(base_uri=schema.get("$id", ""), referrer=schema, store=store)
    return Draft202012Validator(schema, resolver=resolver)


def errors_of(validator, instance):
    return sorted(validator.iter_errors(instance), key=lambda e: list(e.path))


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--cases", required=True, help="path to the worked example's cases.json")
    ap.add_argument("--schemas", required=True, help="path to the UCP schemas directory (contains lodging/booking.json)")
    ap.add_argument("--extension", help="path to the example's offer-in-booking.schema.json; enables COMPOSED validation")
    args = ap.parse_args()

    cases = load(args.cases)["cases"]
    registry, store, schemas, extension = build_registry(args.schemas, args.extension)
    booking = load(pathlib.Path(args.schemas) / "lodging" / "booking.json")
    fail = 0

    print("== BASE: pinned UCP base booking schema ==")
    base_v = make_validator(booking, registry, store)
    for c in cases:
        errs = errors_of(base_v, c["session"])
        print(("FAIL " if errs else "ok   ") + c["name"] + (" :: " + "; ".join(f"{list(e.path)} {e.message}" for e in errs) if errs else ""))
        fail += bool(errs)
    broken = {k: v for k, v in cases[0]["session"].items() if k != "totals"}
    errs = errors_of(base_v, broken)
    print(("ok   " if errs else "FAIL ") + "negative-control: session without totals refused (base)")
    if not errs:
        fail += 1

    if extension is not None:
        print("== COMPOSED: base booking schema + example vrp_offer extension ==")
        composed = {"$ref": extension["$id"] + "#/$defs/dev.ucp.lodging.booking"}
        comp_v = make_validator(composed, registry, store)
        for c in cases:
            errs = errors_of(comp_v, c["session"])
            print(("FAIL " if errs else "ok   ") + c["name"] + (" :: " + "; ".join(f"{list(e.path)} {e.message}" for e in errs) if errs else ""))
            fail += bool(errs)
        errs = errors_of(comp_v, broken)
        print(("ok   " if errs else "FAIL ") + "negative-control: session without totals refused (composed)")
        if not errs:
            fail += 1
        carried = next(c for c in cases if c["name"] == "offer_carried_in_the_session")
        bad = json.loads(json.dumps(carried["session"]))
        bad["vrp_offer"] = {"format": "jws_compact", "jws": "not-a-compact-jws"}
        errs = errors_of(comp_v, bad)
        print(("ok   " if errs else "FAIL ") + "negative-control: malformed vrp_offer.jws refused (composed)")
        if not errs:
            fail += 1
        base_errs = errors_of(base_v, bad)
        print(f"note: the same malformed vrp_offer is {'refused' if base_errs else 'ACCEPTED'} under the base schema alone (additionalProperties: true) — the composed check is strictly stronger for the carried-offer case")

    print(f"schema validation: failures={fail}")
    return 1 if fail else 0


if __name__ == "__main__":
    sys.exit(main())
