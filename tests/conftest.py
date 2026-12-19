import os
import sys
import json
import wave
from io import BytesIO

import boto3
import pytest
from moto import mock_aws

ROOT = os.path.dirname(os.path.dirname(__file__))
sys.path.insert(0, os.path.join(ROOT, "backend"))

os.environ.update(AWS_ACCESS_KEY_ID="test", AWS_SECRET_ACCESS_KEY="test", AWS_DEFAULT_REGION="ap-south-1",
                  AWS_REGION="ap-south-1", TABLE_NAME="kahaani-test", MEDIA_BUCKET="kahaani-media-test",
                  MODEL_ID="test-model", AI_ENABLED="0")
for k in ("AWS_ENDPOINT_URL", "AWS_ENDPOINT_URL_S3", "AWS_ENDPOINT_URL_DYNAMODB"):
    os.environ.pop(k, None)


def make_wav(seconds=10.0, rate=16000, channels=1):
    out = BytesIO()
    n = int(seconds * rate)
    with wave.open(out, "wb") as w:
        w.setparams((channels, 2, rate, 0, "NONE", ""))
        w.writeframes(b"".join(((i * 7) % 20000 - 10000).to_bytes(2, "little", signed=True) for i in range(n)) * channels)
    return out.getvalue()


@pytest.fixture
def aws_env():
    with mock_aws():
        from shared import aws
        aws.reset()
        ddb = boto3.client("dynamodb", region_name="ap-south-1")
        ddb.create_table(TableName="kahaani-test", BillingMode="PAY_PER_REQUEST",
                         AttributeDefinitions=[{"AttributeName": "PK", "AttributeType": "S"},
                                               {"AttributeName": "SK", "AttributeType": "S"}],
                         KeySchema=[{"AttributeName": "PK", "KeyType": "HASH"},
                                    {"AttributeName": "SK", "KeyType": "RANGE"}])
        boto3.client("s3", region_name="ap-south-1").create_bucket(
            Bucket="kahaani-media-test", CreateBucketConfiguration={"LocationConstraint": "ap-south-1"})
        yield
        aws.reset()


class Api:
    """Calls the real Lambda handler with HTTP API v2 events and a controllable clock."""

    def __init__(self):
        from api import app
        self.app = app
        self.t = 1_800_000_000_000
        app.clock = lambda: self.t

    def call(self, method, path, body=None, token=None):
        event = {"requestContext": {"http": {"method": method}}, "rawPath": path,
                 "headers": {"authorization": f"Bearer {token}"} if token else {},
                 "body": json.dumps(body) if body is not None else None}
        r = self.app.handler(event)
        return r["statusCode"], json.loads(r["body"])

    def advance(self, ms):
        self.t += ms


@pytest.fixture
def api(aws_env):
    return Api()


class Game:
    """A room with a host and two players and one READY story, built through the real API."""

    def __init__(self, api):
        self.api = api
        s, b = api.call("POST", "/rooms", {"nickname": "Dadi"})
        assert s == 201
        self.room, self.invite, self.host = b["roomId"], b["invite"], b["session"]
        self.players = {}
        for name in ("Asha", "Ravi"):
            s, b = api.call("POST", f"/rooms/{self.room}/join", {"nickname": name, "invite": self.invite})
            assert s == 201, b
            self.players[name] = b["session"]
        self.path = f"/rooms/{self.room}"

    def host_call(self, method, sub, body=None):
        return self.api.call(method, self.path + sub, body, self.host)

    def make_story(self, seconds=10.0, split_ms=4820):
        s, b = self.host_call("POST", "/stories", {"language": "en-IN", "size": 400000})
        assert s == 201, b
        sid = b["storyId"]
        import boto3
        from shared import store
        story = store.get(self.room, f"STORY#{sid}")
        boto3.client("s3", region_name="ap-south-1").put_object(
            Bucket="kahaani-media-test", Key=story["incomingKey"], Body=__import__("conftest").make_wav(seconds))
        s, b = self.host_call("POST", f"/stories/{sid}/finish")
        assert s == 202, b
        s, b = self.host_call("POST", f"/stories/{sid}/approve", {
            "version": 1, "splitMs": split_ms, "title": "The Shimla Trip", "question": "What did Papa forget to pack?",
            "choices": {"A": "his wallet", "B": "his winter coat", "C": "the camera", "D": "the hotel keys"},
            "correctId": "B", "caption": "Papa forgot to pack"})
        assert s == 200, b
        self.sid = sid
        return sid

    def start_round(self):
        s, st = self.host_call("GET", "/state")
        s, b = self.host_call("POST", "/rounds", {"storyId": self.sid, "expectedRevision": st["revision"]})
        assert s == 201, b
        self.rid = b["roundId"]
        return b

    def open_voting(self):
        r = self.start_round()
        self.api.t = r["voteAt"] + 100
        return r

    def player(self, name, method, sub, body=None):
        return self.api.call(method, self.path + sub, body, self.players[name])


@pytest.fixture
def game(api):
    return Game(api)
