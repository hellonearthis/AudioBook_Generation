// PURE FUNCTIONAL BOOK PHONETICS DICTIONARY HELPERS
// WHAT: Deterministic pure transformations for per-book phonetic dictionary entries,
//       candidate name discovery, and project_state pronunciationDictionary syncing.
// WHY:  Keeps all dictionary state updates side-effect-free and unit-testable in Jest.

/**
 * WHAT: Normalizes a single phonetic dictionary entry into a frozen canonical record.
 * WHY:  Ensures consistent shape between lexicon.json, project_state.json, and the UI.
 *
 * @param {Readonly<Object>} raw_entry
 * @returns {Readonly<Object>|null}
 */
function normalize_phonetics_dictionary_entry(raw_entry) {
  if (!raw_entry || typeof raw_entry !== "object") {
    return null;
  }

  const target_word = String(raw_entry.target_word || raw_entry.key || "").trim();
  const replacement = String(raw_entry.replacement || raw_entry.value || "").trim();
  if (!target_word || !replacement) {
    return null;
  }

  const entry_type = ["respelling", "phoneme", "expansion"].includes(raw_entry.type)
    ? raw_entry.type
    : "respelling";

  return Object.freeze({
    target_word,
    replacement,
    type: entry_type,
    case_sensitive: Boolean(raw_entry.case_sensitive),
    notes: String(raw_entry.notes || "").trim()
  });
}

/**
 * WHAT: Inserts or updates a phonetic dictionary entry by target_word (case-insensitive unless case_sensitive).
 * WHY:  Produces a new sorted, immutable array without mutating the caller's list.
 *
 * @param {ReadonlyArray<Object>} existing_entries
 * @param {Readonly<Object>} raw_new_entry
 * @returns {ReadonlyArray<Object>}
 */
function upsert_phonetics_entry(existing_entries, raw_new_entry) {
  const normalized_new = normalize_phonetics_dictionary_entry(raw_new_entry);
  if (!normalized_new) {
    return Array.isArray(existing_entries) ? existing_entries : [];
  }

  const safe_existing = Array.isArray(existing_entries) ? existing_entries : [];
  const filtered_entries = safe_existing.filter((item) => {
    if (!item || typeof item.target_word !== "string" || !item.target_word) return false;
    if (normalized_new.case_sensitive || item.case_sensitive) {
      return item.target_word !== normalized_new.target_word;
    }
    return item.target_word.toLowerCase() !== normalized_new.target_word.toLowerCase();
  });

  return Object.freeze(
    [...filtered_entries, normalized_new].toSorted((entry_a, entry_b) =>
      entry_a.target_word.localeCompare(entry_b.target_word, undefined, { sensitivity: "base" })
    )
  );
}

/**
 * WHAT: Removes a phonetic dictionary entry matching target_word.
 * WHY:  Returns a fresh immutable array without mutating existing state.
 *
 * @param {ReadonlyArray<Object>} existing_entries
 * @param {string} target_word_to_remove
 * @returns {ReadonlyArray<Object>}
 */
function remove_phonetics_entry(existing_entries, target_word_to_remove, is_case_sensitive = false) {
  const safe_existing_entries = Array.isArray(existing_entries) ? existing_entries : [];
  const trimmed_target_word = String(target_word_to_remove || "").trim();
  if (!trimmed_target_word) {
    return safe_existing_entries;
  }

  const lowercase_target_word = trimmed_target_word.toLowerCase();
  // WHAT: Keeps every entry that does not match the target word according to case-sensitivity.
  // WHY:  Respecting case_sensitive ensures deleting "US" does not accidentally wipe a separate
  //       lowercase rule for "us" when both exist in the same book lexicon.
  return Object.freeze(
    safe_existing_entries.filter((dictionary_entry) => {
      const existing_target_word = String((dictionary_entry && dictionary_entry.target_word) || "").trim();
      if (!existing_target_word) {
        return false;
      }
      if (is_case_sensitive || dictionary_entry.case_sensitive) {
        return existing_target_word !== trimmed_target_word;
      }
      return existing_target_word.toLowerCase() !== lowercase_target_word;
    })
  );
}

/**
 * WHAT: Converts a phonetic dictionary entry list into a flat key->value dictionary object.
 * WHY:  Uses a single O(n) pass via Object.fromEntries instead of copying the accumulator
 *       object on every reduce step (which would be O(n^2) on large fantasy glossaries),
 *       keeping project_state.pronunciationDictionary synchronized with lexicon.json.
 *
 * @param {ReadonlyArray<Object>} entries_list
 * @returns {Readonly<Record<string, string>>}
 */
function build_pronunciation_dictionary_map(entries_list) {
  const safe_entries_list = Array.isArray(entries_list) ? entries_list : [];
  const normalized_dictionary_pairs = [];

  for (const raw_dictionary_entry of safe_entries_list) {
    const normalized_dictionary_entry = normalize_phonetics_dictionary_entry(raw_dictionary_entry);
    if (normalized_dictionary_entry) {
      normalized_dictionary_pairs.push([
        normalized_dictionary_entry.target_word,
        normalized_dictionary_entry.replacement
      ]);
    }
  }

  return Object.freeze(Object.fromEntries(normalized_dictionary_pairs));
}

/**
 * WHAT: Combines cast character names and manuscript-scanned tokens into suggested candidate chips,
 *       excluding terms already defined in the book's phonetics dictionary.
 * WHY:  Helps users quickly spot character names, places, and sci-fi/fantasy terms that need respelling.
 *
 * @param {ReadonlyArray<string>} cast_character_names
 * @param {ReadonlyArray<Readonly<{ token: string, frequency?: number, is_acronym?: boolean }>>} scanned_tokens
 * @param {ReadonlyArray<Object>} existing_entries
 * @param {number} max_candidates
 * @returns {ReadonlyArray<Readonly<{ token: string, source: string, frequency: number }>>}
 */
function merge_cast_and_scanned_candidates(
  cast_character_names,
  scanned_tokens,
  existing_entries,
  max_candidates = 36
) {
  const safe_max_candidates = Math.max(0, Number.isFinite(Number(max_candidates)) ? Number(max_candidates) : 36);
  if (safe_max_candidates === 0) {
    return Object.freeze([]);
  }

  const existing_keys = new Set(
    (Array.isArray(existing_entries) ? existing_entries : [])
      .map((entry) => String(entry && entry.target_word || "").trim().toLowerCase())
      .filter(Boolean)
  );

  const seen_tokens = new Set();
  const candidates = [];

  const ignored_cast_names = new Set(["narrator", "unknown", "speaker"]);
  for (const raw_cast_name of Array.isArray(cast_character_names) ? cast_character_names : []) {
    if (candidates.length >= safe_max_candidates) break;
    const trimmed_name = String(raw_cast_name || "").trim();
    const lower_name = trimmed_name.toLowerCase();
    if (!trimmed_name || ignored_cast_names.has(lower_name) || existing_keys.has(lower_name) || seen_tokens.has(lower_name)) {
      continue;
    }
    seen_tokens.add(lower_name);
    candidates.push(Object.freeze({ token: trimmed_name, source: "cast", frequency: 999 }));
  }

  for (const scanned_item of Array.isArray(scanned_tokens) ? scanned_tokens : []) {
    if (candidates.length >= safe_max_candidates) break;
    const token_text = String(scanned_item && scanned_item.token || "").trim();
    const lower_token = token_text.toLowerCase();
    if (!token_text || ignored_cast_names.has(lower_token) || existing_keys.has(lower_token) || seen_tokens.has(lower_token)) {
      continue;
    }
    seen_tokens.add(lower_token);
    candidates.push(
      Object.freeze({
        token: token_text,
        source: scanned_item.is_acronym ? "acronym" : "manuscript",
        frequency: Number(scanned_item.frequency) || 1
      })
    );
  }

  return Object.freeze(candidates.slice(0, safe_max_candidates));
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    normalize_phonetics_dictionary_entry,
    upsert_phonetics_entry,
    remove_phonetics_entry,
    build_pronunciation_dictionary_map,
    merge_cast_and_scanned_candidates
  };
} else if (typeof window !== "undefined") {
  window.PhoneticsDictionaryPure = {
    normalize_phonetics_dictionary_entry,
    upsert_phonetics_entry,
    remove_phonetics_entry,
    build_pronunciation_dictionary_map,
    merge_cast_and_scanned_candidates
  };
}
