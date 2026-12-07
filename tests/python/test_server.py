import http.client
import json
import threading
import unittest

from cortexlab import server


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = server.bind(18765)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()

    def request(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        conn.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers or {})
        resp = conn.getresponse()
        data = resp.read()
        conn.close()
        return resp.status, data

    def test_status(self):
        status, data = self.request("GET", "/api/status")
        self.assertEqual(status, 200)
        self.assertIn("toolchains", json.loads(data))

    def test_static_ui(self):
        self.assertEqual(self.request("GET", "/")[0], 200)

    def test_path_traversal(self):
        self.assertEqual(self.request("GET", "/../cortexlab/server.py")[0], 404)
        self.assertEqual(self.request("GET", "/%2e%2e/cortexlab/server.py")[0], 404)
        self.assertEqual(self.request("GET", "/runtime/../cortexlab/server.py")[0], 404)

    def test_foreign_host_is_rejected(self):
        self.assertEqual(self.request("GET", "/", headers={"Host": "evil.example"})[0], 403)

    def test_post_needs_cortexlab_header(self):
        self.assertEqual(self.request("POST", "/api/fs/list", {})[0], 403)

    def test_post_from_other_origin_is_rejected(self):
        headers = {"X-CortexLab": "1", "Origin": "http://evil.example"}
        self.assertEqual(self.request("POST", "/api/fs/list", {}, headers)[0], 403)

    def test_post_from_ui(self):
        headers = {"X-CortexLab": "1", "Origin": f"http://127.0.0.1:{self.port}"}
        status, data = self.request("POST", "/api/fs/list", {}, headers)
        self.assertEqual(status, 200)
        self.assertIn("dirs", json.loads(data))


if __name__ == "__main__":
    unittest.main()
