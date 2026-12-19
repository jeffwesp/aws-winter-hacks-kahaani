#!/usr/bin/env bash
# Builds a fictional, synthetic-voice story fixture (no real family audio). Needs espeak-ng and sox.
set -euo pipefail
cd "$(dirname "$0")/../fixtures/shimla"
espeak-ng -v en-in -s 150 -w /tmp/k_pre.wav "It was our first winter in Shimla. Papa forgot to pack"
espeak-ng -v en-in -s 150 -w /tmp/k_end.wav "his winter coat. So he wore a blanket for the whole trip."
sox /tmp/k_pre.wav -r 16000 -c 1 -b 16 /tmp/k_pre16.wav pad 0 0.25
sox /tmp/k_end.wav -r 16000 -c 1 -b 16 /tmp/k_end16.wav pad 0.25 0
sox /tmp/k_pre16.wav /tmp/k_end16.wav source.wav
PRE=$(soxi -D /tmp/k_pre16.wav)
SPLIT=$(python3 -c "print(round(($PRE-0.25+0.25)*1000))")
cat > story.json <<JSON
{
  "title": "The Shimla Trip (fictional demo)",
  "language": "en-IN",
  "splitMs": $SPLIT,
  "question": "What did Papa forget to pack?",
  "choices": {"A": "His wallet", "B": "His winter coat", "C": "The camera", "D": "The hotel keys"},
  "correctId": "B",
  "caption": "It was our first winter in Shimla. Papa forgot to pack"
}
JSON
echo "source.wav $(soxi -D source.wav)s, split at ${SPLIT} ms"
