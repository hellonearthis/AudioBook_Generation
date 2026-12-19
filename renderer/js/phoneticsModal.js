// BOOK PHONETICS DICTIONARY MODAL CONTROLLER
// WHAT: Impure UI/IPC shell for viewing, editing, scanning, and previewing the active book's
//       per-project pronunciation dictionary (<project>/lexicon.json + project_state.json).
// WHY:  Exposes the existing pronunciation_lexicon_service backend to the user for every book.

let active_book_phonetics_entries = [];

/**
 * WHAT: Delegates HTML escaping to the canonical shared helper loaded by editor_card_templates.js.
 * WHY:  Eliminates duplicate regex chains and guarantees identical escaping across every modal.
 *
 * @param {string} raw_value
 * @returns {string}
 */
function escape_phonetics_html_value(raw_value) {
  if (typeof window.escape_shared_html_value === "function") {
    return window.escape_shared_html_value(raw_value);
  }
  return String(raw_value ?? "");
}

/**
 * WHAT: Re-renders a single screenplay card after a vocalization hint action.
 * WHY:  Calls the real editor API (update_single_screenplay_card_in_view) so one-click
 *       tag insertion and alert dismissal refresh the DOM immediately without errors.
 *
 * @param {number} screenplay_segment_index
 */
function refresh_screenplay_card_after_hint_update(screenplay_segment_index) {
  if (typeof update_single_screenplay_card_in_view === "function") {
    update_single_screenplay_card_in_view(screenplay_segment_index, false);
  }
}

/**
 * WHAT: Resolves the active workspace directory and project name for lexicon IPC calls.
 * WHY:  Provides a single consistent check before reading or saving lexicon.json.
 *
 * @returns {{ workspace_dir: string, project_name: string }|null}
 */
function get_active_phonetics_project_context() {
  if (
    typeof active_selected_workspace_directory_path !== "string" ||
    !active_selected_workspace_directory_path ||
    typeof active_loaded_project_state_object !== "object" ||
    !active_loaded_project_state_object ||
    !active_loaded_project_state_object.projectName
  ) {
    return null;
  }
  return {
    workspace_dir: active_selected_workspace_directory_path,
    project_name: active_loaded_project_state_object.projectName
  };
}

/**
 * WHAT: Opens the Book Phonetics Dictionary modal and loads entries from `<project>/lexicon.json`.
 * WHY:  Lets the user manage per-book character names, places, and custom phonetic respellings.
 */
async function open_book_phonetics_dictionary_modal() {
  const modal_el = document.getElementById("book_phonetics_dictionary_modal");
  if (!modal_el) return;

  const project_ctx = get_active_phonetics_project_context();
  if (!project_ctx) {
    alert("Please open a book project first before editing its phonetics dictionary.");
    return;
  }

  const title_book_el = document.getElementById("phonetics_modal_book_name");
  if (title_book_el) {
    title_book_el.textContent = project_ctx.project_name;
  }

  modal_el.classList.remove("d-none");

  try {
    const response = await window.audiobook_api.get_project_lexicon(
      project_ctx.workspace_dir,
      project_ctx.project_name
    );
    active_book_phonetics_entries = (response && response.success && Array.isArray(response.entries))
      ? response.entries
      : [];
  } catch (err) {
    console.error("Failed to load book phonetics dictionary:", err);
    active_book_phonetics_entries = [];
  }

  render_book_phonetics_entries_list();
  await refresh_book_phonetics_candidates();
  await preview_book_phonetics_sample_text();
}

/**
 * WHAT: Closes the Book Phonetics Dictionary modal.
 * WHY:  Standard modal dismissal handler.
 */
function close_book_phonetics_dictionary_modal() {
  const modal_el = document.getElementById("book_phonetics_dictionary_modal");
  if (modal_el) {
    modal_el.classList.add("d-none");
  }
}

/**
 * WHAT: Persists `active_book_phonetics_entries` to `<project>/lexicon.json` and syncs project_state.json.
 * WHY:  Ensures audio_queue_service and Line Inspector both see the updated phonetic dictionary immediately.
 */
async function persist_book_phonetics_entries(candidate_entries_to_persist = active_book_phonetics_entries) {
  const project_ctx = get_active_phonetics_project_context();
  if (!project_ctx) {
    return false;
  }

  const save_res = await window.audiobook_api.save_project_lexicon(
    project_ctx.workspace_dir,
    project_ctx.project_name,
    candidate_entries_to_persist
  );

  // WHAT: Verifies disk persistence succeeded before committing new rules into live UI state.
  // WHY:  Prevents the modal from displaying unsaved rules as if they were written to lexicon.json.
  if (!save_res || !save_res.success) {
    alert("Failed to save phonetics dictionary to lexicon.json.");
    return false;
  }

  active_book_phonetics_entries = candidate_entries_to_persist;
  if (active_loaded_project_state_object && window.PhoneticsDictionaryPure) {
    active_loaded_project_state_object.pronunciationDictionary =
      window.PhoneticsDictionaryPure.build_pronunciation_dictionary_map(active_book_phonetics_entries);
    if (typeof trigger_project_state_disk_flush === "function") {
      await trigger_project_state_disk_flush();
    }
  }
  return true;
}

/**
 * WHAT: Reads the modal form inputs and adds or updates an entry in the book's phonetics dictionary.
 * WHY:  Allows fast entry of phonetic respellings for character names and lore terms.
 */
async function save_book_phonetics_entry_from_form() {
  const word_input = document.getElementById("phonetics_term_input");
  const respelling_input = document.getElementById("phonetics_replacement_input");
  const notes_input = document.getElementById("phonetics_notes_input");
  const case_checkbox = document.getElementById("phonetics_case_sensitive_checkbox");

  if (!word_input || !respelling_input || !window.PhoneticsDictionaryPure) return;

  const target_word = word_input.value.trim();
  const replacement = respelling_input.value.trim();
  if (!target_word || !replacement) {
    alert("Please enter both the Word / Name and its Phonetic Respelling.");
    return;
  }

  const updated_phonetics_entries = window.PhoneticsDictionaryPure.upsert_phonetics_entry(
    active_book_phonetics_entries,
    {
      target_word,
      replacement,
      type: "respelling",
      case_sensitive: Boolean(case_checkbox && case_checkbox.checked),
      notes: notes_input ? notes_input.value.trim() : ""
    }
  );

  const did_persist_to_disk = await persist_book_phonetics_entries(updated_phonetics_entries);
  if (!did_persist_to_disk) {
    return;
  }

  word_input.value = "";
  respelling_input.value = "";
  if (notes_input) notes_input.value = "";
  if (case_checkbox) case_checkbox.checked = false;

  render_book_phonetics_entries_list();
  await refresh_book_phonetics_candidates();
  await preview_book_phonetics_sample_text();
}

/**
 * WHAT: Populates the form inputs with an existing entry for quick editing.
 * WHY:  Makes tweaking a phonetic spelling one click instead of retyping.
 *
 * @param {number} entry_index
 */
function edit_book_phonetics_entry(entry_index) {
  const entry = active_book_phonetics_entries[entry_index];
  if (!entry) return;

  const word_input = document.getElementById("phonetics_term_input");
  const respelling_input = document.getElementById("phonetics_replacement_input");
  const notes_input = document.getElementById("phonetics_notes_input");
  const case_checkbox = document.getElementById("phonetics_case_sensitive_checkbox");

  if (word_input) word_input.value = entry.target_word || "";
  if (respelling_input) {
    respelling_input.value = entry.replacement || "";
    respelling_input.focus();
  }
  if (notes_input) notes_input.value = entry.notes || "";
  if (case_checkbox) case_checkbox.checked = Boolean(entry.case_sensitive);
}

/**
 * WHAT: Removes an entry from the book's phonetics dictionary and persists to disk.
 * WHY:  Allows cleaning up unneeded or incorrect phonetic rules.
 *
 * @param {string} target_word
 */
async function delete_book_phonetics_entry(entry_index) {
  if (!window.PhoneticsDictionaryPure) return;
  const entry_to_delete = active_book_phonetics_entries[entry_index];
  if (!entry_to_delete) return;

  // WHAT: Removes the exact selected entry by index while honoring its case_sensitive flag.
  // WHY:  Deleting by index avoids inline JS string-escaping bugs with apostrophes/backslashes
  //       and ensures case-sensitive entries only remove their exact target.
  const updated_phonetics_entries = window.PhoneticsDictionaryPure.remove_phonetics_entry(
    active_book_phonetics_entries,
    entry_to_delete.target_word,
    Boolean(entry_to_delete.case_sensitive)
  );

  const did_persist_to_disk = await persist_book_phonetics_entries(updated_phonetics_entries);
  if (!did_persist_to_disk) {
    return;
  }

  render_book_phonetics_entries_list();
  await refresh_book_phonetics_candidates();
  await preview_book_phonetics_sample_text();
}

/**
 * WHAT: Prefills the Word / Name input when a user clicks a discovered candidate chip.
 * WHY:  Speeds up adding character names and sci-fi/fantasy proper nouns from the book.
 *
 * @param {string} token_value
 */
function select_phonetic_candidate_chip(token_value) {
  const word_input = document.getElementById("phonetics_term_input");
  const respelling_input = document.getElementById("phonetics_replacement_input");
  if (word_input) word_input.value = token_value;
  if (respelling_input) {
    respelling_input.value = "";
    respelling_input.focus();
  }
}

/**
 * WHAT: Handles clicks on a candidate chip using its safe data-token attribute.
 * WHY:  Prevents apostrophes, quotes, or backslashes in fantasy names from breaking onclick JS.
 *
 * @param {HTMLElement} button_element
 */
function handle_phonetic_candidate_chip_click(button_element) {
  if (!button_element) return;
  select_phonetic_candidate_chip(button_element.getAttribute("data-token") || "");
}

/**
 * WHAT: Renders the saved phonetic entries table inside the modal.
 * WHY:  Gives a clear, scannable overview of every phonetic rule active for this book.
 */
function render_book_phonetics_entries_list() {
  const list_el = document.getElementById("phonetics_entries_list");
  const count_el = document.getElementById("phonetics_entries_count");
  if (!list_el) return;

  if (count_el) {
    count_el.textContent = String(active_book_phonetics_entries.length);
  }

  if (active_book_phonetics_entries.length === 0) {
    list_el.innerHTML = `<div class="text-12 text-muted p-12 text-center" style="border: 1px dashed rgba(157, 136, 62, 0.3); border-radius: 6px;">No phonetic rules saved for this book yet. Click a character name above or add one below!</div>`;
    return;
  }

  list_el.innerHTML = active_book_phonetics_entries
    .map((entry, idx) => {
      const safe_word = escape_phonetics_html_value(entry.target_word);
      const safe_replacement = escape_phonetics_html_value(entry.replacement);
      const safe_notes = escape_phonetics_html_value(entry.notes || "");
      const case_badge = entry.case_sensitive
        ? `<span class="badge text-10" style="background: rgba(245,171,53,0.15); color: #f5ab35; border: 1px solid rgba(245,171,53,0.35); padding: 1px 5px; border-radius: 4px;">Exact Case</span>`
        : "";

      return `
        <div class="d-flex justify-content-between align-items-center gap-8 p-8" style="background: rgba(30, 24, 22, 0.65); border: 1px solid rgba(157, 136, 62, 0.24); border-radius: 6px;">
          <div class="d-flex flex-column gap-2" style="min-width: 0; flex: 1;">
            <div class="d-flex align-items-center gap-8 flex-wrap">
              <strong class="text-13 text-silver">${safe_word}</strong>
              <span class="text-muted text-12">→</span>
              <span class="text-13 text-cyan font-mono">${safe_replacement}</span>
              ${case_badge}
            </div>
            ${safe_notes ? `<div class="text-11 text-muted">${safe_notes}</div>` : ""}
          </div>
          <div class="d-flex align-items-center gap-6">
            <button class="cyber_btn btn_secondary p-4-8 text-11 radius-4" onclick="edit_book_phonetics_entry(${idx})" title="Edit this phonetic rule">✏️</button>
            <button class="cyber_btn btn_secondary p-4-8 text-11 radius-4 text-coral" onclick="delete_book_phonetics_entry(${idx})" title="Delete this phonetic rule">🗑️</button>
          </div>
        </div>
      `;
    })
    .join("");
}

/**
 * WHAT: Scans the active book's cast and raw manuscript text for names and rare tokens.
 * WHY:  Surfaces clickable candidate chips so users don't have to hunt through chapters for spellings.
 */
async function refresh_book_phonetics_candidates() {
  const candidates_el = document.getElementById("phonetics_candidates_chips");
  if (!candidates_el || !window.PhoneticsDictionaryPure) return;

  const cast_names = (
    active_loaded_project_state_object &&
    active_loaded_project_state_object.voiceMapping
  )
    ? Object.keys(active_loaded_project_state_object.voiceMapping)
    : [];

  const raw_textarea = document.getElementById("raw_source_book_textarea_editor");
  const manuscript_text = raw_textarea && raw_textarea.value
    ? raw_textarea.value
    : (
        active_loaded_project_state_object &&
        Array.isArray(active_loaded_project_state_object.scriptSegments)
          ? active_loaded_project_state_object.scriptSegments.map((s) => s.text || "").join("\n")
          : ""
      );

  let scanned_tokens = [];
  if (manuscript_text && window.audiobook_api && typeof window.audiobook_api.scan_manuscript_rare_tokens === "function") {
    try {
      // WHAT: Calls the exposed preload bridge (scan_manuscript_rare_tokens) and reads `tokens`.
      // WHY:  Previously called a non-existent IPC method/field so manuscript scanning never ran.
      const scan_res = await window.audiobook_api.scan_manuscript_rare_tokens(manuscript_text, { minimum_occurrences: 1 });
      if (scan_res && scan_res.success && Array.isArray(scan_res.tokens)) {
        scanned_tokens = scan_res.tokens;
      }
    } catch (err) {
      console.warn("Manuscript scan for phonetic candidates failed:", err);
    }
  }

  const merged = window.PhoneticsDictionaryPure.merge_cast_and_scanned_candidates(
    cast_names,
    scanned_tokens,
    active_book_phonetics_entries,
    30
  );

  if (merged.length === 0) {
    candidates_el.innerHTML = `<span class="text-11 text-muted">All discovered cast names and rare tokens already have entries (or no text loaded).</span>`;
    return;
  }

  candidates_el.innerHTML = merged
    .map((item) => {
      const safe_token = escape_phonetics_html_value(item.token);
      const badge_color = item.source === "cast"
        ? "border-color: rgba(191, 157, 171, 0.5); color: #BF9DAB;"
        : "border-color: rgba(157, 136, 62, 0.35); color: #E4D1CA;";
      return `<button type="button" class="cyber_btn btn_secondary p-4-8 text-11 radius-4" style="${badge_color}" data-token="${safe_token}" onclick="handle_phonetic_candidate_chip_click(this)" title="Click to add phonetic respelling for ${safe_token}">${safe_token}</button>`;
    })
    .join("");
}

/**
 * WHAT: Runs a live preview of how the current book's phonetics dictionary transforms sample text.
 * WHY:  Lets the user verify word-boundary matching before running audio synthesis.
 */
async function preview_book_phonetics_sample_text() {
  const sample_input = document.getElementById("phonetics_preview_input");
  const output_el = document.getElementById("phonetics_preview_output");
  if (!sample_input || !output_el) return;

  const sample_text = sample_input.value.trim();
  if (!sample_text) {
    output_el.textContent = "Type a sample sentence above to preview how TTS will read it.";
    return;
  }

  if (window.audiobook_api && typeof window.audiobook_api.preview_lexicon_replacements === "function") {
    try {
      const res = await window.audiobook_api.preview_lexicon_replacements(
        sample_text,
        active_book_phonetics_entries
      );
      if (res && res.success) {
        output_el.textContent = res.transformed_text || sample_text;
        return;
      }
    } catch (err) {
      console.warn("Phonetics preview failed:", err);
    }
  }
  output_el.textContent = sample_text;
}

/**
 * WHAT: Opens the vocalization/delivery edit suggestion popup for a specific screenplay card.
 * WHY:  Explains what change could be made and why (e.g. "Yay laughed" in Narrator prose or
 *       missing inline vocal tag on dialogue) and offers a quick apply/dismiss action.
 *
 * @param {number} segment_index
 */
function open_vocalization_hint_popup(segment_index) {
  if (!active_loaded_project_state_object || !Array.isArray(active_loaded_project_state_object.scriptSegments)) return;
  const seg = active_loaded_project_state_object.scriptSegments[segment_index];
  if (!seg || !window.EditorCardTemplates || typeof window.EditorCardTemplates.detect_card_vocalization_hint !== "function") return;

  const hint = window.EditorCardTemplates.detect_card_vocalization_hint(seg);
  if (!hint) return;

  const modal_el = document.getElementById("vocalization_hint_modal");
  const badge_el = document.getElementById("vocalization_hint_line_badge");
  const what_el = document.getElementById("vocalization_hint_what_text");
  const why_el = document.getElementById("vocalization_hint_why_text");
  const excerpt_el = document.getElementById("vocalization_hint_excerpt_text");
  const apply_btn = document.getElementById("btn_apply_vocalization_hint");
  const dismiss_btn = document.getElementById("btn_dismiss_vocalization_hint");

  if (!modal_el) return;
  if (badge_el) badge_el.textContent = `Line ${segment_index} · ${seg.speaker || "Narrator"}`;
  if (what_el) what_el.textContent = hint.what;
  if (why_el) why_el.textContent = hint.why;
  if (excerpt_el) excerpt_el.textContent = hint.excerpt;

  if (apply_btn) {
    if (hint.kind === "dialogue_missing_tag") {
      apply_btn.classList.remove("d-none");
      apply_btn.textContent = `➕ Insert ${hint.suggested_tag}`;
      apply_btn.onclick = () => apply_vocalization_hint_tag(segment_index, hint.suggested_tag);
    } else {
      apply_btn.classList.add("d-none");
      apply_btn.onclick = null;
    }
  }

  if (dismiss_btn) {
    dismiss_btn.onclick = () => dismiss_vocalization_hint(segment_index);
  }

  modal_el.classList.remove("d-none");
}

/**
 * WHAT: Closes the vocalization suggestion popup modal.
 * WHY:  Standard modal dismissal handler.
 */
function close_vocalization_hint_popup() {
  const modal_el = document.getElementById("vocalization_hint_modal");
  if (modal_el) modal_el.classList.add("d-none");
}

/**
 * WHAT: Inserts the suggested paralinguistic tag onto a dialogue card and persists to disk.
 * WHY:  Gives the editor a one-click fix when acting direction mentions a laugh/sigh/etc.
 *
 * @param {number} segment_index
 * @param {string} tag_text
 */
async function apply_vocalization_hint_tag(segment_index, tag_text) {
  if (!active_loaded_project_state_object || !Array.isArray(active_loaded_project_state_object.scriptSegments)) return;
  const seg = active_loaded_project_state_object.scriptSegments[segment_index];
  if (!seg) return;

  const existing_segment_text = String(seg.text || "").trim();
  // WHAT: Avoid inserting duplicate inline vocalization tags if the user triggers apply twice.
  if (!existing_segment_text.toLowerCase().includes(String(tag_text || "").toLowerCase())) {
    seg.text = `${tag_text} ${existing_segment_text}`.trim();
  }
  if (typeof trigger_project_state_disk_flush === "function") {
    await trigger_project_state_disk_flush();
  }
  refresh_screenplay_card_after_hint_update(segment_index);
  close_vocalization_hint_popup();
}

/**
 * WHAT: Dismisses the vocalization alert badge on a specific card.
 * WHY:  Prevents the alert from reappearing if the editor intentionally wants to keep prose as-is.
 *
 * @param {number} segment_index
 */
async function dismiss_vocalization_hint(segment_index) {
  if (!active_loaded_project_state_object || !Array.isArray(active_loaded_project_state_object.scriptSegments)) return;
  const seg = active_loaded_project_state_object.scriptSegments[segment_index];
  if (!seg) return;

  seg.vocalization_hint_dismissed = true;
  if (typeof trigger_project_state_disk_flush === "function") {
    await trigger_project_state_disk_flush();
  }
  refresh_screenplay_card_after_hint_update(segment_index);
  close_vocalization_hint_popup();
}

