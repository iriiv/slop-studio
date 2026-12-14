---
name: slop-audio
description: Plan music, sound effects, and Roblox playback behavior for a Slop Studio game or review its audio mix during gameplay.
---

# Map audio to player actions

Read `AGENTS.md`, `docs/10-audio-bible.md`, and the relevant rules in `docs/02-mechanics.md`. Trace one repeatable sequence of player actions. Separate cues that convey information from atmosphere and music.

For each cue, identify the event that starts it, who hears it, whether it follows a world position, how repetitions overlap, and what stops it. Pair essential cues with visual feedback. For music, define the entry point, loop boundary, transition between game states, and behavior on respawn.

Use existing project audio groups and volume preferences. Test rapid repeated inputs, simultaneous events, muted audio, and a round reset. Listen for duplicate playback, abrupt cuts, or an old loop continuing after a transition. If playback is unavailable, state which checks remain.

Hand off a cue list with file paths or verified asset IDs, playback ownership, and unresolved licensing or upload needs. Keep missing sounds clearly marked as planned.
