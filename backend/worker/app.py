"""Worker: transcript JSON lands in S3 → Bedrock Converse → validated draft for the narrator."""
import json
import os
import re
import time
from urllib.parse import unquote_plus

from botocore.exceptions import ClientError

from shared import aws, store
from shared.rules import DraftError, generate_draft, numbered_words, validate_timeline

KEY_RE = re.compile(r"^transcripts/(?P<room>[0-9a-f]{12})/(?P<sid>s[0-9a-f]+)/v(?P<ver>\d+)\.json$")
LEASE_MS = 90_000


def now_ms():
    return int(time.time() * 1000)


clock = now_ms


def converse(system, user_text):
    resp = aws.client("bedrock-runtime").converse(
        modelId=os.environ["MODEL_ID"].strip(),
        system=[{"text": system}],
        messages=[{"role": "user", "content": [{"text": user_text}]}],
        inferenceConfig={"maxTokens": 700, "temperature": 0.3},
    )
    blocks = resp["output"]["message"]["content"]
    return "".join(b.get("text", "") for b in blocks)


def process(room, sid, version):
    """Returns a short outcome string (also used by tests)."""
    now = clock()
    sk = f"STORY#{sid}"
    try:  # claim the work: one worker per story version, with a short lease
        story = store.update(
            room, sk, "SET lease = :until",
            {":until": now + LEASE_MS, ":p": "PROCESSING", ":v": version, ":n": now, ":sec": now // 1000},
            condition="#s = :p AND version = :v AND expiresAt > :sec AND (attribute_not_exists(lease) OR lease < :n)",
            names={"#s": "status"}, return_item=True)
    except ClientError as exc:
        if store.is_conditional_failure(exc):
            return "ignored"
        raise
    obj = aws.client("s3").get_object(Bucket=aws.bucket(), Key=f"transcripts/{room}/{sid}/v{version}.json")
    try:
        words = numbered_words(json.loads(obj["Body"].read()))
        validate_timeline(words, story["durationMs"])
    except (ValueError, TypeError, OverflowError, KeyError, AttributeError):
        words = []  # Corrupt or out-of-bounds times must not become clickable word targets.
    draft, error = None, None
    model = os.environ.get("MODEL_ID", "").strip()
    try:
        # Transcription is useful independently. No Bedrock client or request
        # when the stack intentionally leaves ModelId empty.
        if model:
            draft = generate_draft(words, converse, duration_ms=story["durationMs"])
    except DraftError as exc:
        error = "no_draft"
        print(f"draft rejected: {exc}")  # reason only, never transcript text
    except Exception as exc:  # model access, bad config, timeouts: always leave a manual route
        error = "model_unavailable"
        # No service messages, transcript, request body, account ARN or signed URL in logs.
        response = exc.response if isinstance(exc, ClientError) else {}
        meta = response.get("ResponseMetadata", {})
        print(json.dumps({"event": "bedrock_converse_failed", "region": os.environ.get("AWS_REGION"),
                          "model": "[arn]" if model.startswith("arn:") else model,
                          "code": response.get("Error", {}).get("Code", type(exc).__name__),
                          "status": meta.get("HTTPStatusCode"), "requestId": meta.get("RequestId")}))
    values = {":r": "REVIEW", ":p": "PROCESSING", ":v": version, ":w": words,
              ":until": now + LEASE_MS, ":sec": clock() // 1000}
    if draft:
        expr = "SET #s = :r, words = :w, draft = :d REMOVE lease"
        values[":d"] = draft
    else:
        expr = "SET #s = :r, words = :w, aiError = :e REMOVE lease"
        values[":e"] = error
    try:  # a late result after manual approval fails this condition and is dropped
        store.update(room, sk, expr, values, condition="#s = :p AND version = :v AND lease = :until AND expiresAt > :sec",
                     names={"#s": "status"})
    except ClientError as exc:
        if store.is_conditional_failure(exc):
            return "stale"
        raise
    return "draft" if draft else "manual"


def handler(event, context=None):
    outcomes = []
    for rec in event.get("Records", []):
        key = unquote_plus(rec["s3"]["object"]["key"])
        m = KEY_RE.match(key)
        if not m:  # new audio files and anything else never trigger work
            outcomes.append("skipped")
            continue
        outcomes.append(process(m["room"], m["sid"], int(m["ver"])))
    return outcomes
