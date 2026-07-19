# Matrix Trading: Fable — Channel Identity & Pipeline Spec

Claude Code: read this file at the start of every session before running anything.

---

## Channel Identity

**Name:** Matrix Trading: Fable
**Lens:** "Every trader has a story." Real algorithmic trading system (F72 framework),
built and traded in the open — real wins, real losses, no curated highlight reel.

**Non-negotiable brand rule:** This channel's entire differentiation is *real data,
no fabrication*. Never generate AI video footage standing in for real charts, real
trades, or real people. Every visual either (a) renders real market data pulled at
generation time, or (b) is an illustrative diagram clearly not claiming to be a live
feed. If a Video Brief asks for something that would misrepresent data as real when
it isn't, flag it and ask before generating.

**Video types, each week:**
- **Concept** (Academy) — teaches one F72/market-structure concept. Tint `#00C2FF`.
- **Psychology** (Nova) — one behavioral/discipline pattern. Tint `#A855F7`.
- **Market** (Weekly Cartography) — real current market read. Tint `#E8B54D`.
  Must use real, freshly-pulled data (price levels, catalysts) — never placeholder
  numbers. If real data isn't available at generation time, stop and say so rather
  than inventing figures.

**Narration voice:** Plain, direct, no hype, no "to the moon" energy. Explains the
"why," not just the "what." Short sentences. Never gives a specific trade
recommendation ("buy here," "sell here") — structural reads only, always paired with
a "not financial advice" line on Market videos.

---

## Tool Stack (already built, this repo)

- `make_scripts.py` — generates JSON scene scripts from the 52-week schedule
- `generate.js` — renders scripts into real video (Playwright capture + ffmpeg mux),
  with optional real ElevenLabs narration if `ELEVENLABS_API_KEY` is set
- `template.html` — the reusable scene-rendering template
- No AI video generation (Kling/Runway/etc.) is used or should be added without
  explicit sign-off — see brand rule above.

---

## Environment Setup (Claude Code should verify these before running anything)

```bash
node --version      # needs 18+
python3 --version    # needs 3.10+
ffmpeg -version      # any recent version
```

If any are missing or too old, stop and tell the user what to install — don't try
to work around a missing dependency silently.

`.env` should contain (create if missing, ask the user for the value):
```
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
```
Both optional — pipeline runs fine without them (silent + music only). Never invent
a placeholder key; leave blank and proceed without narration if the user hasn't
provided one.

---

## The Video Brief

Before generating a real script, Claude Code should have a Video Brief — either
pasted by the user, or built by asking these questions if the user just says
"make this week's videos":

```
WEEK NUMBER:        Which week on the 52-week schedule
VIDEO TYPE:         concept / psychology / market (or all three)
TOPIC:              The specific topic (pull from schedule if not given)
KEY TEACHING POINT: The one thing this video must leave the viewer understanding
REAL EXAMPLES:      Any specific chart pattern, trade, or scenario to reference
                     (must be real or clearly framed as illustrative — see brand rule)
MARKET DATA NEEDED: (market videos only) what needs a fresh web search before writing —
                     current price, key levels, this week's catalysts
TONE NOTES:         Anything specific for this episode beyond the standard voice
```

For **market** videos specifically: Claude Code must actually search for current
data before writing the script — never reuse a previous week's numbers or invent
plausible-sounding figures. If real-time search isn't available in this context,
say so and ask the user to supply the current data instead of guessing.

---

## Pipeline Steps

1. Read this file (`SKILL.md`)
2. If no scripts exist yet for the requested week: run `make_scripts.py`, which
   creates `scenes/w{NN}_{type}.json` files as structural drafts
3. **Expand the draft** — replace `[DRAFT — expand]` placeholders with real,
   substantive content per the Video Brief. This is real writing work, not a
   template fill — do it with the same care as the Week 1 scripts already built
   (see `scenes/w01_concept.json` as the quality bar)
4. Show the user the expanded script and **wait for approval** before rendering —
   same gate as the Director's Brief system: review before spending render time
5. On approval, run: `node generate.js w{NN}_{type}.json`
6. Confirm the output file exists in `output/` and report its real runtime
   (scene durations summed, not assumed)

---

## What Claude Code Should Never Do Silently

- Never invent market data for a Market video — search for it or ask for it
- Never swap in AI-generated video footage without flagging the brand-rule conflict
- Never render a script still containing `[DRAFT — expand]` markers without telling
  the user those sections are unfinished
- Never claim a video is uploaded to YouTube — that's still a manual step unless a
  real YouTube API upload flow has been separately set up and confirmed working
