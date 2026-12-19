# Kahaani V2 implementation log

Codex and its specialist agents started at `4806efd` on a clean `main`. The existing product already handled private rooms, uploads, timed transcripts, separate clips, synchronized voting, scoring, withdrawal and a basic card. The original 55 tests passed before implementation.

## Work completed

- Drew a textured Himalayan night scene in Python and added two compressed sizes. Built the animated fire, embers, snowfall, parallax, crescent, logo and low-motion mode.
- Redesigned entry, private link joining, how-to-play and language settings. Bundled Lora, DM Sans and Noto Sans Devanagari locally.
- Extended the existing Lambda and DynamoDB state with authorized reactions, deduplication, expiry, vote counts, real recap awards, and a return to the lobby. Kept host sessions separate from invitations.
- Hardened timed transcript validation and the manual route. Verified the deployed worker had an empty model ID. Amazon Nova Lite through the active APAC profile returned an authorization restriction. No billing, subscription or account changes were made.

## Verification

The baseline was checked against the same repository and the same AWS stack. See [test evidence](TEST_REPORT.md) for each final run, its environment, and remaining limitations.
