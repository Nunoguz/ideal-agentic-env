---
name: game-design
description: Write the one-page design of a game before it is built - the core loop, the controls, how it is won and lost, what is left out, and the smallest version that shows whether it is fun. Use only when the user runs /game:game-design.
disable-model-invocation: true
argument-hint: "[the idea in a sentence]"
---

# Design a game on one page

Most small games fail because they were too big. This page decides what the first playable version is and, above all, what is not in it.

## 1. Ask, do not invent

The idea is the user's. Read what exists (`docs/game/`, the code), then ask only what is open, at most four questions at a time:
- What does the player **do**, in one verb with one object? ("A ball of moss rolls and collects seeds.")
- What makes the next try different or better? Without an answer there is no loop yet.
- Who plays, on what, for how long at a time?
- What is the reason to make it: a product, an advertisement, a gift, to learn? It decides how much quality it needs.

Offer two or three directions when the user has only a mood. Mark what is your suggestion.

**Originality:** a genre is free, a game is not. Do not take over names, characters, levels, art, music or the exact look of an existing game, not even as a placeholder. When the idea is "like X", write down which rule is meant and give it a form of its own.

## 2. Write `docs/game/design.md`

From `templates/design.md.tmpl` in this skill's directory. One page. Every line is a decision or an open question with a name behind it.

- **The core loop** in at most four steps, with its length in seconds.
- **Controls** for keyboard, touch and gamepad. If touch does not fit in two thumbs, the design is not finished.
- **Numbers** that are felt (speed, jump height, time to react) as first guesses, to be changed by playing.

## 3. Cut

Sort every wish into three lists: first version, later, not at all. The first version has **one** level, one enemy or obstacle, no menu beyond start, no shop, no account, no story. Ask the user to confirm the "not at all" list by name: it is the part people forget.

## 4. The smallest proof

Describe the version that can be played after a day: rectangles, one screen, no sound. Name the question it answers ("is it fun to land on the small platform?") and who will play it. If the answer is no, the page changes before anything is drawn.

## 5. Hand over

Show the page, name the open questions, and suggest the `game-build` skill for the proof. For a big 3D game, or a team that knows an engine, say so: Unity or Unreal, with the maker's plugin (`/core:plugins`), fits better than this plugin.
