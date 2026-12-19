"""Public, recording-free family recap, derived only from completed rounds."""


def summarize(members, results, rounds):
    names = {m["id"]: m["nickname"] for m in members}
    by_round = {r["roundId"]: r for r in results}
    recordings, scores, history = {}, {}, []
    for rnd in sorted(rounds, key=lambda r: r.get("playAt", 0)):
        result = by_round.get(rnd["id"])
        if not result:  # A game in progress or a withdrawn recording.
            continue
        guesses = len(result["answers"])
        correct = sum(p > 0 for p in result["points"].values())
        for mid, points in result["points"].items():
            scores[mid] = scores.get(mid, 0) + points
        history.append({"title": result["title"], "guesses": guesses, "correct": correct,
                        "reactions": rnd.get("reactionCount", 0)})
        # Replays earn points again, but they are still the same memory.
        story = recordings.setdefault(rnd["storyId"], {
            "durationMs": rnd.get("durationMs"), "correct": 0, "guesses": 0, "love": 0})
        story["title"] = result["title"]
        story["correct"] += correct
        story["guesses"] += guesses
        story["love"] += rnd.get("loveCount", 0)

    ranking = sorted(({"id": mid, "nickname": names[mid], "points": p} for mid, p in scores.items()),
                     key=lambda s: (-s["points"], s["nickname"]))
    stories = list(recordings.values())
    played = [s for s in stories if s["guesses"]]
    least = min(s["correct"] for s in played) if len(played) > 1 else None
    most_love = max((s["love"] for s in stories), default=0)
    recap = {
        "stories": [s["title"] for s in stories], "rounds": history, "scores": ranking,
        "guesses": sum(s["guesses"] for s in stories),
        "historians": [s["nickname"] for s in ranking if s["points"] and s["points"] == ranking[0]["points"]],
        "surprises": [s["title"] for s in played if s["correct"] == least],
        "loved": [s["title"] for s in stories if most_love and s["love"] == most_love],
    }
    # Older rounds do not carry the source duration. A partial total is misleading.
    if stories and all(s["durationMs"] is not None for s in stories):
        recap["durationMs"] = sum(s["durationMs"] for s in stories)
    return recap
