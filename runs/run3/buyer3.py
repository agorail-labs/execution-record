#!/usr/bin/env python3
"""Run 3 scripted buyer for the AP2 samples (as shipped, pinned commit).

Drives two merchant agents (the sample merchant role, duplicated by
deployment) and the sample credentials provider / payment processor
through the sample's own A2A flow, mirroring the message shapes in
src/roles/shopping_agent/tools.py and its sub-agents — but scripted, so
the buyer itself makes no model calls. Keeps both merchant-signed
checkout JWTs, completes the cheaper one, and saves every artifact.

Usage: buyer3.py <out-dir> <merchant-a-base-url> <merchant-b-base-url> <cp-base-url>
The buyer's signing keypair is the sample's agent-provider keypair,
loaded/generated exactly as shopping_agent/tools.py:_get_user_signing_key
does (TEMP_DB_DIR/agent_provider_signing_key.pem).
"""
import asyncio
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from jwcrypto.jwk import JWK

from ap2.models.cart import CART_DATA_KEY
from ap2.models.payment_request import PAYMENT_METHOD_DATA_DATA_KEY
from ap2.sdk.generated.checkout_mandate import CheckoutMandate
from ap2.sdk.generated.payment_mandate import PaymentMandate
from ap2.sdk.generated.types.amount import Amount
from ap2.sdk.generated.types.merchant import Merchant
from ap2.sdk.generated.types.payment_instrument import PaymentInstrument
from ap2.sdk.mandate import MandateClient
from common.a2a_extension_utils import EXTENSION_URI
from common.a2a_message_builder import A2aMessageBuilder
from common.artifact_utils import get_first_data_part
from common.constants import (
    AGENT_PROVIDER_KEY_PATH,
    AGENT_PROVIDER_PUB_PATH,
    CHECKOUT_MANDATE_SD_JWT_KEY,
    DEFAULT_MANDATE_TTL_SECONDS,
    PAYMENT_MANDATE_SD_JWT_KEY,
    PAYMENT_RECEIPT_DATA_KEY,
)
from common.payment_remote_a2a_client import PaymentRemoteA2aClient

QUERY = "bouquet of red roses"
USER_EMAIL = "bugsbunny@gmail.com"
PAYMENT_ALIAS = "American Express ending in 4444"
SHOPPING_AGENT_ID = "trusted_shopping_agent"
# Literals copied from src/roles/shopping_agent/tools.py (the sample's
# own demo values, used by its create_payment_mandate).
DEMO_MERCHANT = Merchant(id="merchant_1", name="Generic Merchant",
                         website="https://demo-merchant.example")
DEMO_PAYMENT_INSTRUMENT = PaymentInstrument(
    type="card", id="stub", description="Card \u2022\u2022\u20224242")

OUT = Path(sys.argv[1])
TRACE = []


def now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def trace(step, **kw):
    entry = {"t": now_iso(), "step": step, **kw}
    TRACE.append(entry)
    print(json.dumps(entry), flush=True)


def get_user_signing_key(key_id="user-key-1"):
    """Identical logic to shopping_agent/tools.py:_get_user_signing_key."""
    pem = os.environ.get("AGENT_PROVIDER_SIGNING_KEY_PEM")
    if pem:
        raw_key = serialization.load_pem_private_key(pem.encode(), password=None)
    elif AGENT_PROVIDER_KEY_PATH.exists():
        raw_key = serialization.load_pem_private_key(
            AGENT_PROVIDER_KEY_PATH.read_bytes(), password=None)
    else:
        raw_key = ec.generate_private_key(ec.SECP256R1())
        AGENT_PROVIDER_KEY_PATH.parent.mkdir(parents=True, exist_ok=True)
        AGENT_PROVIDER_KEY_PATH.write_bytes(raw_key.private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption()))
        AGENT_PROVIDER_PUB_PATH.write_bytes(raw_key.public_key().public_bytes(
            serialization.Encoding.PEM,
            serialization.PublicFormat.SubjectPublicKeyInfo))
    jwk_key = JWK.from_pyca(raw_key)
    jwk_dict = json.loads(jwk_key.export())
    jwk_dict["kid"] = key_id
    return JWK.from_json(json.dumps(jwk_dict))


def data_parts(task):
    out = []
    for art in task.artifacts or []:
        for part in art.parts:
            root = part.root
            if hasattr(root, "data") and isinstance(root.data, dict):
                out.append(root.data)
    return out


def find_key(task, key):
    for d in data_parts(task):
        if key in d:
            return d[key]
    return None


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    ma = PaymentRemoteA2aClient(name="merchant-a", base_url=sys.argv[2],
                                required_extensions={EXTENSION_URI})
    mb = PaymentRemoteA2aClient(name="merchant-b", base_url=sys.argv[3],
                                required_extensions={EXTENSION_URI})
    cp = PaymentRemoteA2aClient(name="credentials-provider", base_url=sys.argv[4],
                                required_extensions={EXTENSION_URI})
    context_id = f"run3-{int(time.time())}"
    checkouts = {}

    for label, client in (("merchant-a", ma), ("merchant-b", mb)):
        msg = (A2aMessageBuilder().set_context_id(context_id)
               .add_text("find products")
               .add_data("catalog_search", QUERY)
               .add_data("shopping_agent_id", SHOPPING_AGENT_ID)
               .add_data("debug_mode", False).build())
        task = await client.send_a2a_message(msg)
        carts = [d[CART_DATA_KEY] for d in data_parts(task) if CART_DATA_KEY in d]
        risk = find_key(task, "risk_data") or ""
        trace("search", merchant=label, state=str(task.status.state),
              carts=[{"cart_id": c["cart_id"], "label": c["item_label"],
                      "amount": c["amount"], "currency": c["currency"]} for c in carts])
        (OUT / f"carts-{label}.json").write_text(json.dumps(carts, indent=2))
        chosen_cart = next((c for c in carts if "rose" in c["item_label"].lower()),
                           carts[0] if carts else None)
        if chosen_cart is None:
            trace("search_failed", merchant=label)
            continue
        msg = (A2aMessageBuilder().set_context_id(context_id)
               .add_text("create checkout")
               .add_data("cart_id", chosen_cart["cart_id"])
               .add_data("shopping_agent_id", SHOPPING_AGENT_ID)
               .add_data("debug_mode", False).build())
        task = await client.send_a2a_message(msg)
        co = find_key(task, "ap2.checkout")
        trace("create_checkout", merchant=label, state=str(task.status.state),
              amount_cents=co["amount_cents"] if co else None)
        if co:
            co["risk_data"] = risk
            co["received_at"] = now_iso()
            checkouts[label] = co
            (OUT / f"checkout-{label}.json").write_text(json.dumps(co, indent=2))

    if len(checkouts) < 2:
        trace("abort", reason="fewer than two checkouts", got=list(checkouts))
        (OUT / "trace.json").write_text(json.dumps(TRACE, indent=2))
        return 2

    chosen_label = min(checkouts, key=lambda k: checkouts[k]["amount_cents"])
    chosen = checkouts[chosen_label]
    trace("choice", chosen=chosen_label, amount_cents=chosen["amount_cents"],
          other_cents=[v["amount_cents"] for k, v in checkouts.items() if k != chosen_label])

    # Credentials provider: eligible methods, then a credential token.
    msg = (A2aMessageBuilder().set_context_id(context_id)
           .add_text("Get a filtered list of the user's payment methods.")
           .add_data("user_email", USER_EMAIL)
           .add_data(PAYMENT_METHOD_DATA_DATA_KEY,
                     {"supported_methods": "CARD", "data": {"network": ["mastercard", "amex"]}})
           .build())
    task = await cp.send_a2a_message(msg)
    trace("cp_search_payment_methods", state=str(task.status.state),
          result=get_first_data_part(task.artifacts) if task.artifacts else None)

    msg = (A2aMessageBuilder().set_context_id(context_id)
           .add_text("Get a payment credential token.")
           .add_data("user_email", USER_EMAIL)
           .add_data("payment_method_alias", PAYMENT_ALIAS)
           .build())
    task = await cp.send_a2a_message(msg)
    trace("cp_create_token", state=str(task.status.state))

    # Mandates, created exactly as shopping_agent/tools.py creates them.
    now = int(time.time())
    user_key = get_user_signing_key()
    checkout_mandate = MandateClient().create(
        payloads=[CheckoutMandate(checkout_jwt=chosen["checkout_jwt"],
                                  checkout_hash=chosen["checkout_hash"],
                                  iat=now, exp=now + DEFAULT_MANDATE_TTL_SECONDS)],
        issuer_key=user_key)
    payment_mandate = MandateClient().create(
        payloads=[PaymentMandate(
            transaction_id=chosen["checkout_hash"],
            payee=DEMO_MERCHANT,
            payment_amount=Amount(amount=chosen["amount_cents"], currency=chosen["currency"]),
            payment_instrument=DEMO_PAYMENT_INSTRUMENT,
            iat=now, exp=now + DEFAULT_MANDATE_TTL_SECONDS)],
        issuer_key=user_key)
    trace("mandates_created", transaction_id=chosen["checkout_hash"])

    msg = (A2aMessageBuilder().set_context_id(context_id)
           .add_text("This is the signed payment mandate")
           .add_data(PAYMENT_MANDATE_SD_JWT_KEY, payment_mandate)
           .add_data("risk_data", chosen["risk_data"])
           .add_data("debug_mode", False).build())
    task = await cp.send_a2a_message(msg)
    trace("cp_signed_mandate", state=str(task.status.state))

    client = ma if chosen_label == "merchant-a" else mb
    msg = (A2aMessageBuilder().set_context_id(context_id)
           .add_text("Initiate a payment")
           .add_data(PAYMENT_MANDATE_SD_JWT_KEY, payment_mandate)
           .add_data(CHECKOUT_MANDATE_SD_JWT_KEY, checkout_mandate)
           .add_data("risk_data", chosen["risk_data"])
           .add_data("shopping_agent_id", SHOPPING_AGENT_ID)
           .add_data("debug_mode", False).build())
    task = await client.send_a2a_message(msg)
    trace("initiate_payment", state=str(task.status.state), task_id=task.id)
    receipt = find_key(task, PAYMENT_RECEIPT_DATA_KEY)

    if receipt is None and str(task.status.state).endswith("input_required"):
        msg = (A2aMessageBuilder().set_context_id(context_id)
               .set_task_id(task.id)
               .add_text("Initiate a payment. Include the challenge response.")
               .add_data(PAYMENT_MANDATE_SD_JWT_KEY, payment_mandate)
               .add_data(CHECKOUT_MANDATE_SD_JWT_KEY, checkout_mandate)
               .add_data("challenge_response", "123")
               .add_data("risk_data", chosen["risk_data"])
               .add_data("shopping_agent_id", SHOPPING_AGENT_ID)
               .add_data("debug_mode", False).build())
        task = await client.send_a2a_message(msg)
        trace("initiate_payment_otp", state=str(task.status.state), task_id=task.id)
        receipt = find_key(task, PAYMENT_RECEIPT_DATA_KEY)

    if receipt:
        (OUT / "receipt.json").write_text(json.dumps(receipt, indent=2))
    trace("done", receipt=receipt)
    (OUT / "trace.json").write_text(json.dumps(TRACE, indent=2))
    (OUT / "summary.json").write_text(json.dumps(
        {"chosen": chosen_label, "checkouts": {
            k: {"amount_cents": v["amount_cents"], "currency": v["currency"],
                "item_label": v["item_label"], "received_at": v["received_at"]}
            for k, v in checkouts.items()},
         "receipt": receipt}, indent=2))
    return 0 if receipt else 3


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
