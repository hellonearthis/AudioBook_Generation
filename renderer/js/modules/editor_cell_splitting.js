/**
 * WHAT: Pure functional text and segment splitting engine.
 * WHY:  Extracts quotation boundary parsing and typographical normalization from DOM handlers.
 */

/**
 * WHAT: Normalizes typographic curly quotes and smart apostrophes to ASCII standard equivalents.
 * WHY:  Guarantees consistent regex matching across manuscripts imported from various word processors or EPUBs.
 *
 * @param {string} raw_manuscript_text - Input text containing potentially curled quotes.
 * @returns {string} Text with normalized ASCII quotation marks.
 */
function normalize_typographic_quotes(raw_manuscript_text = "") {
  if (typeof raw_manuscript_text !== "string") return "";
  return raw_manuscript_text
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");
}

/**
 * WHAT: Pure calculation splitting a single mixed dialogue/narrator segment into distinct segments at quotation boundaries.
 * WHY:  When a single cell contains both spoken quotes and narration attribution (e.g., '"Oh no," said Kin'),
 *       this pure transform separates them into atomic cards without mutating project state or touching the DOM.
 *
 * @param {Readonly<Object>} source_segment - The original segment to divide.
 * @returns {ReadonlyArray<Object>|null} Array of newly created atomic segments, or null if no split boundaries found.
 */
function split_segment_at_quote_boundaries(source_segment) {
  if (!source_segment || typeof source_segment.text !== "string") {
    return null;
  }

  const normalized_text = normalize_typographic_quotes(source_segment.text);
  const quote_delimited_parts = normalized_text.split(/("[^"]*")/g).filter(part => part.trim() !== "");

  if (quote_delimited_parts.length <= 1) {
    return null;
  }

  const split_segments_list = [];

  for (let part_index = 0; part_index < quote_delimited_parts.length; part_index++) {
    const raw_text_part = quote_delimited_parts[part_index].trim();
    if (!raw_text_part) continue;

    const is_dialogue_block = raw_text_part.startsWith('"') && raw_text_part.endsWith('"');
    const clean_text_content = is_dialogue_block ? raw_text_part.replace(/^"|"$/g, '').trim() : raw_text_part;

    split_segments_list.push(Object.freeze({
      index_position: 0,
      type: is_dialogue_block ? "dialogue" : "narrator",
      speaker: is_dialogue_block ? (source_segment.speaker || "Unknown") : "Narrator",
      text: clean_text_content,
      direction: source_segment.direction || (is_dialogue_block ? "steady delivery" : "neutral attribution tone"),
      audioPath: null,
      audioVersions: Object.freeze([])
    }));
  }

  return Object.freeze(split_segments_list);
}

// Universal Module Definition
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalize_typographic_quotes,
    split_segment_at_quote_boundaries
  };
} else if (typeof window !== 'undefined') {
  window.EditorCellSplitting = {
    normalize_typographic_quotes,
    split_segment_at_quote_boundaries
  };
}

