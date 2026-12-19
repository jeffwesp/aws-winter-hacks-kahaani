# Kahaani

**The game ends. The stories stay.**

[WeMakeDevs × AWS Winter Hacks 2026](https://www.wemakedevs.org/aws/winter) · [Project repository](https://github.com/jeffwesp/aws-winter-hacks-kahaani) · [Amplify address](https://main.d3vpaba0q7jly0.amplifyapp.com)

## What did Papa forget to pack?

It was the family’s first winter in Shimla. Dadi is halfway through the story when her voice stops. Asha remembers a coat. Ravi is sure it was the hotel keys. Everyone gets fifteen seconds to guess.

Then Dadi’s voice comes back.

“His winter coat. So he wore a blanket for the whole trip.”

That’s the moment we built Kahaani for.

## Why winter

When a family gathers around a bonfire, someone always asks to hear an old story again. Relatives spending the holidays in different cities miss the small rituals around that story, from interrupting with a guess to laughing together at the ending.

Kahaani gives them a way to play along on a holiday call. Each person appears beside the fire in a snowy mountain clearing. The family supplies the voice, the memories and the friendly disagreement over what really happened.

## How to play

1. **Gather.** The host shares a private invitation link or QR code. Each person joins with a nickname.
2. **Tell.** The host records or uploads 3–45 seconds of audio. The storyteller can choose English or Hindi for transcription, move the pause on the waveform, check both halves, write the question and approve four choices.
3. **Guess.** Everyone hears the opening. Players get one vote each. The original recording reveals the answer. A correct guess earns 100 points and the storyteller sits out.
4. **Remember.** Send a reaction, then turn through Family Wrapped. A shared high score earns a shared award. Download an illustrated keepsake with the evening’s results. The voice stays out of the image.

## The engineering challenge

A pause button alone would give the game away. Anyone could drag the playback cursor past it. After approval, AWS Lambda cuts the audio into two independent WAV files in private Amazon S3 storage. Players can hear only the preview until the host reveals the ending.

The React app is built for AWS Amplify Hosting. API Gateway routes actions to Python Lambda functions in Mumbai. DynamoDB transactions enforce one vote per player against a shared server deadline. Refreshing brings back the locked choice. The same room updates carry brief reactions and the counts used for awards.

Amazon Transcribe supplies word timings when enabled. The narrator can also edit entirely by ear. The optional Amazon Bedrock Converse integration validates a draft against the spoken words before human review. Live model access returned “Operation not allowed”. The demonstration uses the narrator’s own question.

## Privacy and scope

Room access ends after 24 hours. The host can withdraw a recording outside an active round. Private media uses short-lived signed links and a one-day S3 lifecycle rule. Storage cleanup is asynchronous. The family decides whether to share the downloaded image, which contains names and scores.

The host is the storyteller. Everyone listens in the original language. The game uses polling, so playback can differ slightly between devices.

## Demonstration and evidence

The [2:40 recording guide](DEMO_SCRIPT.md) uses a fictional Shimla example. The [architecture notes](ARCHITECTURE.md) cover the cut, voting transactions and Bedrock access findings. The [test report](TEST_REPORT.md) identifies which builds and environments were verified.

## Credits

Claude Code assisted with the original implementation. ChatGPT and Codex assisted with planning, development, testing and submission materials. The fictional audio fixture uses eSpeak NG and SoX. The repository includes the original winter landscape generator. See the [README](../README.md) for dependencies and asset credits.
