# Keelwalker starter kit

Prompt files for building an original mech combat sim in Claude Code. "Keelwalker" is a working title. Rename it with a find and replace.

## Setup

1. Make an empty folder and copy everything here into it, including the hidden `.claude` folder.
2. Run `git init`, then commit. Worktree agents need at least one commit.
3. Start Claude Code in that folder with Opus 5.6 as the main model.
4. Run `/agents` or ask "which project agents do you have?" You should see five.
5. Paste `prompts/00-kickoff.md`. When it finishes, go to the next one.

## Files

| File | What it does |
|---|---|
| `CLAUDE.md` | Rules every session reads |
| `docs/SPEC.md` | What the game is, with starting numbers |
| `docs/ART.md` | Art brief. The art-director agent fills it in |
| `docs/PROGRESS.md` | Handoff notes between sessions |
| `.claude/agents/*.md` | The five agents |
| `prompts/00` to `06` | One prompt per phase, in order |

## Where you come in

- **After phase 1:** play the grey box. Don't move on until it feels heavy and good.
- **After phase 2:** pick one of the art directions.
- **After phase 5:** play a full mission.

Start a fresh session for each phase. `PROGRESS.md` carries the context over.

If a model alias in an agent file isn't on your plan, change its `model:` line to `inherit`.
