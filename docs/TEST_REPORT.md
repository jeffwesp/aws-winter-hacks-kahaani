# Test report

All runs were on 19 Dec 2026 from one Linux sandbox (headless Chromium, `--autoplay-policy=no-user-gesture-required`).

## Backend

`pytest` (moto): **80 passed** (about 8 s) at the start of the session and again before the final commit. No backend source changed in this session, so no new backend tests were added. Tests for reactions, recap awards and multi-round recaps were already in the 80.

## Browser round (`e2e/round.mjs`)

One host (1440 px) and two players (1280 px and 390 px) in isolated browser contexts. Nothing is intercepted or mocked. The script covers:

- the landing page, How to play, reduced-effects toggle, Hindi/English switch;
- rejection of a bare room ID;
- private invite and QR;
- three avatars;
- upload of the fictional story, transcript editor, explicit approval;
- preview playback length, a 15 s vote, a reload with the vote kept and the deadline unchanged;
- network checks that no player receives the answer, transcript, source, ending URL or another player's choice before reveal;
- ending playback;
- scores of 100 and 0, with the narrator excluded;
- a reaction synced to another player;
- the paged Wrapped recap and its PNG download (1080 × 1350 PNG signature and size);
- layout checks at 375, 390, 430, 768, 1280 and 1440 px.

| Target | Result |
|---|---|
| Vite dev server and local moto API | pass |
| Vite dev server and deployed AWS API (real Transcribe timings) | pass |
| Deployed Amplify site and deployed AWS API, run 1 | **fail**: harness reported `Asha response could not be verified` right after her page reload |
| Same, runs 2, 3 and 4 | pass |

The one failure is the harness's own response check, which swallows a read error after a deliberate page reload. I believe it is a race between the reload and an in-flight `/state` body. I did not prove that, so treat the hosted test as passing 3 of 4 runs.

## Visual review

I viewed screenshots of landing, lobby (desktop and mobile), recording, editor, vote, reveal (desktop and mobile), Wrapped pages and the downloaded card, and fixed what I found:

- lobby buttons and the reaction bar covered the fire;
- the reveal seats were stacked in a column on mobile;
- the status pill covered the scoreboard on mobile;
- the downloaded card had an almost black lower half;
- ✓/✗/★ glyphs rendered as empty boxes (now icons or drawn shapes).

Not reviewed as screenshots: the Hindi recap, the locked-answer state on tablet, and reduced-motion mode. Tablet pages were captured by the script but not inspected.

## Not tested or not available

- No real microphone recording: the test uploads a file. Permission-denied handling is untested.
- The fixture is synthetic eSpeak speech, so it says nothing about Transcribe quality on real voices.
- Bedrock was never verified live (see README). Only the fake-model unit tests cover it.
- No real phone or screen-reader testing, and no measured performance numbers.
- Ambient sound and chimes are untested: the browser test does not assert on them.
