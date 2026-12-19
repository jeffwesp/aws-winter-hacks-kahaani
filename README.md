# Kahaani

**The game ends. The stories stay.** A family game built around a familiar voice: record a winter memory, pause before the surprise, let everyone guess, then play the ending in the storyteller's own voice.

Built for WeMakeDevs × AWS Builder Center **Winter Hacks 2026**.

## Screenshots

Captured from the deployed site by the browser test (fictional story and names).

| | |
|---|---|
| ![Landing](docs/screenshots/landing.webp) | ![Lobby](docs/screenshots/lobby.webp) |
| ![Recording](docs/screenshots/recording.webp) | ![Editor](docs/screenshots/editor.webp) |
| ![Vote](docs/screenshots/vote.webp) | ![Reveal](docs/screenshots/reveal.webp) |
| ![Wrapped](docs/screenshots/wrapped.webp) | ![Card](docs/screenshots/wrapped-card.webp) |

Mobile: ![Lobby](docs/screenshots/mobile-lobby.webp) ![Vote](docs/screenshots/mobile-vote.webp)

## What V2 adds

- An illustrated winter night with an animated bonfire, snow and embers. It respects reduced motion and has a low-effects switch.
- A lobby where deterministic SVG avatars sit around the fire, with a QR code and invite link.
- Live emoji reactions that float above avatars. They are rate-limited, de-duplicated and expire server-side.
- A recorder and transcript editor with real waveforms and a draggable pause marker.
- A round with a live waveform, a circular countdown on the server clock, a golden reveal and an ending that plays in the storyteller's voice.
- A paged **Family Wrapped** recap built only from recorded rounds, plus a downloadable 1080 × 1350 card.
- English and Hindi interface text, including Devanagari typography. Story content is not translated.

## How a round works

1. The host creates a room and shares a private invite link (the host session is never in the link).
2. The host (the storyteller) records or uploads a 3–45 s story. The server cuts it into a **preview** and an **ending**, two separate files, so a player can't scrub into the ending.
3. The host reviews the pause: AI draft question (when Bedrock is available) or the manual editor, then approves.
4. Players hear the preview, vote once (15 s window, server clock), then the storyteller's real ending plays at reveal. 100 points per correct guess; the narrator sits out.
5. Recap with scores and a downloadable card (titles and scores only; no audio).

## AWS architecture

| Piece | Service | Role |
|---|---|---|
| Web app | **AWS Amplify Hosting** | React + TypeScript (Vite) |
| API | **API Gateway HTTP API + Lambda (Python 3.13)** | Auth, state, votes, signed media URLs, audio cuts |
| Game state | **DynamoDB** (on-demand, TTL) | One table; META / MEMBER / STORY / ROUND / VOTE / RESULT rows; transactions for votes and reveal |
| Media | **S3** (private, CORS, 1-day lifecycle) | Browser uploads via presigned PUT; clips via short-lived presigned GET |
| Transcription | **Amazon Transcribe** | Batch job per recording → word timings in S3 |
| Draft question | **Amazon Bedrock (Converse)** | Worker Lambda on S3 `transcripts/*.json` event; validated, then human-approved |
| Deploy | **AWS SAM** | `template.yaml` |

Key rules implemented (see `tests/`): the state endpoint uses an allowlist and never returns the answer, source, transcript or ending before REVEAL; votes are one per player via a DynamoDB transaction that checks phase and time; reveal computes results once and returns the saved result on retry; the worker claims work with a conditional update and lease, ignores replays, and drops late results after manual approval; the S3 trigger is filtered to `transcripts/**.json`.

## Run locally (no AWS account needed)

Needs Node 24, Python 3.13+, `espeak-ng` + `sox` (fixture only).

```bash
python -m venv .venv && . .venv/bin/activate
pip install boto3 pytest 'moto[s3,dynamodb,server]'
python scripts/local_server.py            # real Lambda handler on :8787 over moto
cd web && npm install && npm run dev      # http://localhost:5173
```

## Tests

```bash
pytest                                       # 80 backend tests (moto)
cd e2e && npm i && node round.mjs            # headless Chromium: host + 2 players play a full round
```
The e2e script needs the web dev server and API running; set `WEB=<url>` to test a hosted build.

## Deploy

```bash
sam validate --lint && sam build
sam deploy --stack-name kahaani --region ap-south-1 --resolve-s3 --capabilities CAPABILITY_IAM \
  --parameter-overrides AiEnabled=1 "AllowedOrigins=http://localhost:5173,https://<your-amplify-domain>"
# build the web app with VITE_API_BASE_URL=<ApiUrl output>, then publish web/dist to Amplify Hosting
```
`ModelId` / `BaseModelId` select the Bedrock model (verify access in your region first). With `AiEnabled=0`, or when the model call fails, the narrator uses the manual editor.

## Honest status and limitations

- **Question drafting with Bedrock is implemented and unit-tested with a fake model, but was not verified against a live model**: the AWS account used for the hackathon returned `Operation not allowed` for every Bedrock model. With that, the live flow is Transcribe → timed words → manual editor.
- Transcribe's quality on synthetic (espeak) speech is poor; the fixture is only for tests.
- The host is the only narrator. Polling (1 s) instead of WebSockets. No accounts; sessions live in `sessionStorage` and expire after 24 h; demo data expires after 24 h.
- Playback is not sample-accurate across devices.
- The `fixtures/` story is fictional and synthetic. No family recordings are in this repo.

- Not built: translated captions, a memory scrapbook, avatar picking (avatars come from the member ID), separate Snowfall/Cabin/etc. component files (the scene is a few components), and per-sound effects beyond fire ambience and a join chime.
- Bedrock status: the deployed stack has an empty `ModelId`. A trial of Amazon Nova Lite through the APAC profile returned an authorization restriction, so no live AI question was ever produced. Manual questions are never labelled as AI.
- Reports: [test report](docs/TEST_REPORT.md).

## Privacy

Recordings are private by default: random invites, hashed session tokens, short-lived signed URLs, anonymous object names, no logging of transcripts, tokens or signed URLs. A narrator can withdraw a story, which deletes its media and derived data and blocks late jobs.

## Credits and AI tools

Built with Claude Code (Anthropic) as an AI coding assistant. Open-source: React, Vite, boto3, moto, pytest, Playwright. Fixture audio generated with eSpeak NG (GPL) and SoX.
