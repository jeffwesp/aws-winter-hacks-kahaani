"""boto3 clients. Local dev points them at moto via AWS_ENDPOINT_URL_<SERVICE>."""
import os
import boto3
from botocore.config import Config

_clients = {}


def reset():
    _clients.clear()


def client(name):
    if name not in _clients:
        region = os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION") or "ap-south-1"
        if name == "s3":
            local = bool(os.environ.get("AWS_ENDPOINT_URL_S3"))
            cfg = Config(signature_version="s3v4", s3={"addressing_style": "path" if local else "virtual"})
        elif name == "bedrock-runtime":
            # The draft validator can make two calls. Keep both under the worker's 90 s lease.
            cfg = Config(read_timeout=25, connect_timeout=5, retries={"total_max_attempts": 1})
        else:
            cfg = Config(retries={"max_attempts": 3})
        _clients[name] = boto3.client(name, region_name=region, config=cfg)
    return _clients[name]


def table_name():
    return os.environ["TABLE_NAME"]


def bucket():
    return os.environ["MEDIA_BUCKET"]


def ai_enabled():
    return os.environ.get("AI_ENABLED", "0") == "1"
