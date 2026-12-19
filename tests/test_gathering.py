"""Cross-client contracts for the bonfire, vote counts, and family recap."""
import json
from uuid import uuid4

from conftest import Game
from shared import store


def reaction(rid=None, emoji="❤️"):
    return {"id": str(uuid4()), "emoji": emoji, "roundId": rid}


def test_member_ids_match_on_all_devices_and_refresh(game):
    # Winter portraits derive from these ids, no extra public profile data.
    host = game.host_call("GET", "/state")[1]
    for p in game.players:
        for _ in range(2):
            st = game.player(p, "GET", "/state")[1]
            assert host["members"] == st["members"]
            assert st["me"] == next(m for m in host["members"] if m["nickname"] == p)
    assert len({m["id"] for m in host["members"]}) == 3
    assert all(set(m) == {"id", "nickname", "role"} for m in host["members"])


def test_reactions_require_membership_and_valid_input(game):
    other = Game(game.api)
    for token in (None, other.host):
        assert game.api.call("POST", game.path + "/reactions", reaction(), token)[0] == 401
    for patch in [{"emoji": "😱"}, {"emoji": []}, {"id": "<script>"}, {"id": "x" * 400}]:
        assert game.host_call("POST", "/reactions", {**reaction(), **patch})[0] == 422
    assert game.host_call("POST", "/reactions", reaction("q0102"))[0] == 409
    assert game.host_call("GET", "/state")[1]["reactions"] == []


def test_reactions_cooldown_dedup_and_visibility_expiry(game):
    mid = game.player("Asha", "GET", "/state")[1]["me"]["id"]
    message = {**reaction(), "memberId": "fake", "at": 0}
    sent = game.api.t
    status, event = game.player("Asha", "POST", "/reactions", message)
    assert status == 200 and event["duplicate"] is False
    assert game.player("Asha", "POST", "/reactions", message)[1]["duplicate"] is True
    assert game.player("Ravi", "POST", "/reactions", message)[0] == 409
    assert game.player("Ravi", "GET", "/state")[1]["reactions"] == [
        {"id": message["id"], "emoji": "❤️", "memberId": mid, "at": sent}]
    game.api.advance(999)
    assert game.player("Asha", "POST", "/reactions", reaction())[0] == 429
    assert game.host_call("POST", "/reactions", reaction())[0] == 200
    game.api.advance(1)
    assert game.player("Asha", "POST", "/reactions", reaction())[0] == 200
    game.api.advance(3000)
    assert len(game.host_call("GET", "/state")[1]["reactions"]) == 2
    game.api.advance(1000)
    assert game.player("Asha", "POST", "/reactions", message)[1]["duplicate"] is True
    assert game.host_call("GET", "/state")[1]["reactions"] == []
    assert len(store.query_prefix(game.room, "REACTION#")) == 3  # TTL has not run.


def test_reactions_and_vote_totals_never_expose_answers(game):
    game.make_story()
    game.host_call("POST", "/reactions", reaction())
    r = game.start_round()
    assert game.player("Ravi", "GET", "/state")[1]["reactions"] == []  # lobby only
    assert game.player("Asha", "POST", "/reactions", reaction())[0] == 409
    assert game.player("Asha", "POST", "/reactions", reaction(game.rid))[0] == 200
    game.api.t = r["voteAt"]
    game.player("Asha", "POST", f"/rounds/{game.rid}/votes", {"optionId": "B"})
    for at in (r["voteAt"], r["closeAt"]):
        game.api.t = at
        st = game.player("Ravi", "GET", "/state")[1]
        assert st["answeredCount"] == 1 and st["hasVoted"] is False
        for k in ("myChoice", "correctId", "answerText", "optionId", "ending", "previewUrl", "source",
                  "words", "transcript", "results", "points", "recentReactions", "sessionDigest"):
            assert k not in json.dumps(st)
        assert game.player("Asha", "GET", "/state")[1]["myChoice"] == "B"


def finish(game, votes):
    r = game.open_voting()
    for player, option in votes.items():
        assert game.player(player, "POST", f"/rounds/{game.rid}/votes", {"optionId": option})[0] == 200
    game.api.t = r["closeAt"]
    assert game.host_call("POST", f"/rounds/{game.rid}/reveal")[0] == 200


def recap(game):
    assert game.host_call("POST", "/recap")[0] == 200
    state = game.player("Ravi", "GET", "/state")[1]
    assert state["reactions"] == []
    return state["recap"]


def test_multiple_rounds_replay_awards_resume_and_withdrawal(game):
    game.make_story()
    finish(game, {"Asha": "B", "Ravi": "B"})
    first = game.rid
    msg = reaction(first, "👏")
    assert game.player("Ravi", "POST", "/reactions", msg)[0] == 200
    game.api.advance(4500)
    assert game.player("Ravi", "POST", "/reactions", msg)[1]["duplicate"]
    r = recap(game)
    assert r["historians"] == ["Asha", "Ravi"] and not r["surprises"]
    assert r["loved"] == ["The Shimla Trip"] and r["durationMs"] == 10000
    assert game.host_call("POST", "/reactions", reaction(first))[0] == 409
    assert game.player("Asha", "POST", "/resume")[0] == 403
    for _ in range(2):
        assert game.host_call("POST", "/resume")[0] == 200
    assert game.player("Asha", "GET", "/state")[1]["phase"] == "LOBBY"
    finish(game, {"Asha": "B"})
    assert game.host_call("POST", "/reactions", reaction(first))[0] == 409
    assert game.host_call("POST", "/resume")[0] == 409
    game.make_story(seconds=12)
    story_path = f"/stories/{game.sid}"
    approved = game.host_call("GET", story_path)[1]["approved"]
    assert game.host_call("POST", story_path + "/approve",
                          {**approved, "title": "A Christmas Eve", "version": 1})[0] == 200
    finish(game, {"Ravi": "D"})
    assert game.host_call("POST", "/reactions", reaction(game.rid, "🔥"))[0] == 200
    assert game.player("Ravi", "POST", "/reactions", reaction(game.rid, "😂"))[0] == 200
    r = recap(game)
    assert r["stories"] == ["The Shimla Trip", "A Christmas Eve"]
    assert r["durationMs"] == 22000 and r["guesses"] == 4
    assert r["historians"] == ["Asha"] and r["surprises"] == ["A Christmas Eve"]
    assert r["loved"] == ["The Shimla Trip"]  # own fire and laughter do not count as love
    assert r["rounds"] == [
        {"title": "The Shimla Trip", "guesses": 2, "correct": 2, "reactions": 1},
        {"title": "The Shimla Trip", "guesses": 1, "correct": 1, "reactions": 0},
        {"title": "A Christmas Eve", "guesses": 1, "correct": 0, "reactions": 2},
    ]
    assert [(p["nickname"], p["points"]) for p in r["scores"]] == [("Asha", 200), ("Ravi", 100)]
    assert game.host_call("DELETE", story_path)[0] == 200
    assert game.player("Asha", "GET", "/state")[1]["phase"] == "LOBBY"


def test_no_unearned_awards_and_backward_compatibility(game):
    game.make_story()
    finish(game, {})
    store.update(game.room, f"ROUND#{game.rid}", "REMOVE durationMs, playAt")
    r = recap(game)
    assert "durationMs" not in r
    assert r["guesses"] == 0
    assert r["historians"] == r["surprises"] == r["loved"] == []


def test_withdrawal_in_reveal_leaves_a_working_room(game):
    game.make_story()
    finish(game, {"Asha": "B"})
    assert game.host_call("DELETE", f"/stories/{game.sid}")[0] == 200
    status, state = game.player("Ravi", "GET", "/state")
    assert status == 200 and state["phase"] == "LOBBY" and "endingUrl" not in state
    for prefix in ("ROUND#", "RESULT#", "VOTE#"):
        assert store.query_prefix(game.room, prefix) == []
    game.make_story()
    finish(game, {"Ravi": "B"})
    assert recap(game)["historians"] == ["Ravi"]


def test_approval_blocks_spoilers_in_all_early_text(game):
    game.make_story()
    story_path = f"/stories/{game.sid}"
    approval = game.host_call("GET", story_path)[1]["approved"]
    for field in ("title", "caption", "question"):
        status, error = game.host_call("POST", story_path + "/approve",
                                       {**approval, "version": 1, field: "Papa forgot HIS winter-coat!"})
        assert status == 422 and error["error"] == "spoiler"
