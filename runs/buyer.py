#!/usr/bin/env python3
"""Scripted buyer for the UCP reference merchant server.

No model calls. Talks plain REST to two local instances of the official
sample server, following the minimal flow the server's own tests use:
create checkout -> PUT fulfillment selection -> complete with the mock
payment handler's success token.

Modes:
  prepare  --out DIR : discover both, create + fulfil a checkout at each,
                       save the returned objects verbatim to DIR/state.json
  complete --state DIR : complete the cheaper checkout, save the raw
                       completion response to DIR/completion.json
"""
import argparse, json, sys, threading, time, uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import httpx

ITEM = "bouquet_roses"
MERCHANTS = [("merchant-a", 8182), ("merchant-b", 8183)]
RECEIVER_PORT = 8199
PROFILE_URL = f"http://127.0.0.1:{RECEIVER_PORT}/profile"
WEBHOOK_URL = f"http://127.0.0.1:{RECEIVER_PORT}/webhook"

AGENT_PROFILE = {
    "ucp": {
        "version": "2026-04-08",
        "capabilities": {
            "dev.ucp.shopping.checkout": [
                {"version": "2026-04-08", "config": {"webhook_url": WEBHOOK_URL}}
            ]
        },
    }
}


def start_receiver(statedir):
    """Serve the agent profile (which registers the webhook URL with the
    business, per routes/ucp_implementation.py extract_webhook_url) and
    capture signed order webhooks."""
    out = Path(statedir)

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            if self.path == "/profile":
                body = json.dumps(AGENT_PROFILE).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_response(404); self.end_headers()

        def do_POST(self):
            if self.path == "/webhook":
                length = int(self.headers.get("Content-Length", 0))
                raw = self.rfile.read(length)
                capture = {
                    "method": "POST",
                    "url": WEBHOOK_URL,
                    "headers": {k.lower(): v for k, v in self.headers.items()},
                    "body_raw": raw.decode("utf-8"),
                }
                (out / "webhook.json").write_text(json.dumps(capture, indent=2))
                self.send_response(200); self.end_headers()
            else:
                self.send_response(404); self.end_headers()

    server = ThreadingHTTPServer(("127.0.0.1", RECEIVER_PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def headers():
    return {
        "UCP-Agent": f'profile="{PROFILE_URL}"',
        "request-id": str(uuid.uuid4()),
        "idempotency-key": str(uuid.uuid4()),
        "Content-Type": "application/json",
    }


def fulfillment(li_id):
    return {
        "methods": [
            {
                "id": "method_1",
                "line_item_ids": [li_id],
                "type": "shipping",
                "destinations": [{"id": "dest_1", "address_country": "US"}],
                "selected_destination_id": "dest_1",
                "groups": [
                    {"id": "group_1", "line_item_ids": [li_id], "selected_option_id": "std-ship"}
                ],
            }
        ]
    }


def total_of(checkout):
    totals = checkout.get("totals") or []
    for t in totals:
        if t.get("type") == "total":
            return t["amount"]
    return totals[-1]["amount"] if totals else None


def prepare(outdir):
    start_receiver(outdir)
    out = {"item": ITEM, "merchants": {}}
    with httpx.Client(timeout=15, trust_env=False) as client:
        for name, port in MERCHANTS:
            base = f"http://127.0.0.1:{port}"
            consulted_at = now_iso()
            disc = client.get(f"{base}/.well-known/ucp", headers=headers())
            disc.raise_for_status()
            r = client.post(
                f"{base}/checkout-sessions",
                headers=headers(),
                json={
                    "line_items": [{"item": {"id": ITEM}, "quantity": 1}],
                    "buyer": {"first_name": "Scripted", "email": "buyer@example.com"},
                },
            )
            r.raise_for_status()
            created = r.json()
            sid = created["id"].split("/")[-1]
            li_id = created["line_items"][0]["id"]
            r = client.put(
                f"{base}/checkout-sessions/{sid}",
                headers=headers(),
                json={
                    "line_items": [{"id": li_id, "item": {"id": ITEM}, "quantity": 1}],
                    "fulfillment": fulfillment(li_id),
                },
            )
            r.raise_for_status()
            offer_obj = r.json()
            obtained_at = now_iso()
            out["merchants"][name] = {
                "port": port,
                "consulted_at": consulted_at,
                "discovery": disc.json(),
                "checkout_id": sid,
                "offer_object": offer_obj,
                "offer_obtained_at": obtained_at,
                "offer_total_minor": total_of(offer_obj),
            }
            print(f"{name}: checkout {sid} total {total_of(offer_obj)} status {offer_obj.get('status')}")
    Path(outdir, "state.json").write_text(json.dumps(out, indent=2))
    print("state saved")


def complete(statedir):
    start_receiver(statedir)
    state = json.loads(Path(statedir, "state.json").read_text())
    chosen_name = min(state["merchants"], key=lambda n: state["merchants"][n]["offer_total_minor"])
    m = state["merchants"][chosen_name]
    base = f"http://127.0.0.1:{m['port']}"
    payload = {
        "payment": {
            "instruments": [
                {
                    "id": "instr_1",
                    "handler_id": "mock_payment_handler",
                    "type": "card",
                    "display": {"brand": "Visa", "last_digits": "4242"},
                    "credential": {"type": "token", "token": "success_token"},
                }
            ]
        }
    }
    with httpx.Client(timeout=15, trust_env=False) as client:
        # Re-read the business's discovery profile from the same server
        # instance that will sign the webhook: the sample's webhook key
        # is ephemeral per startup, so the key published now is the one
        # that verifies the delivery.
        disc = client.get(f"{base}/.well-known/ucp", headers=headers())
        disc.raise_for_status()
        Path(statedir, "discovery-complete.json").write_text(
            json.dumps({"merchant": chosen_name, "discovery": disc.json()}, indent=2)
        )
        r = client.post(
            f"{base}/checkout-sessions/{m['checkout_id']}/complete",
            headers=headers(),
            json=payload,
        )
        r.raise_for_status()
        done = r.json()
    result = {
        "chosen_merchant": chosen_name,
        "completed_at": now_iso(),
        "completion_object": done,
    }
    Path(statedir, "completion.json").write_text(json.dumps(result, indent=2))
    print(f"completed at {chosen_name}: status={done.get('status')} order={done.get('order', {}).get('id')}")
    # The business delivers the signed order webhook at completion; wait
    # briefly for the capture file.
    for _ in range(20):
        if Path(statedir, "webhook.json").exists():
            print("signed order webhook captured")
            return
        time.sleep(0.5)
    print("WARNING: no webhook captured within 10s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["prepare", "complete"])
    ap.add_argument("--out")
    ap.add_argument("--state")
    a = ap.parse_args()
    if a.mode == "prepare":
        prepare(a.out)
    else:
        complete(a.state)
