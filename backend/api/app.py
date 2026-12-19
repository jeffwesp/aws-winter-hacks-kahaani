"""Kahaani HTTP API: one Lambda behind an API Gateway HTTP API (payload v2)."""
import base64
import hashlib
import hmac
import json
import re
import secrets
import time
import unicodedata

from botocore.exceptions import ClientError

from shared import aws, store, wavsplit
from shared.recap import summarize
from shared.rules import CHOICE_IDS, mentions, normalize

ROOM_TTL_S = 24 * 3600
SESSION_TTL_S = 24 * 3600
LEAD_MS = 3000
VOTE_WINDOW_MS = 15000
POINTS = 100
MIN_SECONDS = 3
LANGUAGES = ("en-IN", "hi-IN")
UPLOAD_URL_TTL = 300
MEDIA_URL_TTL = 300
STALL_AFTER_MS = 30000
EMOJI = ("❤️", "😂", "🥹", "😮", "👏", "🔥")
LOVE = ("❤️", "👏", "🔥")
REACTION_MS = 4000
COOLDOWN_MS = 1000
EVENT_ID = re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}")


def now_ms():
    return int(time.time() * 1000)


clock = now_ms  # tests replace this


class ApiError(Exception):
    def __init__(self, status, code, message=""):
        super().__init__(message or code)
        self.status, self.code, self.message = status, code, message or code


class Ctx:
    def __init__(self, event):
        http = event["requestContext"]["http"]
        self.method, self.path = http["method"], event["rawPath"]
        self.headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
        self.raw_body = event.get("body") or ""
        if event.get("isBase64Encoded"):
            self.raw_body = base64.b64decode(self.raw_body).decode("utf-8", "replace")
        self.params = {}
        self.now = clock()
        self.meta = self.member = None

    def json(self):
        if len(self.raw_body) > 20000:
            raise ApiError(413, "too_large")
        if not self.raw_body:
            return {}
        try:
            body = json.loads(self.raw_body)
        except ValueError:
            raise ApiError(400, "bad_json")
        if not isinstance(body, dict):
            raise ApiError(400, "bad_json")
        return body


# ---------- helpers ----------

def digest(secret):
    return hashlib.sha256(secret.encode()).hexdigest()


def clean_nickname(v):
    if not isinstance(v, str):
        raise ApiError(422, "bad_nickname", "Nickname required")
    v = " ".join(v.split())
    if not 1 <= len(v) <= 24 or any(unicodedata.category(ch).startswith("C") for ch in v):
        raise ApiError(422, "bad_nickname", "Nickname must be 1-24 characters")
    return v


def new_session(room, member_id, now):
    secret = secrets.token_urlsafe(24)
    return f"{member_id}.{secret}", digest(secret), now // 1000 + SESSION_TTL_S


def load_room(c, room):
    meta = store.get(room, "META")
    if not meta or meta["expiresAt"] * 1000 <= c.now:
        raise ApiError(404, "room_not_found")
    c.meta = meta
    return meta


def authenticate(c, room):
    load_room(c, room)
    auth = c.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    member_id, _, secret = token.partition(".")
    if not member_id or not secret or len(token) > 200:
        raise ApiError(401, "unauthenticated")
    member = store.get(room, f"MEMBER#{member_id}")
    ok = bool(member) and hmac.compare_digest(member["sessionDigest"], digest(secret))
    if not ok or member["expiresAt"] * 1000 <= c.now:
        raise ApiError(401, "unauthenticated", "Session invalid or expired")
    c.member = member
    return member


def require_host(c):
    if c.member["role"] != "host":
        raise ApiError(403, "forbidden", "Host only")


def public_phase(meta, now):
    if meta["phase"] == "ACTIVE":
        if now < meta["voteAt"]:
            return "PLAYING"
        return "VOTING" if now < meta["closeAt"] else "CLOSING"
    return meta["phase"]


def sign_get(key, seconds=MEDIA_URL_TTL):
    return aws.client("s3").generate_presigned_url(
        "get_object", Params={"Bucket": aws.bucket(), "Key": key}, ExpiresIn=seconds
    )


def sign_put(key):
    return aws.client("s3").generate_presigned_url(
        "put_object",
        Params={"Bucket": aws.bucket(), "Key": key, "ContentType": "audio/wav"},
        ExpiresIn=UPLOAD_URL_TTL,
    )


def get_story(room, sid, member):
    story = store.get(room, f"STORY#{sid}")
    if not story or story["narratorId"] != member["id"] or story["status"] == "WITHDRAWN":
        raise ApiError(404, "story_not_found")
    return story


# ---------- rooms ----------

def create_room(c):
    body = c.json()
    nick = clean_nickname(body.get("nickname"))
    room, host_id = secrets.token_hex(6), "u" + secrets.token_hex(4)
    invite = secrets.token_urlsafe(16)
    token, sdigest, sexp = new_session(room, host_id, c.now)
    exp = c.now // 1000 + ROOM_TTL_S
    store.put({
        "PK": store.pk(room), "SK": "META", "hostId": host_id, "phase": "LOBBY", "revision": 1,
        "roundId": None, "playAt": 0, "voteAt": 0, "closeAt": 0, "expiresAt": exp,
        "inviteDigest": digest(invite), "createdAt": c.now,
    })
    store.put({
        "PK": store.pk(room), "SK": f"MEMBER#{host_id}", "id": host_id, "nickname": nick, "role": "host",
        "sessionDigest": sdigest, "expiresAt": min(sexp, exp), "joinedAt": c.now,
    })
    # The invite is the only thing that goes in the shared link; the host session stays private.
    return 201, {"roomId": room, "invite": invite, "session": token, "memberId": host_id}


def join_room(c):
    room = c.params["room"]
    meta = load_room(c, room)
    body = c.json()
    nick = clean_nickname(body.get("nickname"))
    invite = body.get("invite")
    if not isinstance(invite, str) or not hmac.compare_digest(meta["inviteDigest"], digest(invite)):
        raise ApiError(403, "bad_invite", "Invite link is not valid")
    if meta["phase"] != "LOBBY":
        raise ApiError(409, "game_started", "New players can only join in the lobby")
    members = store.query_prefix(room, "MEMBER#")
    if len(members) >= 12:
        raise ApiError(409, "room_full")
    if any(normalize(m["nickname"]) == normalize(nick) for m in members):
        raise ApiError(409, "nickname_taken", "That nickname is taken")
    mid = "u" + secrets.token_hex(4)
    token, sdigest, sexp = new_session(room, mid, c.now)
    store.put({
        "PK": store.pk(room), "SK": f"MEMBER#{mid}", "id": mid, "nickname": nick, "role": "player",
        "sessionDigest": sdigest, "expiresAt": min(sexp, meta["expiresAt"]), "joinedAt": c.now,
    })
    return 201, {"roomId": room, "session": token, "memberId": mid}


# ---------- reactions ----------

def recent_reactions(member, rid, now):
    # A member carries at most four recent events. DynamoDB TTL is asynchronous.
    return [e for e in member.get("recentReactions", [])
            if e["roundId"] == rid and now - REACTION_MS < e["at"] <= now]


def react(c):
    room, me, meta = c.params["room"], c.member, c.meta
    body = c.json()
    eid, emoji, rid = body.get("id"), body.get("emoji"), body.get("roundId")
    if not isinstance(eid, str) or not EVENT_ID.fullmatch(eid) or emoji not in EMOJI:
        raise ApiError(422, "bad_reaction", "Choose a reaction")
    if meta["phase"] == "RECAP" or meta["roundId"] != rid:
        raise ApiError(409, "stale_round", "The room has moved on")

    event = {"id": eid, "emoji": emoji, "memberId": me["id"], "at": c.now}
    recent = recent_reactions(me, rid, c.now) + [{**event, "roundId": rid}]
    receipt = f"REACTION#{eid}"
    # The receipt needs only enough data to verify a retry, not the reaction.
    signature = digest(f"{me['id']}:{rid}:{emoji}")
    table = aws.table_name()

    def row(sk):
        return {"TableName": table, "Key": store.ser({"PK": store.pk(room), "SK": sk})}

    # One conditional transaction makes the cooldown, retry receipt, live event
    # and award counters succeed together. A receipt never appears in a poll.
    actions = [
        {"ConditionCheck": {
            **row("META"), "ConditionExpression": "revision = :v AND phase = :p",
            "ExpressionAttributeValues": store.ser({":v": meta["revision"], ":p": meta["phase"]})}},
        {"Put": {"TableName": table,
                 "Item": store.ser({"PK": store.pk(room), "SK": receipt, "signature": signature,
                                    "at": c.now, "expiresAt": meta["expiresAt"]}),
                 "ConditionExpression": "attribute_not_exists(PK)"}},
        {"Update": {
            **row(me["SK"]), "UpdateExpression": "SET recentReactions = :recent, lastReactionAt = :now",
            "ConditionExpression": "attribute_exists(PK) AND "
                                   "(attribute_not_exists(lastReactionAt) OR lastReactionAt <= :limit)",
            "ExpressionAttributeValues": store.ser({":recent": recent, ":now": c.now, ":limit": c.now - COOLDOWN_MS})}},
    ]
    if rid:
        love = int(emoji in LOVE and me["role"] != "host")
        actions.append({"Update": {
            **row(f"ROUND#{rid}"), "ConditionExpression": "attribute_exists(PK)",
            "UpdateExpression": "ADD reactionCount :one, loveCount :love",
            "ExpressionAttributeValues": store.ser({":one": 1, ":love": love})}})
    try:
        aws.client("dynamodb").transact_write_items(TransactItems=actions)
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "TransactionCanceledException":
            raise
        replay = store.get(room, receipt)
        if replay:
            if replay["signature"] != signature:
                raise ApiError(409, "reaction_id_used", "Choose a new reaction")
            return 200, {**event, "at": replay["at"], "duplicate": True}
        if store.get(room, "META")["revision"] != meta["revision"]:
            raise ApiError(409, "stale_round", "The room has moved on")
        raise ApiError(429, "reaction_cooldown", "Wait a second before reacting again")
    return 200, {**event, "duplicate": False}


# ---------- stories ----------

def create_story(c):
    require_host(c)
    body = c.json()
    lang, size = body.get("language"), body.get("size")
    if lang not in LANGUAGES:
        raise ApiError(422, "bad_language", "Choose en-IN or hi-IN")
    if not isinstance(size, int) or isinstance(size, bool) or not 0 < size <= wavsplit.MAX_BYTES:
        raise ApiError(422, "bad_size", "Recording must be at most 45 seconds")
    room = c.params["room"]
    sid = "s" + secrets.token_hex(4)
    key = f"incoming/{room}/{sid}/{secrets.token_hex(8)}.wav"
    store.put({
        "PK": store.pk(room), "SK": f"STORY#{sid}", "id": sid, "narratorId": c.member["id"], "language": lang,
        "status": "UPLOADING", "version": 0, "incomingKey": key, "createdAt": c.now,
        "expiresAt": c.meta["expiresAt"],
    })
    return 201, {"storyId": sid, "upload": {"url": sign_put(key), "headers": {"Content-Type": "audio/wav"}}}


def finish_story(c):
    require_host(c)
    room, sid = c.params["room"], c.params["sid"]
    story = get_story(room, sid, c.member)
    if story["status"] != "UPLOADING":
        return 202, story_status(story)  # idempotent retry
    s3 = aws.client("s3")
    try:
        head = s3.head_object(Bucket=aws.bucket(), Key=story["incomingKey"])
    except ClientError:
        raise ApiError(409, "no_upload", "Upload the recording first")
    if head["ContentLength"] > wavsplit.MAX_BYTES:
        raise ApiError(422, "too_large", "Recording is too large")
    data = s3.get_object(Bucket=aws.bucket(), Key=story["incomingKey"])["Body"].read()
    try:
        frames = wavsplit.validate_wav(data)
    except ValueError as exc:
        raise ApiError(422, "bad_wav", str(exc))
    if frames < MIN_SECONDS * wavsplit.RATE:
        raise ApiError(422, "too_short", f"Recording must be at least {MIN_SECONDS} seconds")
    version = 1
    source = f"source/{room}/{sid}/v{version}.wav"
    # Freeze a validated copy under a key the client has no signed URL for.
    s3.put_object(Bucket=aws.bucket(), Key=source, Body=data, ContentType="audio/wav")
    s3.delete_object(Bucket=aws.bucket(), Key=story["incomingKey"])
    ai = aws.ai_enabled()
    job = f"kahaani-{sid}-v{version}"
    try:
        store.update(
            room, f"STORY#{sid}",
            "SET #s = :new, version = :v, sourceKey = :src, durationMs = :d, jobName = :j, processedAt = :t "
            "REMOVE incomingKey",
            {":new": "PROCESSING" if ai else "REVIEW", ":v": version, ":src": source,
             ":d": wavsplit.duration_ms(frames), ":j": job if ai else None, ":t": c.now, ":up": "UPLOADING"},
            condition="#s = :up", names={"#s": "status"},
        )
    except ClientError as exc:
        if store.is_conditional_failure(exc):
            return 202, story_status(store.get(room, f"STORY#{sid}"))
        raise
    if ai:
        try:
            aws.client("transcribe").start_transcription_job(
                TranscriptionJobName=job, LanguageCode=story["language"], MediaFormat="wav",
                Media={"MediaFileUri": f"s3://{aws.bucket()}/{source}"},
                OutputBucketName=aws.bucket(), OutputKey=f"transcripts/{room}/{sid}/v{version}.json",
            )
        except ClientError:
            store.update(room, f"STORY#{sid}", "SET #s = :r, aiError = :e",
                         {":r": "REVIEW", ":e": "transcription_unavailable", ":p": "PROCESSING"},
                         condition="#s = :p", names={"#s": "status"})
    return 202, story_status(store.get(room, f"STORY#{sid}"))


def story_status(story):
    return {"id": story["id"], "status": story["status"], "version": story["version"]}


def reconcile(room, story, now):
    """Called when the narrator refreshes. Never blocks the room; always leaves a manual route."""
    if story["status"] != "PROCESSING" or not aws.ai_enabled():
        return story
    try:
        job = aws.client("transcribe").get_transcription_job(TranscriptionJobName=story["jobName"])
        job = job["TranscriptionJob"]["TranscriptionJobStatus"]
    except ClientError:
        return story
    sid = story["id"]
    if job == "FAILED":
        try:
            store.update(room, f"STORY#{sid}", "SET #s = :r, aiError = :e",
                         {":r": "REVIEW", ":e": "transcription_failed", ":p": "PROCESSING"},
                         condition="#s = :p", names={"#s": "status"})
        except ClientError as exc:
            if not store.is_conditional_failure(exc):
                raise
        return store.get(room, f"STORY#{sid}")
    if job == "COMPLETED" and now - story.get("processedAt", now) > STALL_AFTER_MS and not story.get("retried"):
        try:
            store.update(room, f"STORY#{sid}", "SET retried = :t", {":t": True, ":p": "PROCESSING"},
                         condition="#s = :p AND attribute_not_exists(retried)", names={"#s": "status"})
        except ClientError as exc:
            if store.is_conditional_failure(exc):
                return story
            raise
        # Re-emit the S3 event by rewriting the transcript object onto itself, once.
        key = f"transcripts/{room}/{sid}/v{story['version']}.json"
        try:
            aws.client("s3").copy_object(Bucket=aws.bucket(), Key=key, CopySource={"Bucket": aws.bucket(), "Key": key},
                                         MetadataDirective="REPLACE", Metadata={"retry": "1"},
                                         ContentType="application/json")
        except ClientError:
            pass
    return story


def read_story(c):
    require_host(c)
    room, sid = c.params["room"], c.params["sid"]
    story = reconcile(room, get_story(room, sid, c.member), c.now)
    if story["status"] == "WITHDRAWN":
        raise ApiError(404, "story_not_found")
    out = {
        "id": sid, "status": story["status"], "version": story["version"], "language": story["language"],
        "durationMs": story.get("durationMs"), "draft": story.get("draft"), "title": story.get("title"),
        "approved": story.get("approved"), "aiError": story.get("aiError"),
        "manual": story["status"] in ("REVIEW", "READY") and not story.get("draft"),
        "canSkipAi": story["status"] == "PROCESSING" and c.now - story.get("processedAt", c.now) > 15000,
        "words": story.get("words"),
    }
    if story.get("sourceKey"):
        out["sourceUrl"] = sign_get(story["sourceKey"])  # narrator-only, for previewing both halves
    return 200, out


def validate_approval(body, story):
    if body.get("version") != story["version"]:
        raise ApiError(409, "stale_version", "The recording changed; reload")
    q, choices, cid = body.get("question"), body.get("choices"), body.get("correctId")
    title, split = body.get("title"), body.get("splitMs")
    caption = body.get("caption", "")
    if not isinstance(q, str) or not 5 <= len(q.strip()) <= 200:
        raise ApiError(422, "bad_question", "Question must be 5-200 characters")
    if not isinstance(choices, dict) or set(choices) != set(CHOICE_IDS):
        raise ApiError(422, "bad_choices", "Provide four choices A-D")
    if not all(isinstance(v, str) and 0 < len(v.strip()) <= 80 for v in choices.values()):
        raise ApiError(422, "bad_choices", "Each choice must be 1-80 characters")
    norm = {k: normalize(v) for k, v in choices.items()}
    if len(set(norm.values())) != 4 or "" in norm.values():
        raise ApiError(422, "bad_choices", "Choices must be four distinct options")
    if cid not in CHOICE_IDS:
        raise ApiError(422, "bad_correct", "Pick the correct answer")
    if not isinstance(title, str) or not 1 <= len(title.strip()) <= 60:
        raise ApiError(422, "bad_title", "Give the story a title (up to 60 characters)")
    if not isinstance(caption, str) or len(caption) > 300:
        raise ApiError(422, "bad_caption")
    if any(mentions(field, norm[cid]) for field in (q, title, caption)):
        raise ApiError(422, "spoiler", "Remove the answer from the title, caption or question.")
    if isinstance(split, bool) or not isinstance(split, int) or not 100 <= split <= story["durationMs"] - 100:
        raise ApiError(422, "bad_split", "Leave at least a tenth of a second on either side of the pause.")
    warnings = []
    words = story.get("words")
    if words:
        pre = " ".join(w[0] for w in words if w[2] <= split)
        if mentions(pre, norm[cid]):
            warnings.append("The correct answer may be audible before the cut.")
    return {"question": q.strip(), "choices": {k: v.strip() for k, v in choices.items()}, "correctId": cid,
            "title": title.strip(), "splitMs": split, "caption": caption.strip()}, warnings


def approve_story(c):
    require_host(c)
    room, sid = c.params["room"], c.params["sid"]
    story = get_story(room, sid, c.member)
    if story["status"] not in ("PROCESSING", "REVIEW", "READY"):
        raise ApiError(409, "bad_state", "Finish the upload first")
    approved, warnings = validate_approval(c.json(), story)
    s3 = aws.client("s3")
    data = s3.get_object(Bucket=aws.bucket(), Key=story["sourceKey"])["Body"].read()
    try:
        pre, end = wavsplit.split_wav(data, approved["splitMs"] / 1000)
    except ValueError as exc:
        raise ApiError(422, "bad_split", str(exc))
    base = f"clips/{room}/{sid}/v{story['version']}"
    tag = secrets.token_hex(4)  # every approval gets fresh keys so a frozen round never changes
    pk_, ek = f"{base}/preview-{tag}.wav", f"{base}/ending-{tag}.wav"
    s3.put_object(Bucket=aws.bucket(), Key=pk_, Body=pre, ContentType="audio/wav")
    s3.put_object(Bucket=aws.bucket(), Key=ek, Body=end, ContentType="audio/wav")
    try:
        store.update(
            room, f"STORY#{sid}",
            "SET #s = :ready, title = :t, approved = :a, previewKey = :pk, endingKey = :ek, previewMs = :pm",
            {":ready": "READY", ":t": approved["title"], ":a": approved, ":pk": pk_, ":ek": ek,
             ":pm": approved["splitMs"], ":v": story["version"], ":a1": "PROCESSING", ":a2": "REVIEW",
             ":a3": "READY"},
            condition="version = :v AND #s IN (:a1, :a2, :a3)", names={"#s": "status"},
        )
    except ClientError as exc:
        if store.is_conditional_failure(exc):
            s3.delete_objects(Bucket=aws.bucket(), Delete={"Objects": [{"Key": pk_}, {"Key": ek}]})
            raise ApiError(409, "stale_version", "The story changed; reload")
        raise
    return 200, {"id": sid, "status": "READY", "warnings": warnings}


def withdraw_story(c):
    require_host(c)
    room, sid = c.params["room"], c.params["sid"]
    story = get_story(room, sid, c.member)
    meta = store.get(room, "META")
    rnd = store.get(room, f"ROUND#{meta['roundId']}") if meta.get("roundId") else None
    current = rnd and rnd["storyId"] == sid
    if current and meta["phase"] in ("ACTIVE", "CLOSING"):
        raise ApiError(409, "in_play", "This story is being played right now")
    # Detach the current round before deleting it. A simultaneous start, reveal
    # or recap must win the revision check, or see the story as WITHDRAWN.
    update = "SET revision = revision + :one"
    values = {":one": 1, ":v": meta["revision"]}
    if current:
        update += ", phase = :lobby, roundId = :empty"
        values.update({":lobby": "LOBBY", ":empty": None})
    try:
        aws.client("dynamodb").transact_write_items(TransactItems=[
            {"Update": {
                "TableName": aws.table_name(), "Key": store.ser({"PK": store.pk(room), "SK": "META"}),
                "UpdateExpression": update, "ConditionExpression": "revision = :v",
                "ExpressionAttributeValues": store.ser(values)}},
            {"Update": {
                "TableName": aws.table_name(), "Key": store.ser({"PK": store.pk(room), "SK": f"STORY#{sid}"}),
                "ConditionExpression": "attribute_exists(PK)",
                "UpdateExpression": "SET #s = :w REMOVE draft, words, approved, title, previewKey, endingKey, sourceKey",
                "ExpressionAttributeNames": {"#s": "status"},
                "ExpressionAttributeValues": store.ser({":w": "WITHDRAWN"})}},
        ])
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "TransactionCanceledException":
            raise
        raise ApiError(409, "stale_revision", "The room changed. Try withdrawing again.")
    for r in store.query_prefix(room, "ROUND#"):
        if r["storyId"] == sid:
            store.delete(room, f"RESULT#{r['id']}")
            for vote in store.query_prefix(room, f"VOTE#{r['id']}#"):
                store.delete(room, vote["SK"])
            store.delete(room, f"ROUND#{r['id']}")
    s3, tc = aws.client("s3"), aws.client("transcribe")
    for prefix in ("incoming", "source", "transcripts", "clips"):
        pager = s3.get_paginator("list_objects_v2")
        for page in pager.paginate(Bucket=aws.bucket(), Prefix=f"{prefix}/{room}/{sid}/"):
            objs = [{"Key": o["Key"]} for o in page.get("Contents", [])]
            if objs:
                s3.delete_objects(Bucket=aws.bucket(), Delete={"Objects": objs})
    if story.get("jobName") and aws.ai_enabled():
        try:
            tc.delete_transcription_job(TranscriptionJobName=story["jobName"])
        except ClientError:
            pass
    return 200, {"id": sid, "status": "WITHDRAWN"}


# ---------- rounds ----------

def create_round(c):
    require_host(c)
    room = c.params["room"]
    body = c.json()
    sid, expected = body.get("storyId"), body.get("expectedRevision")
    if not isinstance(sid, str) or isinstance(expected, bool) or not isinstance(expected, int):
        raise ApiError(422, "bad_request")
    story = get_story(room, sid, c.member)
    if story["status"] != "READY":
        raise ApiError(409, "story_not_ready", "Approve the story first")
    members = store.query_prefix(room, "MEMBER#")
    if not [m for m in members if m["id"] != story["narratorId"]]:
        raise ApiError(409, "no_players", "Wait for at least one player to join")
    rid = "q" + secrets.token_hex(4)
    play_at = c.now + LEAD_MS
    vote_at = play_at + story["previewMs"]
    close_at = vote_at + VOTE_WINDOW_MS
    store.put({
        "PK": store.pk(room), "SK": f"ROUND#{rid}", "id": rid, "storyId": sid, "frozenVersion": story["version"],
        "title": story["title"], "question": story["approved"]["question"], "choices": story["approved"]["choices"],
        "correctId": story["approved"]["correctId"], "caption": story["approved"].get("caption", ""),
        "previewKey": story["previewKey"], "endingKey": story["endingKey"], "narratorId": story["narratorId"],
        "durationMs": story["durationMs"], "playAt": play_at,
        "expiresAt": c.meta["expiresAt"],
    })
    try:
        store.update(
            room, "META",
            "SET phase = :a, roundId = :r, playAt = :p, voteAt = :v, closeAt = :c, revision = :nr",
            {":a": "ACTIVE", ":r": rid, ":p": play_at, ":v": vote_at, ":c": close_at, ":nr": expected + 1,
             ":e": expected, ":l": "LOBBY", ":rv": "REVEAL"},
            condition="revision = :e AND (phase = :l OR phase = :rv)",
        )
    except ClientError as exc:
        store.delete(room, f"ROUND#{rid}")
        if store.is_conditional_failure(exc):
            raise ApiError(409, "stale_revision", "The room changed; reload")
        raise
    return 201, {"roundId": rid, "revision": expected + 1, "playAt": play_at, "voteAt": vote_at, "closeAt": close_at}


def cast_vote(c):
    room, rid = c.params["room"], c.params["rid"]
    option = c.json().get("optionId")
    meta = c.meta
    if meta.get("roundId") != rid:
        raise ApiError(409, "stale_round", "That round is over")
    rnd = store.get(room, f"ROUND#{rid}")
    if not rnd:
        raise ApiError(404, "round_not_found")
    me = c.member
    if me["id"] == rnd["narratorId"]:
        raise ApiError(403, "narrator_sits_out", "The storyteller does not vote")
    if not isinstance(option, str) or option not in rnd["choices"]:
        raise ApiError(422, "bad_choice")
    vote_sk = f"VOTE#{rid}#{me['id']}"
    existing = store.get(room, vote_sk)
    if existing:  # duplicate submission: the first accepted choice stands
        return 200, {"optionId": existing["optionId"], "receivedAt": existing["receivedAt"], "duplicate": True}
    if meta["phase"] != "ACTIVE" or not meta["voteAt"] <= c.now < meta["closeAt"]:
        raise ApiError(409, "voting_closed", "Voting is not open")
    try:
        aws.client("dynamodb").transact_write_items(TransactItems=[
            {"ConditionCheck": {
                "TableName": aws.table_name(), "Key": store.ser({"PK": store.pk(room), "SK": "META"}),
                "ConditionExpression": "roundId = :r AND phase = :a AND voteAt <= :n AND :n < closeAt",
                "ExpressionAttributeValues": store.ser({":r": rid, ":a": "ACTIVE", ":n": c.now})}},
            {"Put": {
                "TableName": aws.table_name(),
                "Item": store.ser({"PK": store.pk(room), "SK": vote_sk, "optionId": option, "receivedAt": c.now,
                                   "expiresAt": meta["expiresAt"]}),
                "ConditionExpression": "attribute_not_exists(PK)"}},
        ])
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") != "TransactionCanceledException":
            raise
        reasons = exc.response.get("CancellationReasons", [])
        if len(reasons) > 1 and reasons[1].get("Code") == "ConditionalCheckFailed":
            v = store.get(room, vote_sk)
            return 200, {"optionId": v["optionId"], "receivedAt": v["receivedAt"], "duplicate": True}
        raise ApiError(409, "voting_closed", "Voting is not open")
    return 200, {"optionId": option, "receivedAt": c.now, "duplicate": False}


def reveal(c):
    require_host(c)
    room, rid = c.params["room"], c.params["rid"]
    meta = c.meta
    if meta.get("roundId") != rid:
        raise ApiError(409, "stale_round")
    if meta["phase"] == "REVEAL":
        return 200, result_view(room, rid)  # retry gets the saved result
    if meta["phase"] not in ("ACTIVE", "CLOSING"):
        raise ApiError(409, "bad_state")
    if meta["phase"] == "ACTIVE":
        if c.now < meta["closeAt"]:
            raise ApiError(409, "voting_open", "Voting is still open")
        try:
            store.update(room, "META", "SET phase = :c, revision = revision + :one",
                         {":c": "CLOSING", ":a": "ACTIVE", ":one": 1, ":r": rid, ":n": c.now},
                         condition="phase = :a AND roundId = :r AND closeAt <= :n")
        except ClientError as exc:
            if not store.is_conditional_failure(exc):
                raise
    # Writes are frozen (phase != ACTIVE). Read committed votes with consistent reads.
    rnd = store.get(room, f"ROUND#{rid}")
    votes = {v["SK"].split("#", 2)[2]: v["optionId"] for v in store.query_prefix(room, f"VOTE#{rid}#")}
    players = [m for m in store.query_prefix(room, "MEMBER#") if m["id"] != rnd["narratorId"]]
    points = {m["id"]: POINTS if votes.get(m["id"]) == rnd["correctId"] else 0 for m in players}
    try:
        aws.client("dynamodb").transact_write_items(TransactItems=[
            {"Put": {"TableName": aws.table_name(),
                     "Item": store.ser({"PK": store.pk(room), "SK": f"RESULT#{rid}", "roundId": rid,
                                        "title": rnd["title"], "correctId": rnd["correctId"],
                                        "points": points, "answers": votes, "expiresAt": meta["expiresAt"]}),
                     "ConditionExpression": "attribute_not_exists(PK)"}},
            {"Update": {"TableName": aws.table_name(), "Key": store.ser({"PK": store.pk(room), "SK": "META"}),
                        "UpdateExpression": "SET phase = :rv, revision = revision + :one",
                        "ConditionExpression": "phase IN (:cl, :rv) AND roundId = :r",
                        "ExpressionAttributeValues": store.ser({":rv": "REVEAL", ":cl": "CLOSING", ":one": 1,
                                                                ":r": rid})}},
        ])
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") != "TransactionCanceledException":
            raise
        # Someone else finished scoring first: the saved result is the result.
    return 200, result_view(room, rid)


def result_view(room, rid):
    res = store.get(room, f"RESULT#{rid}")
    if not res:
        raise ApiError(409, "stale_round", "The room changed. Please try again.")
    names = {m["id"]: m["nickname"] for m in store.query_prefix(room, "MEMBER#")}
    return {
        "roundId": rid, "correctId": res["correctId"],
        "results": [{"id": mid, "nickname": names.get(mid, "?"), "choice": res["answers"].get(mid),
                     "points": p} for mid, p in res["points"].items()],
    }


def go_recap(c):
    require_host(c)
    room = c.params["room"]
    try:
        store.update(room, "META", "SET phase = :rc, revision = revision + :one",
                     {":rc": "RECAP", ":rv": "REVEAL", ":one": 1}, condition="phase = :rv")
    except ClientError as exc:
        if not store.is_conditional_failure(exc):
            raise
        if store.get(room, "META")["phase"] != "RECAP":
            raise ApiError(409, "bad_state", "Reveal the answer first")
    return 200, {"phase": "RECAP"}


def resume(c):
    require_host(c)
    room = c.params["room"]
    try:
        store.update(room, "META", "SET phase = :l, roundId = :empty, revision = revision + :one",
                     {":l": "LOBBY", ":rc": "RECAP", ":one": 1, ":empty": None},
                     condition="phase = :rc")
    except ClientError as exc:
        if not store.is_conditional_failure(exc):
            raise
        if store.get(room, "META")["phase"] != "LOBBY":
            raise ApiError(409, "bad_state", "Finish this round first")
    return 200, {"phase": "LOBBY"}


# ---------- state ----------

def get_state(c):
    room, meta, me = c.params["room"], c.meta, c.member
    phase = public_phase(meta, c.now)
    members = sorted(store.query_prefix(room, "MEMBER#"), key=lambda m: (m["joinedAt"], m["role"], m["id"]))
    rid = meta.get("roundId")
    events = [{"id": e["id"], "memberId": m["id"], "emoji": e["emoji"], "at": e["at"]}
              for m in members for e in recent_reactions(m, rid, c.now)]
    view = {
        "phase": phase, "revision": meta["revision"], "serverNow": c.now, "roomId": room,
        "me": {"id": me["id"], "nickname": me["nickname"], "role": me["role"]},
        "members": [{"id": m["id"], "nickname": m["nickname"], "role": m["role"]} for m in members],
        "reactions": [] if phase == "RECAP" else sorted(events, key=lambda e: e["at"])[-48:],
    }
    if me["role"] == "host":
        stories = [s for s in store.query_prefix(room, "STORY#") if s["status"] != "WITHDRAWN"]
        view["stories"] = [{"id": s["id"], "status": s["status"], "title": s.get("title")} for s in stories]
    if phase in ("LOBBY", "RECAP") or not rid:
        if phase == "RECAP":
            view["recap"] = summarize(members, store.query_prefix(room, "RESULT#"), store.query_prefix(room, "ROUND#"))
        return 200, view
    rnd = store.get(room, f"ROUND#{rid}")
    if not rnd:
        raise ApiError(409, "stale_round", "The story was withdrawn")
    view.update({"roundId": rid, "playAt": meta["playAt"], "voteAt": meta["voteAt"], "closeAt": meta["closeAt"],
                 "isNarrator": me["id"] == rnd["narratorId"], "title": rnd["title"]})
    mine = f"VOTE#{rid}#{me['id']}"
    if phase in ("VOTING", "CLOSING"):
        votes = store.query_prefix(room, f"VOTE#{rid}#")
        view["answeredCount"] = len(votes)
        vote = next((v for v in votes if v["SK"] == mine), None)
    else:
        vote = store.get(room, mine) if phase == "REVEAL" else None
    view["hasVoted"] = bool(vote)
    if vote:
        view["myChoice"] = vote["optionId"]
    if phase == "PLAYING":
        view["caption"] = rnd.get("caption", "")
        view["previewUrl"] = sign_get(rnd["previewKey"])
    elif phase in ("VOTING", "CLOSING"):
        view["caption"] = rnd.get("caption", "")
        view["question"], view["choices"] = rnd["question"], rnd["choices"]
    elif phase == "REVEAL":
        view.update({"question": rnd["question"], "choices": rnd["choices"], "caption": rnd.get("caption", ""),
                     "endingUrl": sign_get(rnd["endingKey"]), **result_view(room, rid)})
        view["answerText"] = rnd["choices"][rnd["correctId"]]
    return 200, view


# ---------- routing ----------

def _r(pattern):
    return re.compile("^" + pattern + "$")


R = "/rooms/(?P<room>[0-9a-f]{12})"
ROUTES = [
    ("POST", _r("/rooms"), create_room, False),
    ("POST", _r(R + "/join"), join_room, False),
    ("GET", _r(R + "/state"), get_state, True),
    ("POST", _r(R + "/reactions"), react, True),
    ("POST", _r(R + "/stories"), create_story, True),
    ("POST", _r(R + "/stories/(?P<sid>s[0-9a-f]+)/finish"), finish_story, True),
    ("GET", _r(R + "/stories/(?P<sid>s[0-9a-f]+)"), read_story, True),
    ("POST", _r(R + "/stories/(?P<sid>s[0-9a-f]+)/approve"), approve_story, True),
    ("DELETE", _r(R + "/stories/(?P<sid>s[0-9a-f]+)"), withdraw_story, True),
    ("POST", _r(R + "/rounds"), create_round, True),
    ("POST", _r(R + "/rounds/(?P<rid>q[0-9a-f]+)/votes"), cast_vote, True),
    ("POST", _r(R + "/rounds/(?P<rid>q[0-9a-f]+)/reveal"), reveal, True),
    ("POST", _r(R + "/recap"), go_recap, True),
    ("POST", _r(R + "/resume"), resume, True),
]


def respond(status, body):
    return {"statusCode": status, "headers": {"Content-Type": "application/json", "Cache-Control": "no-store"},
            "body": json.dumps(body)}


def handler(event, context=None):
    try:
        c = Ctx(event)
        if c.method == "OPTIONS":  # CORS preflight: API Gateway adds the CORS headers, we just must not 405
            return {"statusCode": 204, "headers": {}, "body": ""}
        path_known = False
        for method, rx, fn, authed in ROUTES:
            m = rx.match(c.path)
            if not m:
                continue
            path_known = True
            if method != c.method:
                continue
            c.params = m.groupdict()
            if authed:
                authenticate(c, c.params["room"])
            status, body = fn(c)
            return respond(status, body)
        raise ApiError(405 if path_known else 404, "method_not_allowed" if path_known else "not_found")
    except ApiError as exc:
        return respond(exc.status, {"error": exc.code, "message": exc.message})
    except Exception as exc:  # log the type only: never bodies, tokens or signed URLs
        code = getattr(exc, "response", {}).get("Error", {}) if isinstance(exc, ClientError) else {}
        print(f"unhandled {type(exc).__name__} {code.get('Code', '')}")
        return respond(500, {"error": "server_error"})
