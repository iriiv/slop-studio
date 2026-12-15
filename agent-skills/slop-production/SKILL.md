---
name: slop-production
description: Scope a Slop Studio Roblox milestone, assign work across roles, define analytics for a player journey, or prepare a release readiness review.
---

# Plan a playable milestone

Read `AGENTS.md`, `docs/00-vision.md`, and `docs/15-roadmap.md`. Use `interview.md` when available to separate committed features from ideas. Identify the smallest player journey that demonstrates the requested milestone.

Break work into independently verifiable tasks. Give each an owner role, prerequisite, output path, and observable acceptance condition. Use the role profiles in `.agents/roles/` when available. Parallelize independent work and identify the one dependency most likely to delay a playable build.

Plan a Gallery review before integrating any new visual object or 3D model. Assign a real image or video preview and a detailed description to the artist. Track the director’s decision against the exact Gallery ID. **Approve** permits only that version. **Reject** stops integration. **Request changes** requires a new version based on the director’s prompt and a fresh review. Keep integration separate and never launch it automatically.

For analytics, connect each proposed event in `docs/13-analytics.md` to a product decision. Specify when it fires, how to avoid double counting and which players belong in the denominator. Separate measured outcomes from targets.

For release planning, compare actual evidence with `docs/12-qa-plan.md` and check that `docs/14-store-listing.md` describes features in the build. Report blockers, deferred work, and who owns the next decision. Keep publication separate from planning.

## Studio screenshot previews

Let the screenshots speak. For a live run, give only the required fields. Keep the expected result to 10 words. For review, return the verdict and "OK" on success or one visible issue in 10 words or fewer. Omit logs, ASCII art, filenames, code, steps and explanations. Reserve detailed reports for explicit requests.
