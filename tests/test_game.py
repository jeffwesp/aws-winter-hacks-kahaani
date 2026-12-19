"""One test per row of the guide's page 13 table, plus access control."""
import json
import boto3
import pytest
from shared import store

def audio_keys(game):
    s3 = boto3.client("s3", region_name="ap-south-1")
    return [o["Key"] for o in s3.list_objects_v2(Bucket="kahaani-media-test").get("Contents", [])]


def test_full_round_scores_once(game):
    game.make_story()
    r = game.open_voting()
    assert game.player("Asha", "POST", f"/rounds/{game.rid}/votes", {"optionId": "B"})[0] == 200
    assert game.player("Ravi", "POST", f"/rounds/{game.rid}/votes", {"optionId": "D"})[0] == 200
    game.api.t = r["closeAt"] + 10
    s, res = game.host_call("POST", f"/rounds/{game.rid}/reveal")
    assert s == 200 and res["correctId"] == "B"
    pts = {x["nickname"]: x["points"] for x in res["results"]}
    assert pts == {"Asha": 100, "Ravi": 0}  # narrator has no score
    assert "Dadi" not in pts


def test_narrator_cannot_vote(game):
    game.make_story(); game.open_voting()
    s, b = game.host_call("POST", f"/rounds/{game.rid}/votes", {"optionId": "A"})
    assert s == 403


def test_tap_twice_first_choice_stands(game):
    game.make_story(); game.open_voting()
    v = f"/rounds/{game.rid}/votes"
    assert game.player("Asha", "POST", v, {"optionId": "B"})[1]["duplicate"] is False
    s, b = game.player("Asha", "POST", v, {"optionId": "A"})
    assert s == 200 and b["optionId"] == "B" and b["duplicate"] is True
    assert len(store.query_prefix(game.room, f"VOTE#{game.rid}#")) == 1


def test_vote_too_late_and_too_early(game):
    game.make_story(); r = game.start_round()
    v = f"/rounds/{game.rid}/votes"
    assert game.player("Asha", "POST", v, {"optionId": "B"})[0] == 409  # still playing the preview
    game.api.t = r["closeAt"]
    assert game.player("Asha", "POST", v, {"optionId": "B"})[0] == 409
    assert store.query_prefix(game.room, "VOTE#") == []


def test_stale_round_and_bad_choice(game):
    game.make_story(); game.open_voting()
    assert game.player("Asha", "POST", "/rounds/qdeadbeef/votes", {"optionId": "B"})[0] == 409
    assert game.player("Asha", "POST", f"/rounds/{game.rid}/votes", {"optionId": "E"})[0] == 422


def test_refresh_keeps_vote_and_deadline(game):
    game.make_story(); r = game.open_voting()
    game.player("Asha", "POST", f"/rounds/{game.rid}/votes", {"optionId": "C"})
    s, st = game.player("Asha", "GET", "/state")
    assert st["phase"] == "VOTING" and st["hasVoted"] and st["myChoice"] == "C"
    assert st["closeAt"] == r["closeAt"] and st["serverNow"] == game.api.t


def test_state_never_leaks_before_reveal(game):
    game.make_story(); r = game.start_round()
    game.api.t = r["playAt"] + 100
    s, playing = game.player("Asha", "GET", "/state")
    assert playing["phase"] == "PLAYING" and "previewUrl" in playing and "choices" not in playing
    game.api.t = r["voteAt"] + 1
    s, voting = game.player("Asha", "GET", "/state")
    blob = json.dumps(voting)
    for forbidden in ("correctId", "endingUrl", "endingKey", "sourceKey", "transcript", "words", "source/", "ending-"):
        assert forbidden not in blob, forbidden
    assert "correctId" not in voting and "endingUrl" not in voting and "previewUrl" not in voting
    assert voting["choices"]["B"] == "his winter coat"  # choices are shown, the answer id is not


def test_players_cannot_see_stories_or_upload(game):
    game.make_story()
    assert game.player("Asha", "GET", f"/stories/{game.sid}")[0] == 403
    assert game.player("Asha", "POST", "/stories", {"language": "en-IN", "size": 1000})[0] == 403
    assert game.player("Asha", "POST", "/rounds", {"storyId": game.sid, "expectedRevision": 1})[0] == 403
    assert "stories" not in game.player("Asha", "GET", "/state")[1]


def test_other_room_member_is_rejected(api):
    from conftest import Game
    a, b = Game(api), Game(api)
    a.make_story()
    for method, sub in (("GET", "/state"), ("GET", f"/stories/{a.sid}"), ("POST", "/rounds/qabc123/votes")):
        s, _ = api.call(method, a.path + sub, {"optionId": "A"}, b.players["Asha"])
        assert s == 401
    assert api.call("GET", a.path + "/state", None, None)[0] == 401
    assert api.call("GET", a.path + "/state", None, "garbage")[0] == 401


def test_expired_session_cannot_rejoin_silently(game):
    game.api.advance(25 * 3600 * 1000)
    assert game.player("Asha", "GET", "/state")[0] in (401, 404)


def test_reveal_twice_same_result_and_no_early_reveal(game):
    game.make_story(); r = game.open_voting()
    game.player("Asha", "POST", f"/rounds/{game.rid}/votes", {"optionId": "B"})
    assert game.host_call("POST", f"/rounds/{game.rid}/reveal")[0] == 409  # voting still open
    game.api.t = r["closeAt"] + 5
    s1, a = game.host_call("POST", f"/rounds/{game.rid}/reveal")
    s2, b = game.host_call("POST", f"/rounds/{game.rid}/reveal")
    assert (s1, s2) == (200, 200) and a == b
    assert len(store.query_prefix(game.room, "RESULT#")) == 1
    s, st = game.player("Asha", "GET", "/state")
    assert st["phase"] == "REVEAL" and st["endingUrl"] and st["answerText"] == "his winter coat"


def test_late_vote_after_closing_cannot_change_scores(game):
    game.make_story(); r = game.open_voting()
    game.api.t = r["closeAt"] + 1
    game.host_call("POST", f"/rounds/{game.rid}/reveal")
    s, _ = game.player("Ravi", "POST", f"/rounds/{game.rid}/votes", {"optionId": "B"})
    assert s == 409
    res = store.get(game.room, f"RESULT#{game.rid}")
    assert res["answers"] == {} and set(res["points"].values()) == {0}


def test_recap_sums_results_and_hides_audio(game):
    game.make_story(); r = game.open_voting()
    game.player("Asha", "POST", f"/rounds/{game.rid}/votes", {"optionId": "B"})
    game.api.t = r["closeAt"] + 1
    game.host_call("POST", f"/rounds/{game.rid}/reveal")
    assert game.host_call("POST", "/recap")[0] == 200
    assert game.host_call("POST", "/recap")[0] == 200  # idempotent
    s, st = game.player("Ravi", "GET", "/state")
    assert st["phase"] == "RECAP"
    assert st["recap"]["stories"] == ["The Shimla Trip"] and st["recap"]["guesses"] == 1
    assert st["recap"]["scores"][0] == {"id": st["recap"]["scores"][0]["id"], "nickname": "Asha", "points": 100}
    assert "endingUrl" not in st and "previewUrl" not in st


def test_join_rules(game):
    api = game.api
    assert api.call("POST", game.path + "/join", {"nickname": "X", "invite": "wrong"})[0] == 403
    assert api.call("POST", game.path + "/join", {"nickname": "asha", "invite": game.invite})[0] == 409  # dup nick
    game.make_story(); game.start_round()
    assert api.call("POST", game.path + "/join", {"nickname": "Late", "invite": game.invite})[0] == 409


def test_stale_revision_rejected(game):
    game.make_story()
    s, b = game.host_call("POST", "/rounds", {"storyId": game.sid, "expectedRevision": 99})
    assert s == 409
    assert store.query_prefix(game.room, "ROUND#") == []


def test_start_round_needs_ready_story_and_players(api):
    from conftest import Game
    g = Game(api)
    s, b = g.host_call("POST", "/stories", {"language": "en-IN", "size": 1000})
    s, b2 = g.host_call("POST", "/rounds", {"storyId": b["storyId"], "expectedRevision": 1})
    assert s == 409


def test_bad_upload_formats_are_refused(game):
    import conftest
    s3 = boto3.client("s3", region_name="ap-south-1")
    for data, code in ((b"not audio", 422), (conftest.make_wav(10, rate=44100), 422), (conftest.make_wav(1), 422)):
        s, b = game.host_call("POST", "/stories", {"language": "en-IN", "size": 1000})
        story = store.get(game.room, f"STORY#{b['storyId']}")
        s3.put_object(Bucket="kahaani-media-test", Key=story["incomingKey"], Body=data)
        s, r = game.host_call("POST", f"/stories/{b['storyId']}/finish")
        assert s == code, r
    s, b = game.host_call("POST", "/stories", {"language": "fr-FR", "size": 1000})
    assert s == 422
    s, b = game.host_call("POST", "/stories", {"language": "en-IN", "size": 10**8})
    assert s == 422


def test_finish_without_upload(game):
    s, b = game.host_call("POST", "/stories", {"language": "en-IN", "size": 1000})
    assert game.host_call("POST", f"/stories/{b['storyId']}/finish")[0] == 409


def test_approve_validation(game):
    game.make_story()
    good = {"version": 1, "splitMs": 4000, "title": "T", "question": "What did Papa forget?",
            "choices": {"A": "wallet", "B": "coat", "C": "camera", "D": "keys"}, "correctId": "B"}
    def go(**patch): return game.host_call("POST", f"/stories/{game.sid}/approve", {**good, **patch})[0]
    assert go() == 200
    assert go(version=2) == 409
    assert go(splitMs=0) == 422 and go(splitMs=10000) == 422 and go(splitMs=-5) == 422
    assert go(correctId="Q") == 422
    assert go(choices={"A": "x", "B": "x", "C": "y", "D": "z"}) == 422
    assert go(question="Did Papa forget the coat?") == 422  # spoiler
    assert go(title="") == 422


def test_reapproval_does_not_change_a_frozen_round(game):
    game.make_story(); r = game.start_round()
    rnd = store.get(game.room, f"ROUND#{game.rid}")
    game.host_call("POST", f"/stories/{game.sid}/approve", {
        "version": 1, "splitMs": 3000, "title": "Edited", "question": "What did Papa lose?",
        "choices": {"A": "wallet", "B": "coat", "C": "camera", "D": "keys"}, "correctId": "A"})
    assert store.get(game.room, f"ROUND#{game.rid}") == rnd
    assert {rnd["previewKey"], rnd["endingKey"]} <= set(audio_keys(game))


def test_withdraw_deletes_media_and_blocks_access(game):
    game.make_story()
    assert any(k.startswith("source/") for k in audio_keys(game))
    assert game.host_call("DELETE", f"/stories/{game.sid}")[0] == 200
    assert audio_keys(game) == []
    assert game.host_call("GET", f"/stories/{game.sid}")[0] == 404
    assert game.host_call("POST", "/rounds", {"storyId": game.sid, "expectedRevision": 1})[0] == 404
    story = store.get(game.room, f"STORY#{game.sid}")
    assert story["status"] == "WITHDRAWN" and "sourceKey" not in story and "approved" not in story


def test_cannot_withdraw_story_in_play(game):
    game.make_story(); game.start_round()
    assert game.host_call("DELETE", f"/stories/{game.sid}")[0] == 409


def test_unknown_routes_and_bad_bodies(api):
    assert api.call("GET", "/nope")[0] == 404
    assert api.call("GET", "/rooms")[0] == 405
    assert api.call("POST", "/rooms", {"nickname": ""})[0] == 422
    assert api.call("POST", "/rooms", {"nickname": "x" * 40})[0] == 422
    assert api.call("POST", "/rooms", {"nickname": 5})[0] == 422


def test_cors_preflight_is_204(api):
    assert api.app.handler({"requestContext": {"http": {"method": "OPTIONS"}}, "rawPath": "/rooms"})["statusCode"] == 204
