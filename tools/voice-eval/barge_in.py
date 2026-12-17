"""Barge-in on real Tomcat: start a dry-run speech stream, stall, then reset the connection.

Usage: python3 -I barge_in.py <host> <port> <token-file>
The token is read from the file and never printed.
"""

import json
import socket
import struct
import sys
import time

host, port, token_path = sys.argv[1], int(sys.argv[2]), sys.argv[3]
with open(token_path, encoding="ascii") as f:
    token = f.read().strip()

body = json.dumps({"text": "α" * 100, "purpose": "answer"}, ensure_ascii=False).encode()
head = (
    f"POST /api/voice/speech HTTP/1.1\r\nHost: {host}:{port}\r\n"
    f"Authorization: Bearer {token}\r\nContent-Type: application/json\r\n"
    f"Content-Length: {len(body)}\r\nConnection: close\r\n\r\n"
).encode()

s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4096)  # small window, so the server has to wait for us
s.settimeout(5)
s.connect((host, port))
s.sendall(head + body)
first = s.recv(4096)
status = first.split(b"\r\n", 1)[0].decode("latin-1")
time.sleep(1)  # the user speaks over the voice after one second
s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))  # close with RST
s.close()
print(f"status={status!r} first_read={len(first)}")
