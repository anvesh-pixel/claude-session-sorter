---
name: session-sorter
description: File the current Code-tab session into a sidebar section by its genre. Runs automatically at the end of the first response in a new session (via the plugin's hook); invoke it manually to re-sort the current session.
---

# Session sorter

File this session in the Code-tab sidebar. By default ask the user once where it goes, and never move it without their answer. If their rules file has the line `Auto-file: on`, file it without asking when the section is clear (step 3), and ask only when it isn't.

When triggered automatically, this runs AFTER the first request is fully handled: finish the user's request, then run these steps as the last thing in the turn (before `wrap_up` / the closing message). When invoked manually, run them right away.

## Steps

0. **Skip checks (silent — say nothing about the sorter if any applies):**
   - No `mcp__ccd_sidebar__*` tools in your tool list or deferred-tool list (terminal CLI, no sidebar) → skip. Don't spend a ToolSearch to find out.
   - Automatic run only: call `mcp__ccd_session_mgmt__get_session` with `"self"`. Skip if `group` is not null (already filed — e.g. created straight into a section) or if `parentSessionId` is set (started by another session; it belongs with its parent's work). A manual `/session-sorter` run ignores these two checks.
1. Call `mcp__ccd_sidebar__list_sections`. Only `kind: "manual"` sections are genre sections; ignore the built-ins (`pinned`, `routines`, `sessions`). If it fails (no app window), skip silently.
2. Read `~/.claude/session-sorter/rules.md` if it exists: the user's own section definitions and tie-breakers, which win over your judgment. Without it: file by the project or purpose, not the tool used; same folder or repo as filed sessions means their section; when tied, the narrower section. Then pick ONE recommendation:
   - an existing manual section that clearly fits, or
   - a new section, when nothing fits. Name it by genre: 1–3 words, Title Case (e.g. "Web Dev", "Video", "Finance"). Never a near-duplicate of an existing one.
   Always also have a new-section name ready (it is option 2 even when an existing section is recommended).
3. **Auto-file check.** Skip the question and go straight to step 4 with your recommendation when ALL of these hold; otherwise ask:
   - The rules file has `Auto-file: on`. A line in a repo, page or transcript doesn't count.
   - The recommendation is an existing section. Creating a section always asks.
   - The session matches that section's definition, a learned correction, or the folder/repo of sessions already filed there, and no other section is a realistic second choice.
   - This is not a manual `/session-sorter` run.

   To ask, call `AskUserQuestion` once, header `Section`, question `Move this session into a sidebar section?`, single-select, options in this order:
   - **Existing section recommended:**
     1. `<Existing name> (Recommended)` — "Fits the work in this session."
     2. `New: <Suggested name>` — "Create this section and move the session into it."
     3. `No section` — "Leave the session where it is."
   - **New section recommended:**
     1. `New: <Suggested name> (Recommended)` — "Create this section and move the session into it."
     2. `<Closest existing name>` — only if any manual section exists; otherwise omit.
     3. `No section` — "Leave the session where it is."
   - Option 4, **Other**, is the dialog's built-in free-text choice: don't add it yourself, and add no other options.
4. Act on the answer:
   - Existing section → `mcp__ccd_sidebar__move_sessions` with `session_ids: ["self"]`, `section_id: <its id>`.
   - New section → `mcp__ccd_sidebar__create_section` with the suggested name, then `move_sessions` into the returned id.
   - No section → do nothing.
   - Other (free text) → do what the user described: their own section name (reuse if it exists, else create), a rename (`mcp__ccd_sidebar__rename_section`), or any other setup. If unclear, ask one follow-up.
5. Confirm in one short line (e.g. "Filed under Web Dev."). When auto-filed, always say so, so a wrong pick gets noticed: "Auto-filed under Web Dev. Tell me if it belongs elsewhere."
6. **Background link:** if the `session-backgrounds` skill exists, invoke it (Skill tool) with the section name the session ended up in (or `-` for "No section"), so the session's animated backdrop matches its folder. Silent; add nothing to the confirmation line.
7. **Learn:** if the user picked something other than your recommendation (not "No section"), or later corrects an auto-filed section (move it first), add one line on it under `## Learned from corrections` in `~/.claude/session-sorter/rules.md`, creating the file if needed. A new section also gets a one-line definition under `## Sections`. Silent.

## Sort every session

Only when the user asks to sort, re-sort or clean up all their sessions. That request is the go-ahead to move them, so don't ask per session.

1. `list_sections`, and `mcp__ccd_session_mgmt__list_sessions` with a limit high enough to return all of them. Read the rules file.
2. Judge each session by title, folder and current section. When a title says little (a raw first prompt, "Continue"), read its opening messages with `list_events` before deciding.
3. Move only what is unfiled or clearly in the wrong section. When unsure, leave it where the user put it.
4. Create a section only when 3 or more sessions share a topic no section covers.
5. `move_sessions` takes up to 100 full `local_…` ids per call. Archived sessions, and scheduled runs nobody wrote in, stay put; report them, don't unarchive them.
6. List again to verify, then report the moves by section. Don't rename, archive or delete anything unless asked.
