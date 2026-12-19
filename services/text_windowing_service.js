/**
 * WHAT: Pure functional text windowing, sliding overlap, and rule-based directorial fallback engine.
 * WHY:  Isolates token/sentence-level paragraph chunking and heuristic fallback screenplay generation
 *       from LLM network dispatch and Electron IPC handlers.
 */

/**
 * WHAT: Divides long manuscript text into sliding overlapping sentence chunks.
 * WHY:  LLMs have finite context windows. Overlapping chunks ensure character introductions or
 *       dialogue scenes split across boundaries maintain cross-window continuity.
 *
 * @param {string} text_content - Full chapter or scene text to chunk.
 * @param {number} [max_chunk_words=1500] - Maximum word budget per window.
 * @param {number} [overlap_words=150] - Number of trailing words from previous window to prepend to next.
 * @returns {readonly string[]} Array of chunked text windows.
 */
function divide_text_into_sliding_overlapping_windows(text_content = "", max_chunk_words = 1500, overlap_words = 150) {
  if (!text_content || typeof text_content !== "string") {
    return [];
  }

  // WHAT: Match punctuated sentences AND any trailing clause without terminal punctuation.
  // WHY:  Without `|$`, trailing text such as a final heading or unpunctuated line was silently dropped.
  const sentence_pattern_regex = /[^.!?]+(?:[.!?]+(?:\s+|$)|$)/g;
  let sentence_matches_list = text_content.match(sentence_pattern_regex);

  if (!sentence_matches_list || sentence_matches_list.length === 0) {
    sentence_matches_list = text_content.split(/\n+/).filter(line_item => line_item.trim().length > 0);
  }
  if (sentence_matches_list.length === 0) {
    sentence_matches_list = [text_content];
  }

  const sentences_metadata_list = [];
  for (let index_counter = 0; index_counter < sentence_matches_list.length; index_counter++) {
    const raw_sentence_string = sentence_matches_list[index_counter];
    const sentence_words_count = raw_sentence_string.trim().split(/\s+/).filter(word => word.length > 0).length;
    sentences_metadata_list.push({
      text: raw_sentence_string,
      word_count: sentence_words_count
    });
  }

  let total_words_count = 0;
  for (let index_counter = 0; index_counter < sentences_metadata_list.length; index_counter++) {
    total_words_count += sentences_metadata_list[index_counter].word_count;
  }
  if (total_words_count <= max_chunk_words) {
    return Object.freeze([text_content]);
  }

  const chunks_list = [];
  let start_sentence_index = 0;

  while (start_sentence_index < sentences_metadata_list.length) {
    let current_chunk_words_sum = 0;
    let end_sentence_index = start_sentence_index;

    while (end_sentence_index < sentences_metadata_list.length) {
      const next_sentence_word_count = sentences_metadata_list[end_sentence_index].word_count;
      if (current_chunk_words_sum + next_sentence_word_count > max_chunk_words && end_sentence_index > start_sentence_index) {
        break;
      }
      current_chunk_words_sum += next_sentence_word_count;
      end_sentence_index++;
    }

    const chunk_sentences_slice = sentences_metadata_list.slice(start_sentence_index, end_sentence_index);
    const chunk_text_content = chunk_sentences_slice.map(item => item.text).join("");
    chunks_list.push(chunk_text_content);

    if (end_sentence_index >= sentences_metadata_list.length) {
      break;
    }

    let overlap_words_sum = 0;
    let overlap_start_index = end_sentence_index - 1;

    while (overlap_start_index > start_sentence_index && overlap_words_sum < overlap_words) {
      overlap_words_sum += sentences_metadata_list[overlap_start_index].word_count;
      overlap_start_index--;
    }

    const next_start_candidate = overlap_start_index + 1;
    if (next_start_candidate <= start_sentence_index) {
      start_sentence_index = start_sentence_index + 1;
    } else {
      start_sentence_index = next_start_candidate;
    }
  }

  return Object.freeze(chunks_list);
}

/**
 * WHAT: Generates standard rule-based directorial and screenplay segments when LLM is unavailable.
 * WHY:  Ensures reliable offline/fallback screenplay generation using regex quotation boundaries.
 *
 * @param {string} text_segment_content - Raw prose text segment.
 * @returns {readonly Object[]} List of constructed screenplay segments.
 */
function generate_rule_based_directorial_fallback(text_segment_content = "") {
  if (!text_segment_content || typeof text_segment_content !== "string") {
    return Object.freeze([]);
  }

  const rule_based_fallback_segments = [];
  const split_paragraph_lines_list = text_segment_content.split(/\n+/);

  for (let line_index_counter = 0; line_index_counter < split_paragraph_lines_list.length; line_index_counter++) {
    const paragraph_string_line = split_paragraph_lines_list[line_index_counter].trim();
    if (!paragraph_string_line) continue;

    const matching_quotes_regex_pattern = /"([^"]+)"/g;
    let matched_regex_substring = null;
    let last_scanned_index_pointer = 0;

    while ((matched_regex_substring = matching_quotes_regex_pattern.exec(paragraph_string_line)) !== null) {
      if (matched_regex_substring.index > last_scanned_index_pointer) {
        const narrator_pre_quote_text = paragraph_string_line.substring(last_scanned_index_pointer, matched_regex_substring.index).trim();
        if (narrator_pre_quote_text) {
          rule_based_fallback_segments.push({
            type: "narrator",
            speaker: "Narrator",
            text: narrator_pre_quote_text,
            intent: "Ominous or standard storytelling description.",
            delivery: {
              pitch: "medium",
              pacing: "normal",
              volume: "normal",
              style_label: "neutral",
              emotion_vector: { happiness: 0.0, sadness: 0.0, anger: 0.0, fear: 0.0, surprise: 0.0, disgust: 0.0, neutral: 1.0, other: 0.0 }
            }
          });
        }
      }

      rule_based_fallback_segments.push({
        type: "dialogue",
        speaker: "Character",
        text: matched_regex_substring[1],
        intent: "Spoken line dialogue requiring expressive delivery.",
        delivery: {
          pitch: "medium",
          pacing: "normal",
          volume: "normal",
          style_label: "neutral",
          emotion_vector: { happiness: 0.0, sadness: 0.0, anger: 0.0, fear: 0.0, surprise: 0.0, disgust: 0.0, neutral: 1.0, other: 0.0 }
        }
      });

      last_scanned_index_pointer = matching_quotes_regex_pattern.lastIndex;
    }

    if (last_scanned_index_pointer < paragraph_string_line.length) {
      const narrator_post_quote_text = paragraph_string_line.substring(last_scanned_index_pointer).trim();
      if (narrator_post_quote_text) {
        rule_based_fallback_segments.push({
          type: "narrator",
          speaker: "Narrator",
          text: narrator_post_quote_text,
          intent: "Ominous or standard storytelling description.",
          delivery: {
            pitch: "medium",
            pacing: "normal",
            volume: "normal",
            style_label: "neutral",
            emotion_vector: { happiness: 0.0, sadness: 0.0, anger: 0.0, fear: 0.0, surprise: 0.0, disgust: 0.0, neutral: 1.0, other: 0.0 }
          }
        });
      }
    }
  }

  return Object.freeze(rule_based_fallback_segments);
}

module.exports = {
  divide_text_into_sliding_overlapping_windows,
  generate_rule_based_directorial_fallback
};

