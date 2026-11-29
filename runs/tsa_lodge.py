#!/usr/bin/env python3
"""Lodge a SHA-256 digest with a public RFC 3161 timestamping service.

STANDARD LIBRARY ALONE. Sends ONLY the digest (as the message imprint of
a TimeStampReq) — no record content leaves the machine. Runs outside the
isolated environment, because the isolated environment has no network.

Usage: tsa_lodge.py <digest_hex> <out_token.tsr>
Prints the raw response status; the token's generation time is read and
verified separately with openssl against the TSA's published certs.
"""
import sys, urllib.request

import os
TSA_URL = os.environ.get("TSA_URL", "https://freetsa.org/tsr")


def der_len(n):
    if n < 128:
        return bytes([n])
    b = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return bytes([0x80 | len(b)]) + b


def der(tag, content):
    return bytes([tag]) + der_len(len(content)) + content


def timestamp_req(digest: bytes) -> bytes:
    # AlgorithmIdentifier: sha256 OID 2.16.840.1.101.3.4.2.1 + NULL
    alg_id = der(0x30, der(0x06, bytes.fromhex("608648016503040201")) + der(0x05, b""))
    imprint = der(0x30, alg_id + der(0x04, digest))
    version = der(0x02, b"\x01")
    cert_req = der(0x01, b"\xff")
    return der(0x30, version + imprint + cert_req)


def main():
    digest = bytes.fromhex(sys.argv[1])
    assert len(digest) == 32, "digest must be SHA-256"
    req = urllib.request.Request(
        TSA_URL,
        data=timestamp_req(digest),
        headers={"Content-Type": "application/timestamp-query"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        body = resp.read()
        print(f"HTTP {resp.status}, {len(body)} bytes, content-type {resp.headers.get('Content-Type')}")
    with open(sys.argv[2], "wb") as f:
        f.write(body)
    print(f"token saved to {sys.argv[2]}")


if __name__ == "__main__":
    main()
