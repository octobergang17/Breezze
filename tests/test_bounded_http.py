import http.client
import socket
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler

from services.ytmusicapi_gateway.bounded_http import BoundedHTTPServer


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Length", "2")
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *args):
        pass


class ConnectionAdmissionTests(unittest.TestCase):
    def test_saturation_is_bounded_and_recovery_releases_slots(self):
        server = BoundedHTTPServer(("127.0.0.1", 0), Handler, max_connections=4)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        sockets = []
        def wait_active(expected):
            deadline = time.monotonic() + 3
            while time.monotonic() < deadline:
                if server.connection_stats()["active"] == expected:
                    return
                time.sleep(0.01)
            self.fail(str(server.connection_stats()))
        try:
            for _ in range(4):
                sock = socket.create_connection(server.server_address, timeout=2)
                sock.sendall(b"GET / HTTP/1.1\r\n")
                sockets.append(sock)
            wait_active(4)
            with socket.create_connection(server.server_address, timeout=2) as extra:
                extra.sendall(b"GET / HTTP/1.1\r\nHost: localhost\r\n\r\n")
                raw = extra.recv(4096)
                self.assertIn(b"503 Service Unavailable", raw)
                self.assertIn(b"Retry-After: 1", raw)
            self.assertEqual(server.connection_stats(), {
                "active": 4, "peak": 4, "rejected": 1, "limit": 4})
            for sock in sockets:
                sock.close()
            sockets.clear()
            wait_active(0)
            conn = http.client.HTTPConnection(*server.server_address, timeout=2)
            try:
                conn.request("GET", "/")
                response = conn.getresponse()
                self.assertEqual(response.status, 200)
                self.assertEqual(response.read(), b"ok")
            finally:
                conn.close()
            wait_active(0)
        finally:
            for sock in sockets:
                sock.close()
            server.shutdown()
            server.server_close()
            thread.join(2)

    def test_invalid_limits_fail_before_binding(self):
        for count in (0, 257, True):
            with self.assertRaises(ValueError):
                BoundedHTTPServer(("127.0.0.1", 0), Handler, max_connections=count)
