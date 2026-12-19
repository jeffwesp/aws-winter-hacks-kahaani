"""Run the real API Lambda handler locally: moto (S3 + DynamoDB) + a tiny HTTP→API Gateway v2 adapter.

    python scripts/local_server.py   # API on :8787, fake AWS on :5001
"""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backend"))
MOTO_PORT, API_PORT = 5001, int(os.environ.get("PORT", "8787"))
ORIGIN = os.environ.get("WEB_ORIGIN", "*")
os.environ.update(
    AWS_ACCESS_KEY_ID="local", AWS_SECRET_ACCESS_KEY="local", AWS_REGION="ap-south-1",
    AWS_DEFAULT_REGION="ap-south-1", TABLE_NAME="kahaani-local", MEDIA_BUCKET="kahaani-media-local",
    AWS_ENDPOINT_URL_S3=f"http://localhost:{MOTO_PORT}", AWS_ENDPOINT_URL_DYNAMODB=f"http://localhost:{MOTO_PORT}",
    AI_ENABLED="0",
)
os.environ["NO_PROXY"] = os.environ["no_proxy"] = "localhost,127.0.0.1"

import boto3  # noqa: E402
from moto.server import ThreadedMotoServer  # noqa: E402

moto = ThreadedMotoServer(port=MOTO_PORT, verbose=False)
moto.start()
ddb = boto3.client("dynamodb", region_name="ap-south-1", endpoint_url=f"http://localhost:{MOTO_PORT}")
ddb.create_table(TableName="kahaani-local", BillingMode="PAY_PER_REQUEST",
                 AttributeDefinitions=[{"AttributeName": "PK", "AttributeType": "S"},
                                       {"AttributeName": "SK", "AttributeType": "S"}],
                 KeySchema=[{"AttributeName": "PK", "KeyType": "HASH"}, {"AttributeName": "SK", "KeyType": "RANGE"}])
s3 = boto3.client("s3", region_name="ap-south-1", endpoint_url=f"http://localhost:{MOTO_PORT}")
s3.create_bucket(Bucket="kahaani-media-local", CreateBucketConfiguration={"LocationConstraint": "ap-south-1"})
s3.put_bucket_cors(Bucket="kahaani-media-local", CORSConfiguration={"CORSRules": [
    {"AllowedOrigins": ["*"], "AllowedMethods": ["GET", "PUT"], "AllowedHeaders": ["*"]}]})

from api import app  # noqa: E402


class Adapter(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", ORIGIN)
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()

    def _run(self):
        n = int(self.headers.get("Content-Length") or 0)
        event = {"requestContext": {"http": {"method": self.command}}, "rawPath": self.path.split("?")[0],
                 "headers": dict(self.headers), "body": self.rfile.read(n).decode() if n else None}
        r = app.handler(event)
        body = r["body"].encode()
        self.send_response(r["statusCode"])
        for k, v in r["headers"].items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self._cors(); self.end_headers(); self.wfile.write(body)

    do_GET = do_POST = do_DELETE = _run

    def log_message(self, *a):  # never log paths: they contain room ids
        pass


print(f"Kahaani local API on http://localhost:{API_PORT} (fake AWS on :{MOTO_PORT})", flush=True)
ThreadingHTTPServer(("0.0.0.0", API_PORT), Adapter).serve_forever()
