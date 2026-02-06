# HamsterDamm v1.1 AI Proposal

## Feature: AI Hamster Director

Add a lightweight AI personality layer that generates short, shareable run events and marketplace flavor in real time.

### What it does
- Generates a unique "hamster announcer" line at run start, level-up, and game-over.
- Creates a daily "market mood" modifier (for example: +20% sell value, cat surge warning, microwave discount).
- Produces one-share recap text at end of run (score, chaos highlight, roast/compliment).

### Why it helps virality
- Every run feels a little different without changing core controls.
- Recap text is social-ready and encourages screenshots/shares.
- Daily market mood creates repeat play and FOMO.

### Technical approach
- Keep core game deterministic and local.
- Call an LLM endpoint only at coarse events (start/level-up/end/market-open), not per frame.
- Cache generated text per day/session to limit latency and cost.
- Fail-safe: if offline, use local fallback phrase packs.

### Scope target
- 1 API call per run start + 1 API call on game-over.
- Optional daily call for market mood at app launch.
