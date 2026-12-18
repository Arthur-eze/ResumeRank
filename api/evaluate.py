from http.server import BaseHTTPRequestHandler
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from backend.evaluator import evaluate_submissions


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(length) if length > 0 else b"{}"
            body = json.loads(raw_body.decode("utf-8"))

            submissions = body.get("submissions") or []
            if not submissions:
                self._send_json(400, {"error": "Please upload at least one resume file or paste resume text."})
                return

            result = evaluate_submissions(
                submissions=submissions,
                existing_resumes=body.get("existingResumes") or [],
                job_keywords=body.get("jobKeywords") or "",
            )
            self._send_json(200, result)
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})

    def _send_json(self, status_code: int, data: dict):
        encoded = json.dumps(data).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)
