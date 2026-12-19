# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Kahaani is a multiplayer family storytelling game for the AWS Winter Hacks 2026 hackathon. A host records a story, the server cuts it into a preview and an ending, players vote on how it ends, and the narrator's real ending plays at reveal. Tagline: "The game ends. The stories stay." The AWS stack is `kahaani` in `ap-south-1`.

## Commands

Backend (Python 3.13, venv in `.venv`; tests run on moto, so no AWS credentials are needed):
```bash
pytest                                  # all backend tests (pytest.ini sets pythonpath = backend tests)
pytest tests/test_game.py -k vote -x    # one file or test
sam validate --lint && sam build        # template.yaml
```

Local run without AWS:
```bash
python scripts/local_server.py          # the real Lambda handler on :8787, backed by moto
cd web && npm install && npm run dev    # http://localhost:5173; API defaults to http://localhost:8787
```

Frontend (`web/`): `npm run build` (runs `tsc -b && vite build`, so type errors fail the build), `npm run lint` (oxlint). Set `VITE_API_BASE_URL` for non-local builds.

End-to-end test (`e2e/`): `node round.mjs` plays a full round with a host and two players in headless Chromium through `playwright-core`. It needs the web dev server and an API running. Set `WEB=<url>` to test a hosted build. `fixtures/` and `scripts/make_fixture.sh` produce a fictional spoken story and need `espeak-ng` and `sox`.

Deploy: `sam deploy --stack-name kahaani --region ap-south-1 --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides AiEnabled=1 "AllowedOrigins=..."`. Publish `web/dist` to Amplify with the right `VITE_API_BASE_URL`. See README.md. Never delete or recreate the deployed stack. Keep infrastructure changes additive.

## Architecture

- `backend/api/app.py` is one Lambda behind an API Gateway HTTP API. The route table is at the bottom of the file, with `R + "/..."` paths and an auth flag. `backend/worker/app.py` is a separate Lambda triggered by S3 `transcripts/*.json` objects. It calls Bedrock Converse and writes a draft question.
- `backend/shared/` holds the logic that must stay testable without AWS:
  - `store.py`: DynamoDB single-table access.
  - `rules.py`: validation of timed transcripts and questions.
  - `wavsplit.py`: PCM cut into preview and ending.
  - `recap.py`: recap and awards derived only from stored round and result rows.
  - `aws.py`: boto3 clients, reset by the tests.
- One DynamoDB table, with row types META / MEMBER / STORY / ROUND / VOTE / RESULT (plus reaction events). Votes and reveal use transactions. Reveal computes results once and returns the saved result on retry. Revision checks guard round start, recap and story withdrawal.
- `GET /rooms/{id}/state` is the only read the client polls (about 1 s, one request in flight). It uses an allowlist per phase (LOBBY → PLAYING → VOTING → CLOSING → REVEAL → RECAP). Before REVEAL it must never return the correct answer, transcript, source or ending URL. Tests assert this, so any new field needs a phase decision. Time is server-authoritative (`serverNow`, `playAt`, `voteAt`, `closeAt`). The client keeps a clock offset in `usePoll.ts` and must never extend the voting deadline.
- Identity: the invite is `roomId` plus a secret in the URL fragment. The host's session token is never in the link. Session tokens are stored hashed. The browser keeps them in `sessionStorage`, one per tab. A room ID alone must never admit anyone.
- Processing pipeline: browser WAV → presigned PUT to private S3 → Transcribe (word timings) → worker with optional Bedrock draft → narrator approval in the editor → API cuts two separate objects. Bedrock has never been verified live (account returns "Operation not allowed"). The manual editor is the reliable path. Never label manual questions as AI, and never fake a model response. The worker drops late results after manual approval.
- Frontend (`web/src`): `App.tsx` routes on the hash (`#/room/<id>`, `#/join/<id>/<invite>`) and lazy-loads `Room.tsx`. `Room.tsx` switches on `s.phase` between `Recorder`, `Editor`, `AudioRound`, `Reveal` and `RecapView`, and sets `data-scene` on the root so the `WinterScene` background (illustrated image in `public/`, `Bonfire` SVG, canvas snow and embers) changes per phase. UI strings use `t(english, hindi)` from `language.ts`. Audio goes through `sound.ts`, which has a single shared `<audio>`, an analyser for the waveform, and an optional procedural fire ambience that `hush()` lowers while a story plays. `scripts/paint_winter.py` generates the landscape art.

## Deployment and testing notes

- Amplify app `d3vpaba0q7jly0` (branch `main`) is not connected to Git. Publishing the frontend means building `web/` with `VITE_API_BASE_URL`, zipping `dist`, then `aws amplify create-deployment`, an HTTP PUT of the zip, and `start-deployment`. A `git push` does not deploy.
- `sam deploy --parameter-overrides` cannot take empty values or comma lists easily. Pass only `AiEnabled=1` and `"AllowedOrigins=http://localhost:5173,https://main.d3vpaba0q7jly0.amplifyapp.com"` (`ModelId` and `BaseModelId` default to empty, as deployed). Escaping the comma stores a literal backslash and breaks CORS. Check `aws cloudformation describe-stacks` after deploying.
- A Vite dev server started in an earlier session may hold :5173 with `VITE_API_BASE_URL` pointing at the deployed API. Check `ss -ltnp | grep 5173` before assuming `e2e` is hitting the local moto API. `curl` the `/state` response for a `reactions` field if unsure.
- The sandbox needs `fonts-noto-color-emoji` for reaction emoji to render in screenshots.
- Test results and known gaps are in `docs/TEST_REPORT.md`. `e2e/*.tmp.mjs` and `e2e/dbg*.mjs` are scratch files.
