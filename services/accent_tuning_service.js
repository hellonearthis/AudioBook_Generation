// =========================================================================
// PURE FUNCTIONAL ACCENT TUNING & ACOUSTIC PROFILING SERVICE
// =========================================================================
// WHAT: Calibrates character voice profiles with dialect-specific acoustic markers,
//       articulatory phonetics, cadence patterns, and strength gradations for Qwen3-TTS.
// WHY: Autoregressive neural speech synthesis models often miss mild accent prompts or
//      suffer from token conflict (e.g., "royal cadence" pulling a French accent toward
//      British RP). This service injects acoustically calibrated phrasing and filters
//      clashing keywords to ensure reliable accent synthesis.

/**
 * WHAT: Registry of supported accents, their phonetic articulatory traits,
 *       and calibrated prompt descriptors across strength tiers.
 */
const ACCENT_PRESET_DEFINITIONS = Object.freeze({
  none: Object.freeze({
    key: "none",
    displayName: "Standard / Neutral",
    phonetic_traits: "Standard broadcast enunciation and balanced pitch contours",
    prompt_leads: Object.freeze({
      subtle: "A natural, clear speaking voice with neutral cadence",
      moderate: "A clear, well-enunciated speaking voice with balanced broadcast cadence",
      pronounced: "A precise, articulated voice with neutral mid-Atlantic cadence",
      heavy: "An authoritative broadcast-standard voice with neutral, balanced enunciation"
    })
  }),
  french: Object.freeze({
    key: "french",
    displayName: "French",
    phonetic_traits: "Softened dental consonants, subtle nasalized vowels, syllable-timed cadence, and rising phrase-final intonation",
    conflict_replacements: Object.freeze({
      "royal cadence": "regal cadence",
      "royal diction": "aristocratic diction",
      "royal tone": "regal tone",
      "bbc": "formal broadcast",
      "queen's english": "aristocratic delivery"
    }),
    prompt_leads: Object.freeze({
      subtle: "speaking English with a subtle French lilt and gentle nasalized vowel coloring",
      moderate: "speaking English with a clear French accent, softened dental consonants, and an elegant cadence",
      pronounced: "a native French speaker speaking English with a distinct French accent, softened dental consonants, and French phonetic cadence",
      heavy: "a native French speaker speaking English with a heavy, prominent French accent, distinct nasalized vowels, and strong French phonetics"
    })
  }),
  british_rp: Object.freeze({
    key: "british_rp",
    displayName: "British (Received Pronunciation - RP)",
    phonetic_traits: "Non-rhotic, elongated broad vowels, crisp plosives, and aristocratic formal cadence",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a subtle British inflection and crisp enunciation",
      moderate: "speaking English with a refined British accent, clear plosives, and measured diction",
      pronounced: "speaking English with an articulate British Received Pronunciation (RP) accent, crisp consonants, and formal cadence",
      heavy: "speaking English with a cut-glass, traditional British aristocratic Received Pronunciation (RP) accent and razor-sharp diction"
    })
  }),
  scottish: Object.freeze({
    key: "scottish",
    displayName: "Scottish",
    phonetic_traits: "Tapped/rolled r's, clipped vowel glides, slightly guttural velar texture, and steady rhythmic brogue",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a gentle Scottish inflection and subtle tapped r's",
      moderate: "speaking English with a clear Scottish brogue, crisp consonants, and rhythmic delivery",
      pronounced: "speaking English with a distinct Scottish accent, rolled r's, clipped vowels, and a steady rhythmic brogue",
      heavy: "a native Scottish speaker speaking English with a thick, rugged Scottish brogue, prominent rolled r's, and dry raspy resonance"
    })
  }),
  welsh: Object.freeze({
    key: "welsh",
    displayName: "Welsh",
    phonetic_traits: "Singsong musical cadence, rising-and-falling pitch lilt, open warm vowels, and soft articulation",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a gentle Welsh lilt and soft melodic cadence",
      moderate: "speaking English with a warm Welsh accent, musical cadence, and open vowels",
      pronounced: "speaking English with a distinct Welsh accent, rich singsong pitch lilt, and expressive melodic cadence",
      heavy: "a native Welsh speaker speaking English with an authentic, lyrical Welsh brogue and strong melodic pitch contours"
    })
  }),
  irish: Object.freeze({
    key: "irish",
    displayName: "Irish",
    phonetic_traits: "Melodic lilt, softened plosives, rounded open vowels, and rhythmic flow",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a gentle Irish lilt and relaxed cadence",
      moderate: "speaking English with a clear Irish accent, melodic lilt, and rounded vowels",
      pronounced: "speaking English with a distinct Irish brogue, musical cadence, and soft enunciation",
      heavy: "a native Irish speaker speaking English with a rich, authentic Irish brogue, vibrant melodic lilt, and warm vowel coloring"
    })
  }),
  german: Object.freeze({
    key: "german",
    displayName: "German",
    phonetic_traits: "Sharp attack on plosives, firmer w (/v/ shift), unvoiced final consonants, and deliberate timing",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a subtle German inflection and precise consonant articulation",
      moderate: "speaking English with a clear German accent, deliberate rhythmic timing, and firm consonants",
      pronounced: "speaking English with a distinct German accent, sharp attack on plosives, and deliberate, precise cadence",
      heavy: "a native German speaker speaking English with a heavy German accent, guttural resonance, and crisp, uncompromising diction"
    })
  }),
  australian: Object.freeze({
    key: "australian",
    displayName: "Australian",
    phonetic_traits: "Broad diphthongs, distinctive vowel shifts, non-rhotic, and casual upward inflection",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a gentle Australian inflection and relaxed cadence",
      moderate: "speaking English with a clear Australian accent, broad vowels, and casual conversational tone",
      pronounced: "speaking English with a distinct Australian accent, wide open vowels, and characteristic upward inflection",
      heavy: "an authentic Australian speaker speaking English with a broad, unmistakable Aussie accent and relaxed drawl"
    })
  }),
  new_zealand: Object.freeze({
    key: "new_zealand",
    displayName: "New Zealand (Kiwi)",
    phonetic_traits: "Clipped short vowels, centralized /ɪ/, and easygoing cadence",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a subtle New Zealand inflection and gentle tone",
      moderate: "speaking English with a natural New Zealand accent and clipped short vowels",
      pronounced: "speaking English with a distinct New Zealand accent, clipped central vowels, and an easygoing rhythm",
      heavy: "an authentic Kiwi speaker speaking English with a prominent New Zealand accent and classic clipped vowel shifts"
    })
  }),
  spanish: Object.freeze({
    key: "spanish",
    displayName: "Spanish / Hispanic",
    phonetic_traits: "Pure five-vowel system without vowel reduction, syllable-timed meter, and crisp light alveolar tap",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a gentle Spanish inflection and rhythmic vowel cadence",
      moderate: "speaking English with a clear Hispanic accent, pure vowel sounds, and a musical flow",
      pronounced: "speaking English with a distinct Spanish accent, crisp light consonant taps, and syllable-timed rhythm",
      heavy: "a native Spanish speaker speaking English with a rich, prominent Hispanic accent, pure open vowels, and melodic timing"
    })
  }),
  italian: Object.freeze({
    key: "italian",
    displayName: "Italian",
    phonetic_traits: "Open vowel endings, expressive musical intonation, lengthened consonants, and lively pitch dynamism",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a gentle Italian lilt and warm vowel resonance",
      moderate: "speaking English with a clear Italian accent, musical intonation, and expressive cadence",
      pronounced: "speaking English with a distinct Italian accent, melodic cadence, and lively pitch contours",
      heavy: "a native Italian speaker speaking English with a passionate, pronounced Italian accent and animated melodic rhythm"
    })
  }),
  russian: Object.freeze({
    key: "russian",
    displayName: "Russian / Slavic",
    phonetic_traits: "Palatalized consonants, unreduced monophthongs, deep resonance, and measured deliberate cadence",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a slight Russian inflection and firm consonants",
      moderate: "speaking English with a clear Russian accent, deep resonance, and measured timing",
      pronounced: "speaking English with a distinct Russian accent, palatalized consonants, and a steady, deliberate cadence",
      heavy: "a native Russian speaker speaking English with a heavy Slavic accent, deep guttural resonance, and firm, dark consonant clusters"
    })
  }),
  japanese: Object.freeze({
    key: "japanese",
    displayName: "Japanese",
    phonetic_traits: "Mora-timed cadence, pitch-accent contours, softened liquid consonants, and clear syllabic articulation",
    prompt_leads: Object.freeze({
      subtle: "speaking English with a gentle Japanese inflection and polite cadence",
      moderate: "speaking English with a clear Japanese accent, even syllable timing, and soft consonants",
      pronounced: "speaking English with a distinct Japanese accent, mora-timed cadence, and precise syllabic enunciation",
      heavy: "a native Japanese speaker speaking English with a prominent Japanese accent, characteristic mora timing, and soft consonants"
    })
  }),
  american_southern: Object.freeze({
    key: "american_southern",
    displayName: "American (Southern Drawl)",
    phonetic_traits: "Elongated diphthongs, relaxed pitch glide, prolonged vowels, warm chest resonance, and slow unhurried pace",
    prompt_leads: Object.freeze({
      subtle: "speaking with a gentle Southern American inflection and warm chest resonance",
      moderate: "speaking with a clear Southern American drawl, relaxed pitch glides, and unhurried cadence",
      pronounced: "speaking with a rich Southern American drawl, elongated vowels, and a slow, warm, deliberate cadence",
      heavy: "speaking with a thick, authentic deep Southern drawl, heavily elongated diphthongs, and resonant, unhurried pacing"
    })
  }),
  american_ny: Object.freeze({
    key: "american_ny",
    displayName: "American (New York / Brooklyn)",
    phonetic_traits: "Non-rhotic vowel shifts, sharp rapid dental attack, forward frontal resonance, and punchy delivery",
    prompt_leads: Object.freeze({
      subtle: "speaking with a slight New York inflection and forward vocal resonance",
      moderate: "speaking with a clear New York accent, sharp consonants, and energetic cadence",
      pronounced: "speaking with a distinct New York accent, punchy consonant attack, and fast, confident streetwise delivery",
      heavy: "speaking with an authentic Brooklyn/New York accent, strong vowel shifts, sharp dental attack, and rapid-fire cadence"
    })
  })
});

/**
 * WHAT: Filters clashing acoustic tokens that may conflict with a specific accent in neural TTS models.
 * WHY: Certain phrases (e.g., "royal cadence" or "BBC enunciation") possess immense associative
 *      pull in English TTS training sets towards British RP, which overrides and neutralizes accents like French or Spanish.
 * 
 * @param {string} profile_text - Original voice profile description string.
 * @param {string} accent_key - Identifier of the active accent.
 * @returns {string} Sanitized voice profile string free of conflicting tokens.
 */
function filter_conflicting_acoustic_tokens(profile_text, accent_key) {
  if (!profile_text || typeof profile_text !== "string") {
    return "";
  }

  const normalized_accent_key = (accent_key || "").toLowerCase().trim();
  const preset_definition = ACCENT_PRESET_DEFINITIONS[normalized_accent_key];
  if (!preset_definition || !preset_definition.conflict_replacements) {
    return profile_text;
  }

  let sanitized_profile_accumulator = profile_text;
  for (const [conflicting_term, replacement_term] of Object.entries(preset_definition.conflict_replacements)) {
    const regular_expression = new RegExp(`\\b${conflicting_term}\\b`, "gi");
    sanitized_profile_accumulator = sanitized_profile_accumulator.replace(regular_expression, replacement_term);
  }

  return sanitized_profile_accumulator;
}

/**
 * WHAT: Auto-detects if an existing profile text contains accent keywords.
 * WHY: Allows legacy or imported character cards to automatically configure the UI dropdowns.
 * 
 * @param {string} profile_text - Free-form voice description text.
 * @returns {Readonly<{ accent_key: string, accent_strength: string }>} Detected accent configuration.
 */
function detect_accent_from_text(profile_text) {
  if (!profile_text || typeof profile_text !== "string") {
    return { accent_key: "none", accent_strength: "moderate" };
  }

  const lowercase_text = profile_text.toLowerCase();

  // WHAT: Detect strength qualifiers from prose.
  let detected_strength = "pronounced";
  if (lowercase_text.includes("subtle") || lowercase_text.includes("slight") || lowercase_text.includes("hint of")) {
    detected_strength = "subtle";
  } else if (lowercase_text.includes("heavy") || lowercase_text.includes("thick") || lowercase_text.includes("native")) {
    detected_strength = "heavy";
  } else if (lowercase_text.includes("moderate") || lowercase_text.includes("light")) {
    detected_strength = "moderate";
  }

  // WHAT: Search text for recognizable accent keywords.
  if (lowercase_text.includes("french")) return { accent_key: "french", accent_strength: detected_strength };
  if (lowercase_text.includes("scottish") || lowercase_text.includes("scots")) return { accent_key: "scottish", accent_strength: detected_strength };
  if (lowercase_text.includes("welsh")) return { accent_key: "welsh", accent_strength: detected_strength };
  if (lowercase_text.includes("irish")) return { accent_key: "irish", accent_strength: detected_strength };
  if (lowercase_text.includes("german")) return { accent_key: "german", accent_strength: detected_strength };
  if (lowercase_text.includes("australian") || lowercase_text.includes("aussie")) return { accent_key: "australian", accent_strength: detected_strength };
  if (lowercase_text.includes("new zealand") || lowercase_text.includes("kiwi")) return { accent_key: "new_zealand", accent_strength: detected_strength };
  if (lowercase_text.includes("spanish") || lowercase_text.includes("hispanic") || lowercase_text.includes("latin")) return { accent_key: "spanish", accent_strength: detected_strength };
  if (lowercase_text.includes("italian")) return { accent_key: "italian", accent_strength: detected_strength };
  if (lowercase_text.includes("russian") || lowercase_text.includes("slavic")) return { accent_key: "russian", accent_strength: detected_strength };
  if (lowercase_text.includes("japanese")) return { accent_key: "japanese", accent_strength: detected_strength };
  if (lowercase_text.includes("southern drawl") || lowercase_text.includes("southern american") || lowercase_text.includes("deep south")) return { accent_key: "american_southern", accent_strength: detected_strength };
  if (lowercase_text.includes("new york") || lowercase_text.includes("brooklyn")) return { accent_key: "american_ny", accent_strength: detected_strength };
  if (lowercase_text.includes("british") || lowercase_text.includes("received pronunciation") || lowercase_text.includes(" rp ")) return { accent_key: "british_rp", accent_strength: detected_strength };

  return { accent_key: "none", accent_strength: "moderate" };
}

/**
 * WHAT: Synthesizes a high-priority acoustic lead clause for the target accent.
 * WHY: Neural speech synthesis models (like Qwen3-TTS) place highest attention on the
 *      first 20 tokens of the instruction prompt. Placing the demographic + accent lead
 *      at index 0 guarantees the model activates the target accent embedding.
 * 
 * @param {Readonly<{
 *   accent_key: string,
 *   accent_strength?: string,
 *   gender?: string,
 *   age?: string
 * }>} options - Configuration options.
 * @returns {string} Calibrated acoustic lead phrase.
 */
function build_accent_prompt_lead({ accent_key, accent_strength = "pronounced", gender = "neutral", age = "adult" }) {
  const normalized_accent_key = (accent_key || "none").toLowerCase().trim();
  const normalized_strength = (accent_strength || "pronounced").toLowerCase().trim();
  const preset_definition = ACCENT_PRESET_DEFINITIONS[normalized_accent_key] || ACCENT_PRESET_DEFINITIONS.none;

  if (normalized_accent_key === "none") {
    return "";
  }

  const prompt_lead_template = preset_definition.prompt_leads[normalized_strength] || preset_definition.prompt_leads.pronounced;

  const clean_gender = (gender && gender.toLowerCase() !== "unknown" && gender.toLowerCase() !== "neutral")
    ? gender.toLowerCase()
    : "";
  const clean_age = (age && age.toLowerCase() !== "adult")
    ? age.toLowerCase()
    : "";

  let demographic_prefix = "";
  if (clean_age && clean_gender) {
    demographic_prefix = `A ${clean_age} ${clean_gender}`;
  } else if (clean_gender) {
    demographic_prefix = `A ${clean_gender} speaker`;
  } else if (clean_age) {
    demographic_prefix = `An ${clean_age} speaker`;
  } else {
    demographic_prefix = "A speaker";
  }

  // WHAT: Assemble natural flow depending on whether prompt_lead_template starts with a noun or participle.
  if (prompt_lead_template.startsWith("a ") || prompt_lead_template.startsWith("an ") || prompt_lead_template.startsWith("speaking")) {
    if (prompt_lead_template.startsWith("speaking")) {
      return `${demographic_prefix} ${prompt_lead_template}`;
    }
    return prompt_lead_template;
  }

  return `${demographic_prefix} speaking with ${prompt_lead_template}`;
}

/**
 * WHAT: Strips existing accent acoustic leads, phonetic traits, demographic speaker prefixes,
 *       and manual dialect declarations from a voice profile string.
 * WHY: When switching accents or re-running Auto-Tune, previous accent markers must be cleanly
 *      purged instead of stacking or appending cumulatively on top of one another.
 *      Guarantees pure idempotence and keeps the underlying vocal timbre pristine.
 * 
 * @param {string} profile_text - Input profile description text possibly containing accent markers.
 * @returns {string} Sanitized core voice profile free of accent markers.
 */
function strip_accent_leads_and_characteristics(profile_text) {
  if (!profile_text || typeof profile_text !== "string") {
    return "";
  }

  let sanitized_profile = profile_text.trim();

  // WHAT: Strip any design prompt wrapper prefix like 'Voice Profile:'
  sanitized_profile = sanitized_profile.replace(/^Voice Profile:\s*/i, "");

  // WHAT: Strip demographic prefixes joined with accent leads (e.g., 'A male speaker speaking English with...')
  sanitized_profile = sanitized_profile.replace(/(?:(?:A|An)\s+)?(?:young|adult|middle-aged|elderly|old|asexual|neutral|\d+[-\s]year[-\s]old)?\s*(?:[A-Za-z\s-]+)?speaker\s+(?:speaking\s+(?:with|English\s+with)|with)\s+[^.;\n]+[.;]?/gi, "");
  sanitized_profile = sanitized_profile.replace(/(?:A|An)\s+(?:young|adult|middle-aged|elderly|old|asexual|neutral|\d+[-\s]year[-\s]old)\s+(?:male|female|neutral)\s+(?:speaking\s+(?:with|English\s+with)|with)\s+[^.;\n]+[.;]?/gi, "");
  sanitized_profile = sanitized_profile.replace(/\bA\s+speaker\s+(?:speaking\s+(?:with|English\s+with)|with)\s+[^.;\n]+[.;]?/gi, "");

  // WHAT: Strip all registered preset prompt leads and articulatory phonetic traits across all accents.
  for (const preset_entry of Object.values(ACCENT_PRESET_DEFINITIONS)) {
    if (preset_entry.prompt_leads) {
      for (const lead_string of Object.values(preset_entry.prompt_leads)) {
        if (!lead_string) continue;
        const escaped_lead = lead_string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        sanitized_profile = sanitized_profile.replace(
          new RegExp("(?:(?:A|An)\\s+(?:male|female|adult|young|elderly|old|middle-aged|asexual|neutral)\\s+speaker\\s+)?(?:speaking\\s+(?:with|English\\s+with)\\s+)?" + escaped_lead + "[.;]?", "gi"),
          ""
        );
        sanitized_profile = sanitized_profile.replace(new RegExp(escaped_lead + "[.;]?", "gi"), "");
      }
    }
    if (preset_entry.phonetic_traits) {
      const escaped_traits = preset_entry.phonetic_traits.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      sanitized_profile = sanitized_profile.replace(new RegExp(escaped_traits + "[.;]?", "gi"), "");
    }
  }

  // WHAT: Strip native / authentic speaker leads
  sanitized_profile = sanitized_profile.replace(/(?:A|An)?\s*(?:native|authentic)\s+[a-z\s-]+\s+speaker\s+(?:speaking\s+(?:with|English\s+with)|with)\s+[^.;\n]+[.;]?/gi, "");

  // WHAT: Strip standalone 'speaking with [accent]' phrases
  sanitized_profile = sanitized_profile.replace(/\bspeaking\s+(?:with|English\s+with)\s+(?:an?\s+)?(?:[a-z\s-]+)?(?:accent|brogue|lilt|cadence|drawl|inflection|phonetics|vowels)[^.;\n]*[.;]?/gi, "");

  // WHAT: Strip 'has a ... phonetic cadence and pronunciation'
  sanitized_profile = sanitized_profile.replace(/\bhas\s+a\s+[a-z\s-]+\s+(?:phonetic\s+cadence|accent|pronunciation|brogue|lilt)[^.;\n]*[.;]?/gi, "");

  // WHAT: Strip standalone '[Accent] Accent.' or 'Accent: ...'
  sanitized_profile = sanitized_profile.replace(/^[ \t]*[A-Za-z\s-]+Accent[.:;]?\s*/gim, "");
  sanitized_profile = sanitized_profile.replace(/\b(?:speaks?\s+english\s+with\s+(?:an?\s+)?(?:[a-z\s]+)?accent\.?|accent:\s*[a-z\s]+[;,.]?|native\s+[a-z]+\s+speaker[;,.]?)/gi, "");

  // WHAT: Clean any orphaned demographic prefix at start of text
  sanitized_profile = sanitized_profile.replace(/^(?:(?:A|An)\s+)?(?:young|adult|middle-aged|elderly|old|asexual|neutral|\d+[-\s]year[-\s]old)?\s*(?:male|female|neutral)?\s*speaker\s*[.,;:]?\s*/gi, "");

  // WHAT: Cleanup leftover punctuation and whitespace while preserving intentional terminal periods
  sanitized_profile = sanitized_profile
    .replace(/^[\s;,.\-:]+/, "")
    .replace(/[\s;,:\-]+$/, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  if (sanitized_profile.length > 0) {
    sanitized_profile = sanitized_profile.charAt(0).toUpperCase() + sanitized_profile.slice(1);
  }

  return sanitized_profile;
}

/**
 * WHAT: Assembles a fully fine-tuned character voice profile by weaving the calibrated
 *       accent acoustic lead, conflict-filtered traits, and phonetic inflections together.
 * WHY: Empowers creators to build character-specific voices that faithfully express
 *      regional dialects without having to hand-craft phonetics for every character.
 * 
 * @param {Readonly<{
 *   base_voice_profile: string,
 *   accent_key: string,
 *   accent_strength?: string,
 *   gender?: string,
 *   age?: string
 * }>} parameters - Fine-tuning inputs.
 * @returns {string} Enriched acoustic voice profile string.
 */
function build_accent_tuned_voice_profile({
  base_voice_profile,
  accent_key,
  accent_strength = "pronounced",
  gender = "neutral",
  age = "adult"
}) {
  const raw_profile_string = (base_voice_profile || "").trim();
  const normalized_accent_key = (accent_key || "none").toLowerCase().trim();

  // WHAT: Always strip pre-existing accent leads, dialect characteristics, and demographic prefixes first.
  // WHY: Guarantees idempotence: repeatedly calling auto-tune or switching accents will never
  //      accumulate stacked/appended leads.
  const clean_core_profile = strip_accent_leads_and_characteristics(raw_profile_string);

  // WHAT: If no accent is configured or accent is "none", return the clean unaccented profile.
  if (!normalized_accent_key || normalized_accent_key === "none") {
    return clean_core_profile;
  }

  // WHAT: Filter out tokens that actively sabotage this specific accent in TTS priors.
  const conflict_filtered_profile = filter_conflicting_acoustic_tokens(clean_core_profile, normalized_accent_key);

  // WHAT: Generate the calibrated acoustic lead.
  const acoustic_lead_phrase = build_accent_prompt_lead({
    accent_key: normalized_accent_key,
    accent_strength,
    gender,
    age
  });

  if (!conflict_filtered_profile) {
    return acoustic_lead_phrase;
  }

  // WHAT: Ensure proper grammatical punctuation between acoustic lead and personality/texture body.
  const finalized_lead = acoustic_lead_phrase.endsWith(".")
    ? acoustic_lead_phrase
    : `${acoustic_lead_phrase}.`;

  // WHAT: Capitalize first letter of remaining profile.
  const formatted_core_profile = conflict_filtered_profile.charAt(0).toUpperCase() + conflict_filtered_profile.slice(1);

  return `${finalized_lead} ${formatted_core_profile}`.trim();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ACCENT_PRESET_DEFINITIONS,
    filter_conflicting_acoustic_tokens,
    detect_accent_from_text,
    build_accent_prompt_lead,
    build_accent_tuned_voice_profile,
    strip_accent_leads_and_characteristics
  };
}

if (typeof window !== "undefined") {
  window.ACCENT_PRESET_DEFINITIONS = ACCENT_PRESET_DEFINITIONS;
  window.filter_conflicting_acoustic_tokens = filter_conflicting_acoustic_tokens;
  window.detect_accent_from_text = detect_accent_from_text;
  window.build_accent_prompt_lead = build_accent_prompt_lead;
  window.build_accent_tuned_voice_profile = build_accent_tuned_voice_profile;
  window.strip_accent_leads_and_characteristics = strip_accent_leads_and_characteristics;
}
