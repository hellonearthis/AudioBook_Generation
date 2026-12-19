# Audiobook Generator — Feature & Polish TODO

A running list of ideas, UX refinements, and production features to explore and implement.

---

## Completed

- [x] **Flippable Screenplay Card Back (ComfyUI Prompt Inspector)**
  - Added `🔄 Prompt` flip toggle on every screenplay card (`#screenplay_card_node_X`) and `compile_card_comfyui_prompt_preview` in `editor_card_templates.js` + `flip_screenplay_card()` in `editor.js`.
  - Flipping a card reveals the live ComfyUI payload: Active Engine, Speaker, Seed, Est. Duration, Anchor, Primary (spoken text), and Secondary (compiled emotional/directorial instruction).

---

## Up Next

- [x] **Character Non-Verbal Vocalizations in Narration (Laughs, Sighs, Curses, Shouts)**
  - Added `services/narrative_vocalization_service.js` with pure dialogue-tag injection (`'Good run,' Yay laughed` -> `[laughs]`) and idempotent standalone character vocalization beats (`She sighed.` -> short character beat), wired via `Tools -> Apply Vocalizations` in the Screenplay Editor.

---

## Notes & Ideas (Add New Items Below)

- [ ] *(Add new ideas here as you test scenes and voices)*
