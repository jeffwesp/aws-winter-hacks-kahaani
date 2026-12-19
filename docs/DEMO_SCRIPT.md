# Kahaani · A winter in Shimla

**Running time 2:40** · WeMakeDevs × AWS Winter Hacks 2026

Start with the storyteller’s voice. Let the audience form a guess before explaining the game. Save the answer for the original recording.

## Set up the gathering

Use three independent browser profiles. Dadi hosts, Asha plays on a laptop and Ravi plays on a phone. Record only the application area. Capture playback from Ravi’s device so Asha can refresh without interrupting the audio. Keep the invitation, QR code, address bar, cloud identifiers and signed URLs out of frame.

Ask a willing storyteller for permission to record and separately to publish their voice. A short, real winter memory works best. Adapt the question and choices to their story. For a repeatable take, have a volunteer read these fictional lines, pausing for a beat at the paragraph break.

> It was our first winter in Shimla. Papa forgot to pack …
>
> his winter coat. So he wore a blanket for the whole trip.

If no volunteer is available, select **Upload a recording** and use [the synthetic Shimla clip](../fixtures/shimla/source.wav). Label the footage “Fictional story · Synthetic demo voice”. Show the upload itself. The reference cut of 4,435 ms applies only to this file. Find the pause by ear for any fresh take.

| Editor field | Shimla example |
| --- | --- |
| Story title | The Shimla Trip |
| Question | What did Papa forget to pack? |
| A | His wallet |
| B · correct | His winter coat |
| C | The camera |
| D | The hotel keys |
| Preview caption | It was our first winter in Shimla. Papa forgot to pack … |

## Shot list and voiceover

| Time | Picture and action | Sound |
| --- | --- | --- |
| 0:00–0:10 | Open on the fire and Dadi’s portrait during the preview. Cut to the question. Hold the four options with no selection. | Let Dadi speak up to “Papa forgot to pack …” Pause. “What would you guess?” |
| 0:10–0:23 | Return to the snowy landing page. Choose **Start a gathering**, enter Dadi and select **Create room**. | “Every winter, someone asks Dadi to tell that story again. This year everyone’s in a different city. So we made a place to meet by the fire.” |
| 0:23–0:35 | Select **Invite someone**. Cut past the private link. Show Asha and Ravi each choosing **Join gathering**, then all three portraits together. | “This is Kahaani. Dadi invites the family. Asha’s on her laptop, Ravi’s on his phone, and they can both see who’s here.” |
| 0:35–0:50 | Choose **Tell a story** and **Start recording**. Show the microphone responding to speech. Select **Stop recording** and **Use this recording**. Label any cut across processing time. | “Dadi tells the whole story in one take. She leaves a little silence just before the surprise.” Keep this recording take muted so the audience can play along. |
| 0:50–1:04 | In **Find the perfect pause.**, show the waveform and only the opening words. Cut around the hidden text. Show the marker move, then **Play preview**. | “Amazon Transcribe gives Dadi the word timings. She picks the pause and checks it by ear.” Let the preview play alone. |
| 1:04–1:16 | Show the title, handwritten question and choices. Crop out the correct-answer control and ending while Dadi checks them privately. Show **Approve for the room**. | “Dadi writes the question herself. She checks both clips, marks the answer and decides when the story’s ready.” |
| 1:16–1:24 | Choose **Start round**. Stay with Ravi through the countdown, voice and pause. | Give the storyteller the full audio track. |
| 1:24–1:39 | Keep the entire 15-second vote in real time. Asha chooses B and Ravi chooses D. Refresh Asha’s tab. Hold her locked selection as the same countdown runs out. | “Asha remembers a coat. Ravi says the hotel keys. Each gets one guess. Even after Asha refreshes, her choice is locked and the clock keeps running.” |
| 1:39–1:52 | When voting closes, Dadi selects **Reveal the ending**. Hold on the storyteller until the recording finishes, then show the scores. | Let “his winter coat. So he wore a blanket for the whole trip” play uninterrupted. Then say “Asha gets a hundred. Ravi gets zero. Dadi told the story, so she sits this round out.” |
| 1:52–2:00 | Ravi sends a heart. Show it rising beside his portrait on Asha’s screen. | “Now imagine hearing that laugh again, in the voice you grew up with.” |
| 2:00–2:24 | Show redacted AWS evidence from the same run. Pair the completed transcription with the editor, show both private WAV objects, then the saved votes and result. Use a small architecture inset for the request path. | “API Gateway sends game actions to Lambda in Mumbai. Lambda cuts the recording into two separate files in private S3 storage. Even if Ravi skips to the very end of the preview, he can’t hear the surprise. DynamoDB records one vote per player and saves the result once.” |
| 2:24–2:40 | Select **Finish and see recap**. Use **Next page** to reach the summary. Select **Download our Wrapped** and open the actual image. End on the fire and wordmark. | “Three people. One story. Two guesses. They can share the card while the recording stays private.” Leave a beat. “Kahaani. The game ends. The stories stay.” |

## Before publishing

- Identify the actual build on screen. Use “AWS Amplify · Mumbai API” only for verified hosted footage. For local footage, distinguish the deployed API from the local simulator. Show real redacted cloud evidence only for operations that ran on AWS.
- If timed words are unavailable, drag the marker and say “Dadi finds the quiet spot on the waveform and checks the pause by ear.” Correct any misheard caption before approval. The question is written by the narrator. Live Bedrock generation remains unavailable.
- Keep the setup and ending together in the same performance. If a fresh take runs longer, reclaim seconds from the typing or architecture shots. Leave the vote and spoken reveal intact.
- Review on a phone for captions, legible choices, balanced audio and privacy. Check the final export is 2:40 including the end frame. Verify the video link opens while signed out.
