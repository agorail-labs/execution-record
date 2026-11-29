#!/usr/bin/env python3
"""Run 3 egress filter proxy (host side).

Accepts HTTP CONNECT only, only to generativelanguage.googleapis.com:443,
and chains the tunnel through the VM's upstream egress proxy (where the
credential surrogate is swapped for the real key). Everything else is
refused. Every CONNECT is logged with a timestamp — the log is the
run's record of model-service contact.

Usage: filter_proxy.py <listen-host> <listen-port> <upstream-host> <upstream-port> <log-path>
"""
import socket
import sys
import threading
from datetime import datetime, timezone

ALLOWED = {("generativelanguage.googleapis.com", 443)}


def log(path, msg):
    line = f"{datetime.now(timezone.utc).isoformat()} {msg}\n"
    with open(path, "a") as f:
        f.write(line)


def relay(a, b):
    try:
        while True:
            data = a.recv(65536)
            if not data:
                break
            b.sendall(data)
    except OSError:
        pass
    finally:
        try:
            b.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


def handle(client, upstream_host, upstream_port, log_path):
    try:
        client.settimeout(30)
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = client.recv(4096)
            if not chunk:
                client.close()
                return
            buf += chunk
        head, _, rest = buf.partition(b"\r\n\r\n")
        parts = head.split(b"\r\n")[0].decode("latin1").split(" ")
        if len(parts) < 2 or parts[0].upper() != "CONNECT":
            client.sendall(b"HTTP/1.1 405 Method Not Allowed\r\n\r\n")
            log(log_path, f"REFUSED non-CONNECT {parts[0] if parts else '?'}")
            client.close()
            return
        host, _, port_s = parts[1].partition(":")
        target = (host.lower(), int(port_s or "443"))
        if target not in ALLOWED:
            client.sendall(b"HTTP/1.1 403 Forbidden\r\n\r\n")
            log(log_path, f"REFUSED CONNECT {host}:{target[1]}")
            client.close()
            return
        up = socket.create_connection((upstream_host, upstream_port), timeout=30)
        up.sendall(f"CONNECT {host}:{target[1]} HTTP/1.1\r\nHost: {host}:{target[1]}\r\n\r\n".encode())
        ubuf = b""
        while b"\r\n\r\n" not in ubuf:
            chunk = up.recv(4096)
            if not chunk:
                raise OSError("upstream closed")
            ubuf += chunk
        status = ubuf.split(b"\r\n")[0].decode("latin1")
        if " 200" not in status:
            client.sendall(b"HTTP/1.1 502 Bad Gateway\r\n\r\n")
            log(log_path, f"UPSTREAM-FAILED CONNECT {host}:{target[1]} -> {status}")
            client.close()
            up.close()
            return
        client.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        log(log_path, f"ALLOWED CONNECT {host}:{target[1]}")
        if rest:
            up.sendall(rest)
        t = threading.Thread(target=relay, args=(client, up), daemon=True)
        t.start()
        relay(up, client)
        t.join(timeout=5)
        client.close()
        up.close()
    except Exception as e:  # noqa: BLE001
        log(log_path, f"ERROR {e}")
        try:
            client.close()
        except OSError:
            pass


def main():
    host, port, up_host, up_port, log_path = sys.argv[1], int(sys.argv[2]), sys.argv[3], int(sys.argv[4]), sys.argv[5]
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind((host, port))
    srv.listen(64)
    log(log_path, f"filter proxy listening on {host}:{port}, upstream {up_host}:{up_port}, allowlist {sorted(ALLOWED)}")
    while True:
        client, _ = srv.accept()
        threading.Thread(target=handle, args=(client, up_host, up_port, log_path), daemon=True).start()


if __name__ == "__main__":
    main()
