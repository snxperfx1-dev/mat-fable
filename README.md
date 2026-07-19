# Matrix Trading: Fable — Claude Code Pipeline

This is the same tool as before, restructured to run through **Claude Code**
instead of this chat — which fixes the actual root cause of every manual step
we've hit: Claude Code runs on your own machine with real internet access and
real file access, where this chat sandbox has neither.

## One-time setup

You need **Claude Code** installed — this is a separate Anthropic product from
this chat. Install it from your terminal:
```bash
npm install -g @anthropic-ai/claude-code
```
(Needs Node 18+ — same requirement as the video generator itself.)

Then the usual dependencies, if you haven't already:
```bash
brew install ffmpeg
npm install
npx playwright install chromium
```

Optional, for real narration — create a `.env` file in this folder:
```
ELEVENLABS_API_KEY=your_key_here
ELEVENLABS_VOICE_ID=your_voice_id_here
```

## Running it

```bash
cd fable-claude-code
claude .
```

Then just talk to it naturally, e.g.:
```
Read SKILL.md, then build this week's psychology video.
Topic: The Dopamine Trap. Make sure to search for real current
narration examples, not generic filler, then show me the script
before rendering.
```

Because Claude Code has read `SKILL.md`, it knows: the brand rules (real data,
no fabricated video), the pipeline steps, where scripts and output go, and that
it should show you the expanded script and wait for your approval before
spending render time — same review gate as before, just without you needing to
run each Python/Node command by hand.

## What's already in here

- `scenes/w01_*.json` — the three real, fully-expanded Week 1 scripts (not drafts)
- `scenes/w02_*.json` through `w52_*.json` — structural drafts, need expansion
  before rendering (see `scenes/_NEEDS_REVIEW.txt`)
- `make_scripts.py`, `generate.js`, `template.html` — the actual working pipeline

## The honest difference from the nature-channel guide you sent

That system uses AI-generated video footage (Kling) because it's illustrating
general wildlife behavior — no claim to be a specific real event. Ours can't do
that the same way: faking trading footage or fabricated chart data would
directly contradict the "real, no hype" brand this channel is built on. So this
pipeline renders real data and real text instead of AI video — same automation
principle, different, deliberate visual approach.
