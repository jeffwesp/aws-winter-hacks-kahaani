# How Kahaani keeps the ending a surprise

A player who drags the audio scrubber to the very end should still have to guess. The narrator approves a cut, then Lambda writes two independent WAV files. Before the reveal, the only signed audio URL a player can receive is for the first file.

## One gathering in Mumbai

The `kahaani` SAM stack runs in `ap-south-1`. Amplify Hosting serves the Vite build separately. The API and private bucket share a browser origin allowlist. Neither stores a browser AWS key.

```mermaid
flowchart LR
  H[Amplify Hosting] --> B[React clients]
  B -->|HTTPS and session token| G[API Gateway HTTP API]
  G --> A[API Lambda]
  A <-->|Room state and transactions| D[(DynamoDB)]
  A -->|Validate and split PCM| S[(Private S3)]
  B <-->|Short-lived signed PUT or GET| S
  A -->|Optional batch job| T[Amazon Transcribe]
  T -->|Timed words| S
  S -->|New transcript JSON only| W[Worker Lambda]
  W <-->|Optional Converse| M[Amazon Bedrock]
  W -->|Conditional update| D
  A --> C[CloudWatch Logs]
  W --> C
```

Both Lambdas use Python 3.13 on arm64. The API role can manage story media and transcription jobs and read or update game data. The worker reads transcript objects, updates stories and has an invocation policy scoped to the configured model or profile. The reactions and recap use the existing table, API and IAM actions.

## Identity, membership and storage

- A private invite carries a room ID and random invitation secret in the URL fragment. The QR code represents the same link. Treat them as bearer invitations. A room ID alone cannot admit a player. Joining is allowed only in the lobby.
- The host gets a separate session. Each browser tab keeps its token in `sessionStorage` for refresh recovery. Lambda checks the room, member, expiration and the SHA-256 digest of the random session secret. It compares digests in constant time.
- State exposes stable member IDs, nicknames and roles. All clients derive the same illustrated portraits from those IDs. Host-only operations check the role, and story operations also check ownership.
- DynamoDB partitions by `ROOM#<room>`. Sort keys identify `META`, `MEMBER#`, `STORY#`, `ROUND#`, `VOTE#`, `RESULT#` and `REACTION#` rows. A vote key includes both the round and member. The room deadline is 24 hours from creation. Access checks enforce that deadline even while DynamoDB TTL deletion is pending.
- S3 blocks public access, uses SSE-S3 encryption and has a one-day expiration rule. Deletion is asynchronous. Signed PUT and GET URLs expire in five minutes. Holders can use them until expiry or object deletion. API responses use `Cache-Control: no-store`.
- The narrator can withdraw a story outside active playback and voting. A transaction marks it withdrawn, removes the editable content and detaches the current round if necessary. Cleanup removes matching rounds, votes, results and media, and requests transcription job deletion where applicable. Late worker writes fail their conditions. A provider job already running may finish before lifecycle cleanup. Withdrawal cannot retrieve copies a participant has already downloaded.

## From voice to a playable cut

1. The browser decodes a recorded or selected audio file and renders mono PCM at 16,000 samples per second with 16-bit signed samples. The user chooses English (India) or Hindi for transcription.
2. The API issues a signed upload for an anonymous incoming object. On finish, Lambda checks object size, format, frame count, complete sample data and the 3–45 second duration. A validated source copy becomes the basis for all subsequent cuts.
3. When enabled, Transcribe writes JSON under `transcripts/`. Only matching JSON object creation events invoke the worker. It claims the version for 90 seconds with a conditional update that also returns the story duration. It discards punctuation, converts seconds to integer milliseconds and checks the word timeline against that duration.
4. If configured, Bedrock proposes a title, question, four choices, correct ID, evidence and inclusive word indices. Code calculates the midpoint between the end of the preceding word and the start of the answer. Code also builds the caption using the prefix of the transcript. An automatic cut needs a positive gap, at least 750 ms of preview and 250 ms of ending.
5. The narrator can instead pick a word, drag the marker or audition a silence suggestion. The browser scans 10 ms PCM peaks for a quiet internal gap of at least 200 ms. This suggestion says nothing about the meaning of the story. The narrator listens to both halves, checks the caption and approves explicitly.
6. On approval, Lambda computes `k = round(splitMs / 1000 * 16000)`. Each mono frame occupies two bytes. The two new WAV headers describe the original PCM bytes before and from offset `2 * k`, respectively. Concatenating their decoded PCM reproduces the original PCM exactly. Fresh object keys per approval keep previously started rounds stable.

## Model behavior and deployment evidence

| Stack parameters | Result |
| --- | --- |
| `AiEnabled=0` | Manual editor with the actual waveform and optional quiet-gap suggestion. No cloud transcription or model request. |
| `AiEnabled=1`, empty `ModelId` | Transcribe timings and manual editor. The worker skips creating a Bedrock client. |
| `AiEnabled=1`, populated `ModelId` | Transcribe followed by a validated Converse draft when permitted. Use `BaseModelId` for the underlying model of an inference profile. |

The transcript stays in a user message. The system instruction treats it as untrusted data. Validation checks four distinct options, exact normalized evidence, one matching option in the transcript, vocabulary grounded in the setup, absence of the answer in early text, and a playable cut. Hindi combining marks are preserved. A conservative lexical check may reject a good paraphrase. It cannot establish semantic uniqueness, recognize every spoiler or correct a misheard word. Human approval remains mandatory.

An invalid draft gets at most one more generation attempt. A service error falls back to manual review with valid words preserved. Diagnostics retain the error code, request ID, status, region and model identifier, with model ARNs redacted. The narrator may continue manually after 15 seconds of processing. If a completed transcript stalls, a narrator read after 30 seconds can re-emit its object event once. The worker publishes only while the same story version remains unexpired, processing and covered by its own lease. A replay or an approval completed during inference cannot overwrite the narrator’s work.

### Live Bedrock checks

The Mumbai stack inspected for this release had `AiEnabled=1` and empty `ModelId` and `BaseModelId`. The deployed worker role’s model and profile resource suffixes were empty. CloudWatch showed `ParamValidationError` from the earlier worker attempting a call with no model ID. The explicit Transcribe-only branch above addresses that configuration.

A separate check found the `apac.amazon.nova-lite-v1:0` inference profile `ACTIVE`. Model availability reported `NOT_AUTHORIZED`, and a direct Converse probe returned `ValidationException` with “Operation not allowed” and request ID `b2b146ea-0102-4b80-90c6-80de64eefacb`. The precise account-level cause remains unknown. No successful live draft is claimed.

Before enabling a profile, verify availability from Mumbai, the underlying model, and `bedrock:InvokeModel` authorization for the profile and destination model resources. Review any applicable organizational region restrictions. Keep the selector blank until a permitted call succeeds. See AWS guidance on [model access](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html), [Converse](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html) and [inference profile prerequisites](https://docs.aws.amazon.com/bedrock/latest/userguide/inference-profiles-prereq.html).

## The server clock and the reveal

```mermaid
stateDiagram-v2
    [*] --> LOBBY
    LOBBY --> PLAYING
    PLAYING --> VOTING
    VOTING --> CLOSING
    CLOSING --> REVEAL
    REVEAL --> PLAYING
    REVEAL --> RECAP
    RECAP --> LOBBY
```

The host starts an approved story with an expected room revision. Lambda freezes the question, media keys and answer. The room stores `ACTIVE` and three timestamps. A state read derives the visible phase from server time. Clients poll and estimate their offset from the request midpoint. Device audio may drift or need a tap, but animations and retries cannot extend the deadline.

| Public phase | Time or action | Player access |
| --- | --- | --- |
| Playing | `playAt = start + 3000 ms` including a three-second lead | Title, approved preview caption and signed preview |
| Voting | `voteAt = playAt + previewMs` | Question, choices, number answered and own accepted choice |
| Closing | `closeAt = voteAt + 15000 ms` | Same limited view, no further votes |
| Reveal | Host requests reveal after closing | Ending, correct answer, individual guesses and scores |
| Recap | Host finishes | Aggregate results and awards, no media URLs |

A vote transaction checks the current round and active phase, verifies `voteAt <= serverNow < closeAt`, and inserts only an absent vote key. A retry returns the first accepted choice. The narrator is excluded. Reveal freezes voting, consistently reads committed votes, then atomically stores the result and changes the phase. A correct answer earns 100 points. Other answers and abstentions earn zero. Retrying reveal reads the stored result.

## Reactions and Family Wrapped

`POST /rooms/{room}/reactions` accepts a UUID v4, one of six emoji, and the current round ID outside the lobby. In one transaction Lambda checks room revision and phase, writes a retry receipt, enforces a one-second per-member cooldown, and updates the member’s recent events and any round counters. The server determines the member and time. Receipts expire with the room. State filters events by current round and a four-second visibility window, returning at most 48. No event feed is exposed in recap.

Only completed, retained rounds contribute to the recap. A replay adds another round’s guesses, scores and reactions. It counts once toward distinct recordings and recorded duration. Older rounds without duration suppress that total. A host can resume from recap to the same lobby with prior scores intact.

| Award | Evidence |
| --- | --- |
| Family Historian | Highest positive score across rounds |
| Biggest Surprise | Fewest correct guesses across at least two recordings with guesses |
| Most Loved Memory | Most hearts, applause and fire from players across a recording’s rounds, with at least one such reaction |

All ties share the award. No award is inferred from silence. The downloaded illustration is composed locally from recap data and public art. It contains no session, invite, audio or signed URLs.
