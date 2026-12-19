// WHAT: Directorial Staging and Speech Tag Harvester Service.
// WHY: In audiobook production, AI models need micro-level acoustic and directorial context to sound natural.
//      This service harvests speech tags (e.g. "her voice was flat, clipped by the environmental seal of her collar")
//      and synthesizes them with character profiles to enrich dialogue cards with [Voice Quality], [Prosody],
//      [Style], and [Emotion] without destroying or truncating narrative prose.

// WHAT: Pre-compiled module-level regular expressions for narrative acoustic cues.
// WHY: Hoisting regexes to module scope avoids repeatedly recompiling complex regex state machines across thousands of lines.
const EXPLICIT_VOICE_REGEX = /\b(?:her|his|their|[a-zA-Z]+'s)\s+voice\s+(?:was|sounded|became|grew)\s+([^.]+)/i;
const PARTICIPLE_VOICE_REGEX = /\b(?:(?:her|his|their|[a-zA-Z]+'s)\s+)?voice\s+(softening|cracking|breaking|dropping|rising|tightening|wavering|trembling|quivering|faltering|thickening)([^,.]*)/i;
const PREP_TONE_REGEX = /\b(?:in|with)\s+an?\s+([^.]+?)\s+(?:voice|tone|cadence|rasp|murmur|whisper|growl|inflection|diction)\b/i;
const SPEECH_VERB_REGEX = /(?:,\s*)?(?:(?:the\s+[a-zA-Z\s]{1,30}?|[a-zA-Z]+)\s+)?\b(whispered|murmured|muttered|breathed|hissed|shouted|yelled|bellowed|screamed|roared|gasped|choked|sobbed|snapped|barked|growled|spat|stammered|faltered|sighed|laughed|chuckled|replied|answered|said|asked|called|warned|commanded|inquired|demanded|implored|pleaded|jeered|taunted|teased|bantered)\b(?:\s+\b(softly|quietly|gently|faintly|flatly|coldly|monotonously|harshly|bitterly|sharply|wearily|tiredly|heavily|urgently|desperately|breathlessly|huskily|dryly|slowly|firmly|smoothly|questioningly|inquisitively|curiously|nervously|anxiously|playfully|mockingly|sardonically)\b)?/i;

const ACOUSTIC_FLAG_PATTERNS = Object.freeze({
  whisper: /\b(?:whisper\w*|murmur\w*)\b/i,
  flat: /\b(?:flat|clipped)\b/i,
  soft: /\b(?:softening|quiet\w*)\b/i,
  hesitant: /\b(?:cracking|trembling)\b/i,
  urgent: /\burgent\w*\b/i,
  weary: /\b(?:weary|exhaustion)\b/i,
  amused: /\bamused\b/i,
  questioning: /\b(?:questioning|inquisitive|asking)\b/i
});
const VOICE_PREFIX_CLEANUP_REGEX = /^(?:her|his|their)\s+voice\s+(?:was|sounded|became|grew)\s+/i;

/**
 * Extracts acoustic, prosody, and emotional cues from narrative context surrounding dialogue.
 *
 * @param {string} text Narrative text snippet (e.g. succeeding context)
 * @returns {object} Extracted acoustic features
 */
function extract_acoustic_cues_from_narrative_context(text) {
  if (!text || typeof text !== "string") {
    return null;
  }

  const clean_text = text.trim();
  const cues = {
    vocal_clause: null,
    speech_verb: null,
    speech_adverb: null,
    in_tone_phrase: null,
    is_whisper: false,
    is_shout: false,
    is_flat: false,
    is_soft: false,
    is_harsh: false,
    is_hesitant: false,
    is_urgent: false,
    is_weary: false,
    is_amused: false,
    is_questioning: false,
    raw_acoustic_phrase: null
  };

  // 1. Explicit voice/delivery clauses:
  // e.g. "Her voice was flat, clipped by the environmental seal of her collar."
  const explicit_voice_match = EXPLICIT_VOICE_REGEX.exec(clean_text);
  if (explicit_voice_match && explicit_voice_match[1]) {
    cues.vocal_clause = explicit_voice_match[1].trim();
    cues.raw_acoustic_phrase = cues.vocal_clause;
  }

  // 2. Dynamic voice participle clauses:
  // e.g. "her voice softening slightly against the warm cedar"
  const participle_voice_match = PARTICIPLE_VOICE_REGEX.exec(clean_text);
  if (participle_voice_match && participle_voice_match[0]) {
    const participle_clause = participle_voice_match[0].trim();
    if (!cues.vocal_clause) cues.vocal_clause = participle_clause;
    if (!cues.raw_acoustic_phrase) cues.raw_acoustic_phrase = participle_clause;
  }

  // 3. Prepositional tone phrases:
  // e.g. "in a low, gravelly rasp", "with a quiet resolve", "in a clipped administrative tone"
  const prep_tone_match = PREP_TONE_REGEX.exec(clean_text);
  if (prep_tone_match && prep_tone_match[1]) {
    cues.in_tone_phrase = `${prep_tone_match[1].trim()} tone`;
    if (!cues.raw_acoustic_phrase) cues.raw_acoustic_phrase = cues.in_tone_phrase;
  }

  // 4. Speech tag verbs & adverbs:
  // e.g. "she said", "he whispered softly", "Mara answered softly", "she snapped bitterly"
  const verb_match = SPEECH_VERB_REGEX.exec(clean_text);
  if (verb_match) {
    cues.speech_verb = verb_match[1] ? verb_match[1].toLowerCase() : null;
    cues.speech_adverb = verb_match[2] ? verb_match[2].toLowerCase() : null;
  }

  // Evaluate descriptive acoustic flags using word boundaries
  const combined_search = `${clean_text} ${cues.raw_acoustic_phrase || ""}`;

  if (cues.speech_verb === "whispered" || cues.speech_verb === "murmured" || cues.speech_verb === "breathed" || ACOUSTIC_FLAG_PATTERNS.whisper.test(combined_search)) {
    cues.is_whisper = true;
  }
  if (cues.speech_verb === "shouted" || cues.speech_verb === "yelled" || cues.speech_verb === "bellowed" || cues.speech_verb === "screamed" || cues.speech_verb === "roared") {
    cues.is_shout = true;
  }
  if (ACOUSTIC_FLAG_PATTERNS.flat.test(combined_search) || cues.speech_adverb === "flatly" || cues.speech_adverb === "coldly") {
    cues.is_flat = true;
  }
  if (cues.speech_adverb === "softly" || cues.speech_adverb === "quietly" || cues.speech_adverb === "gently" || ACOUSTIC_FLAG_PATTERNS.soft.test(combined_search)) {
    cues.is_soft = true;
  }
  if (cues.speech_verb === "snapped" || cues.speech_verb === "barked" || cues.speech_verb === "growled" || cues.speech_adverb === "harshly" || cues.speech_adverb === "bitterly") {
    cues.is_harsh = true;
  }
  if (cues.speech_verb === "stammered" || cues.speech_verb === "faltered" || cues.speech_verb === "choked" || ACOUSTIC_FLAG_PATTERNS.hesitant.test(combined_search)) {
    cues.is_hesitant = true;
  }
  if (cues.speech_adverb === "urgently" || cues.speech_adverb === "desperately" || cues.speech_adverb === "breathlessly" || ACOUSTIC_FLAG_PATTERNS.urgent.test(combined_search)) {
    cues.is_urgent = true;
  }
  if (cues.speech_adverb === "wearily" || cues.speech_adverb === "tiredly" || ACOUSTIC_FLAG_PATTERNS.weary.test(combined_search)) {
    cues.is_weary = true;
  }
  if (cues.speech_verb === "laughed" || cues.speech_verb === "chuckled" || ACOUSTIC_FLAG_PATTERNS.amused.test(combined_search)) {
    cues.is_amused = true;
  }
  if (cues.speech_verb === "asked" || cues.speech_verb === "inquired" || cues.speech_adverb === "questioningly" || cues.speech_adverb === "inquisitively" || ACOUSTIC_FLAG_PATTERNS.questioning.test(combined_search)) {
    cues.is_questioning = true;
  }

  return cues;
}

/**
 * Synthesizes character profile defaults with context-extracted acoustic cues
 * to construct a complete Qwen style object and a rich direction string.
 */
function build_directorial_style_for_dialogue(dialogue_text, speaker_name, speaker_profile, acoustic_cues, active_relationship) {
  const profile = speaker_profile || {};
  const cues = acoustic_cues || {};

  // Age & Gender
  const age_range = profile.age || "Adult";
  const gender = profile.gender || "Unknown";

  // Pitch
  let pitch = "medium";
  if (cues.is_whisper || cues.is_flat) {
    pitch = "low";
  } else if (cues.is_shout) {
    pitch = "high";
  } else if (profile.voiceProfile && /low/i.test(profile.voiceProfile)) {
    pitch = "low";
  } else if (profile.voiceProfile && /high/i.test(profile.voiceProfile)) {
    pitch = "high";
  }

  // Vocal Texture
  let vocal_texture = "smooth and controlled";
  if (cues.raw_acoustic_phrase) {
    vocal_texture = cues.raw_acoustic_phrase.trim();
  } else if (cues.is_whisper) {
    vocal_texture = "soft, breathy whisper";
  } else if (cues.is_flat) {
    vocal_texture = "flat, clipped timbre with minimal inflection";
  } else if (cues.is_harsh) {
    vocal_texture = "sharp, hard-edged timbre";
  } else if (cues.is_hesitant) {
    vocal_texture = "breathless, cracked vocal texture";
  } else if (cues.is_soft) {
    vocal_texture = "gentle, subdued projection";
  } else if (profile.traits) {
    // Extract first trait clause
    const trait_snippet = profile.traits.split(/[;,.]/)[0].trim().toLowerCase();
    vocal_texture = `${trait_snippet} delivery`;
  }

  // Pacing
  let pacing = "normal";
  if (cues.is_flat || cues.is_weary) {
    pacing = "measured";
  } else if (cues.is_urgent || cues.is_shout) {
    pacing = "fast";
  } else if (cues.is_hesitant || cues.is_soft || cues.is_whisper) {
    pacing = "slow";
  } else if (profile.voiceProfile && /slow/i.test(profile.voiceProfile)) {
    pacing = "slow";
  }

  // Cadence
  let cadence = "steady cadence";
  if (cues.is_flat || (profile.voiceProfile && /clipped/i.test(profile.voiceProfile))) {
    cadence = "clipped, precise speech";
  } else if (cues.is_whisper) {
    cadence = "hushed, intimate cadence";
  } else if (cues.is_hesitant) {
    cadence = "hesitant, unsteady rhythm";
  } else if (cues.is_urgent) {
    cadence = "rapid, breathless cadence";
  } else if (cues.is_questioning) {
    cadence = "inquisitive cadence with rising terminal inflection";
  } else if (profile.voiceProfile && /ceremonial/i.test(profile.voiceProfile)) {
    cadence = "ceremonial, rhythmic cadence";
  }

  // Acting Persona
  let acting_persona = "natural speaker";
  if (profile.identityBackground) {
    // Extract key role noun phrase (e.g. "Directorate inspector", "Custodian of the cloister", etc.)
    let role_match = profile.identityBackground.split(/(?:tasked with|responsible for|who is|an adult|serving as|[;.,])/i)[0].trim();
    if (role_match && role_match.length < 80) {
      acting_persona = role_match.toLowerCase();
    } else {
      acting_persona = (profile.personalityTraits || profile.traits || "focused character").split(/[;.,]/)[0].trim().toLowerCase();
    }
  } else if (profile.personalityTraits || profile.traits) {
    acting_persona = (profile.personalityTraits || profile.traits).split(/[;.,]/)[0].trim().toLowerCase();
  } else if (speaker_name && speaker_name !== "Character" && speaker_name !== "Unknown") {
    acting_persona = `${speaker_name.toLowerCase()} persona`;
  }

  // Vocal Technique
  let vocal_technique = "steady rhythm and clear articulation";
  if (cues.is_flat) {
    vocal_technique = "compressed timbre, minimal pitch inflection";
  } else if (cues.is_whisper) {
    vocal_technique = "soft intimate attack, close mic proximity";
  } else if (cues.is_harsh) {
    vocal_technique = "sharp staccato emphasis and projected volume";
  } else if (cues.is_soft) {
    vocal_technique = "soft attack, resonant and subdued projection";
  } else if (cues.is_questioning) {
    vocal_technique = "rising terminal pitch inflection";
  } else if (profile.voiceProfile && /compressed/i.test(profile.voiceProfile)) {
    vocal_technique = "compressed timbre with procedural diction";
  }

  // Rich Emotion
  let rich_emotion = "calm delivery";
  if (cues.is_flat) {
    rich_emotion = "flat composure, procedural detachment";
  } else if (cues.is_whisper) {
    rich_emotion = "hushed secrecy, suppressed tension";
  } else if (cues.is_harsh) {
    rich_emotion = "contained irritation or sharp demand";
  } else if (cues.is_hesitant) {
    rich_emotion = "vulnerable hesitation or disbelief";
  } else if (cues.is_soft) {
    rich_emotion = "gentle reverent calm";
  } else if (cues.is_urgent) {
    rich_emotion = "pressing urgency";
  } else if (cues.is_questioning) {
    rich_emotion = "curious, questioning delivery";
  } else if (profile.currentEmotion) {
    rich_emotion = profile.currentEmotion;
  }

  // Synthesize Concise Direction
  let direction = "";
  if (cues.raw_acoustic_phrase) {
    // Clean up phrase for direct parenthetical direction
    let clean_phrase = cues.raw_acoustic_phrase.replace(VOICE_PREFIX_CLEANUP_REGEX, '');
    clean_phrase = clean_phrase.charAt(0).toUpperCase() + clean_phrase.slice(1);
    direction = clean_phrase.endsWith('.') ? clean_phrase : `${clean_phrase}.`;
  } else if (cues.is_whisper) {
    direction = "Soft, intimate whisper with hushed breathy delivery.";
  } else if (cues.is_flat) {
    direction = "Flat, clipped delivery with procedural composure.";
  } else if (cues.is_soft) {
    direction = "Soft, gentle delivery with quiet reverence.";
  } else if (cues.is_harsh) {
    direction = "Sharp, commanding delivery with hardened edge.";
  } else if (cues.is_questioning) {
    direction = "Inquisitive, questioning delivery with slight upward inflection.";
  } else {
    direction = `${rich_emotion.charAt(0).toUpperCase() + rich_emotion.slice(1)}, ${pacing} conversational delivery.`;
  }

  // Subtext / Relationship dynamic
  let intent = "Direct dialogue delivery.";
  if (active_relationship && active_relationship.relation_tone) {
    intent = `Interpersonal tone: ${active_relationship.relation_tone} (${active_relationship.relation_type || "interpersonal"}). ${direction}`;
  }

  return {
    direction,
    emotion: cues.is_whisper ? "whisper" : (cues.is_flat ? "calm" : (cues.is_harsh ? "angry" : (cues.is_questioning ? "questioning" : "calm"))),
    qwen_style: {
      age_range,
      gender,
      pitch,
      vocal_texture,
      pacing,
      cadence,
      acting_persona,
      vocal_technique,
      rich_emotion
    },
    intent
  };
}

// WHAT: Iterates through each script segment to harvest surrounding narrative speech tags and enrich dialogue cues.
// WHY: We examine adjacent narrator text (succeeding and preceding) to extract delivery details (whispers, flat delivery, etc.)
//      while leaving the original narrator prose completely intact.
function enrich_script_segments_with_directorial_staging(script_segments, voice_mapping, relationships) {
  if (!Array.isArray(script_segments) || script_segments.length === 0) {
    return script_segments || [];
  }

  const voice_map = voice_mapping && typeof voice_mapping === "object" ? voice_mapping : {};
  const active_relationships = Array.isArray(relationships) ? relationships : [];

  const has_any_acoustic_signal = (cues_obj) => Boolean(
    cues_obj && (
      cues_obj.raw_acoustic_phrase ||
      cues_obj.speech_verb ||
      cues_obj.is_whisper || cues_obj.is_shout || cues_obj.is_flat ||
      cues_obj.is_soft || cues_obj.is_harsh || cues_obj.is_hesitant ||
      cues_obj.is_urgent || cues_obj.is_weary || cues_obj.is_amused ||
      cues_obj.is_questioning
    )
  );

  return script_segments.map((segment, segment_index_counter) => {
    if (!segment || typeof segment !== "object") {
      return segment;
    }

    if (segment.type !== "dialogue") {
      // WHAT: Supplying narrator segments with default storytelling style parameters without mutating input.
      if (!segment.qwen_style) {
        return {
          ...segment,
          qwen_style: {
            age_range: "Adult",
            gender: "Unknown",
            pitch: "medium",
            vocal_texture: "clear, neutral studio presence",
            pacing: "normal",
            cadence: "steady cadence",
            acting_persona: "omniscient storyteller",
            vocal_technique: "steady rhythmic delivery",
            rich_emotion: "neutral and observant"
          }
        };
      }
      return segment;
    }

    // WHAT: Checking user lock status on dialogue cards (respect locks even if qwen_style is missing).
    // WHY: Preserves human directorial interventions as ground truth so automated passes do not overwrite them.
    if (segment.is_user_locked && segment.direction && segment.direction !== "expressive delivery") {
      if (segment.qwen_style) {
        return segment;
      }
    }

    const next_segment = script_segments[segment_index_counter + 1];
    const prev_segment = script_segments[segment_index_counter - 1];
    const succeeding_context = next_segment && next_segment.type === "narrator" ? (next_segment.text || "") : "";
    const preceding_context = prev_segment && prev_segment.type === "narrator" ? (prev_segment.text || "") : "";

    const speaker_name = typeof segment.speaker === "string" && segment.speaker ? segment.speaker : "Character";
    const speaker_profile = Object.hasOwn(voice_map, speaker_name) ? (voice_map[speaker_name] || {}) : {};
    const normalized_speaker_name = speaker_name.trim().toLowerCase();

    // Find active relationship matching modern (a/b, states) and legacy (source_character/target_character) schemas
    const matched_relationship = active_relationships.find((rel) => {
      if (!rel || typeof rel !== "object") return false;
      const candidate_a = String(rel.a || rel.char_a || rel.source_character || "").trim().toLowerCase();
      const candidate_b = String(rel.b || rel.char_b || rel.target_character || "").trim().toLowerCase();
      return candidate_a === normalized_speaker_name || candidate_b === normalized_speaker_name;
    }) || null;

    let relevant_rel = matched_relationship;
    if (matched_relationship && Array.isArray(matched_relationship.states) && matched_relationship.states.length > 0) {
      const target_index = Number.isInteger(segment.index_position) ? segment.index_position : segment_index_counter;
      const sorted_states = matched_relationship.states
        .filter((s) => s && typeof s === "object")
        .toSorted((a, b) => (a.from_segment ?? a.from?.segment ?? 0) - (b.from_segment ?? b.from?.segment ?? 0));
      let active_state = sorted_states[0];
      for (const candidate_state of sorted_states) {
        const boundary = candidate_state.from_segment ?? candidate_state.from?.segment ?? 0;
        if (boundary <= target_index) {
          active_state = candidate_state;
        } else {
          break;
        }
      }
      relevant_rel = active_state ? { ...matched_relationship, ...active_state } : matched_relationship;
    }

    // Harvest acoustic cues from succeeding context (or preceding context if succeeding has no signals)
    let acoustic_cues = extract_acoustic_cues_from_narrative_context(succeeding_context);
    if (!has_any_acoustic_signal(acoustic_cues)) {
      const alt_cues = extract_acoustic_cues_from_narrative_context(preceding_context);
      if (has_any_acoustic_signal(alt_cues)) {
        acoustic_cues = alt_cues;
      }
    }

    const staged_style = build_directorial_style_for_dialogue(
      segment.text,
      speaker_name,
      speaker_profile,
      acoustic_cues,
      relevant_rel
    );

    if (segment.is_user_locked && segment.direction && segment.direction !== "expressive delivery") {
      return {
        ...segment,
        qwen_style: staged_style.qwen_style
      };
    }

    return {
      ...segment,
      direction: staged_style.direction,
      emotion: (!segment.emotion || segment.emotion === "calm") ? staged_style.emotion : segment.emotion,
      qwen_style: staged_style.qwen_style,
      intent: segment.intent || staged_style.intent
    };
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    extract_acoustic_cues_from_narrative_context,
    build_directorial_style_for_dialogue,
    enrich_script_segments_with_directorial_staging
  };
}

if (typeof window !== "undefined") {
  window.extract_acoustic_cues_from_narrative_context = extract_acoustic_cues_from_narrative_context;
  window.build_directorial_style_for_dialogue = build_directorial_style_for_dialogue;
  window.enrich_script_segments_with_directorial_staging = enrich_script_segments_with_directorial_staging;
}
