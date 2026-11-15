// =========================================================================
// UNIT TESTS: EMOTIONAL ARC & INTENSITY MODELING
// =========================================================================
// WHAT: Tests dynamic emotional intensity progression, exponential decay,
//       expression axis (suppressed vs released), relationship baseline floors,
//       and band-calibrated speaker drift thresholds.
// WHY: Proves that vocal intensity builds, decays, and maps to speech models smoothly.

const {
  map_intensity_value_to_band_number,
  resolve_emotional_intensity_band,
  update_character_emotional_intensity,
  resolve_relationship_emotional_baseline,
  compile_auk_emotional_instruction,
  build_auk_clone_instruction,
  get_calibrated_drift_threshold
} = require("../services/emotional_arc_service");

const {
  evaluate_speaker_timbre_drift
} = require("../services/voice_drift_qc_service");

describe("Emotional Arc 1: Discrete Intensity Bands", () => {
  test("maps continuous 0..1 intensity values into 1..5 integer bands", () => {
    expect(map_intensity_value_to_band_number(0.05)).toBe(1);
    expect(map_intensity_value_to_band_number(0.30)).toBe(2);
    expect(map_intensity_value_to_band_number(0.55)).toBe(3);
    expect(map_intensity_value_to_band_number(0.75)).toBe(4);
    expect(map_intensity_value_to_band_number(0.95)).toBe(5);
  });

  test("resolves calibrated vocal adjectives for canonical emotions across bands", () => {
    const mild_anger = resolve_emotional_intensity_band("angry", 0.15);
    expect(mild_anger.band).toBe(1);
    expect(mild_anger.label).toBe("irritated");

    const intense_anger = resolve_emotional_intensity_band("angry", 0.80);
    expect(intense_anger.band).toBe(4);
    expect(intense_anger.label).toBe("furious");

    const high_fear = resolve_emotional_intensity_band("fearful", 0.80);
    expect(high_fear.band).toBe(4);
    expect(high_fear.label).toBe("terrified");

    const extreme_sadness = resolve_emotional_intensity_band("sad", 0.95);
    expect(extreme_sadness.band).toBe(5);
    expect(extreme_sadness.label).toBe("despairing");
  });
});

describe("Emotional Arc 2: Dynamic State Progression & Exponential Decay", () => {
  test("gradually decays elevated emotional intensity toward baseline over lines", () => {
    const elevated_anger = 0.85;
    const neutral_baseline = 0.20;

    // After 1 line without trigger
    const after_line_one = update_character_emotional_intensity({
      previous_intensity: elevated_anger,
      baseline_intensity: neutral_baseline,
      trigger_strength: 0.0,
      lines_since_last_trigger: 1,
      decay_rate_per_line: 0.15
    });
    expect(after_line_one).toBeLessThan(elevated_anger);
    expect(after_line_one).toBeGreaterThan(neutral_baseline);

    // After 5 lines without trigger
    const after_line_five = update_character_emotional_intensity({
      previous_intensity: elevated_anger,
      baseline_intensity: neutral_baseline,
      trigger_strength: 0.0,
      lines_since_last_trigger: 5,
      decay_rate_per_line: 0.15
    });
    expect(after_line_five).toBeLessThan(after_line_one);
    expect(after_line_five).toBeCloseTo(0.488, 2);
  });

  test("escalates intensity when receiving line trigger", () => {
    const previous = 0.40;
    const updated = update_character_emotional_intensity({
      previous_intensity: previous,
      baseline_intensity: 0.20,
      trigger_strength: 0.25,
      lines_since_last_trigger: 1
    });

    expect(updated).toBeGreaterThan(previous);
    expect(updated).toBeLessThanOrEqual(1.0);
  });

  test("smooths sudden jumps between adjacent lines unless trigger is explosive", () => {
    // Normal moderate trigger (+0.30): jump is smoothed
    const smoothed = update_character_emotional_intensity({
      previous_intensity: 0.20,
      baseline_intensity: 0.20,
      trigger_strength: 0.35,
      max_adjacent_jump: 0.20
    });
    expect(smoothed).toBe(0.40); // Clamped to 0.20 + 0.20 max jump

    // Explosive trigger (+0.50 e.g. violent shout or betrayal): permitted to break jump clamp
    const explosive = update_character_emotional_intensity({
      previous_intensity: 0.20,
      baseline_intensity: 0.20,
      trigger_strength: 0.50,
      max_adjacent_jump: 0.20
    });
    expect(explosive).toBe(0.70); // Explosive jump honored
  });
});

describe("Emotional Arc 3: Relationship State Baselines", () => {
  test("establishes elevated baseline tension for hostile or tense relationships", () => {
    expect(resolve_relationship_emotional_baseline("hostile", "tense")).toBe(0.55);
    expect(resolve_relationship_emotional_baseline("tense", "guarded")).toBe(0.40);
    expect(resolve_relationship_emotional_baseline("estranged", "distant")).toBe(0.35);
    expect(resolve_relationship_emotional_baseline("warm", "affectionate")).toBe(0.15);
    expect(resolve_relationship_emotional_baseline("neutral", "formal")).toBe(0.20);
  });
});

describe("Emotional Arc 4: Dual-Axis Expression (Suppressed vs Released)", () => {
  test("synthesizes distinct prompt instructions for suppressed vs released delivery", () => {
    const dialogue = "I told you never to speak of that night again.";

    // Suppressed anger
    const suppressed_prompt = compile_auk_emotional_instruction({
      emotion: "angry",
      intensity_value: 0.80,
      expression: "suppressed",
      dialogue_text: dialogue
    });
    expect(suppressed_prompt).toContain("in a tight, suppressed, quiet, and controlled manner");
    expect(suppressed_prompt).toContain("furious delivery");
    expect(suppressed_prompt).toContain("intensity 4/5");

    // Released anger
    const released_prompt = compile_auk_emotional_instruction({
      emotion: "angry",
      intensity_value: 0.80,
      expression: "released",
      dialogue_text: dialogue
    });
    expect(released_prompt).toContain("in an open, dynamic, outward, and projecting manner");
    expect(released_prompt).toContain("furious delivery");
  });
});

describe("Emotional Arc 5: Intensity-Calibrated Speaker Drift Thresholds", () => {
  test("calibrates drift threshold by intensity band", () => {
    expect(get_calibrated_drift_threshold(1)).toBe(0.75); // Neutral requires high similarity
    expect(get_calibrated_drift_threshold(3)).toBe(0.70); // Pronounced
    expect(get_calibrated_drift_threshold(5)).toBe(0.60); // Screams/crying allow lower similarity
  });

  test("accepts dramatic high-intensity takes that would be falsely flagged under flat threshold", () => {
    const neutral_anchor = [0.8, 0.6, 0.1, 0.0];
    // High-intensity screaming take (vocal deformation results in similarity ~0.68)
    const screaming_take = [0.45, 0.35, 0.6, 0.4];

    // Under flat baseline threshold (0.75), this would be wrongly flagged as drift outlier
    const flat_check = evaluate_speaker_timbre_drift(screaming_take, neutral_anchor, 0.75);
    expect(flat_check.is_drift_outlier).toBe(true);
    expect(flat_check.similarity_score).toBe(0.6819);

    // Under intensity-calibrated threshold for Band 5 (0.60), this legitimate shout PASSES
    const calibrated_check = evaluate_speaker_timbre_drift(screaming_take, neutral_anchor, 0.75, 5);
    expect(calibrated_check.is_drift_outlier).toBe(false);
    expect(calibrated_check.effective_threshold).toBe(0.60);
  });
});

describe("Emotional Arc 6: AuK Zero-Shot Clone Delivery Instructions", () => {
  test("formats whisper, adverbial delivery tags, and subtext into exact AuK clone templates", () => {
    // 1. Whisper direction
    const whisper_instr = build_auk_clone_instruction({
      direction: "whispering",
      dialogue_text: "Be quiet, someone is coming."
    });
    expect(whisper_instr).toBe("Say the following in a whisper with the same voice: 'Be quiet, someone is coming.'");

    // 2. Adverbial direction (angrily)
    const angry_instr = build_auk_clone_instruction({
      direction: "angrily",
      dialogue_text: "How could you do this to me?!"
    });
    expect(angry_instr).toBe("Say the following angrily with the same voice: 'How could you do this to me?!'");

    // 3. Shouting direction
    const shout_instr = build_auk_clone_instruction({
      direction: "shouting",
      dialogue_text: "Get out of here!"
    });
    expect(shout_instr).toBe("Say the following shouting with the same voice: 'Get out of here!'");

    // 4. Tone direction with subtext and breath
    const tone_instr = build_auk_clone_instruction({
      direction: "cold, detached",
      intent: "hiding deep fear",
      inject_breath: true,
      dialogue_text: "I do not know what you mean."
    });
    expect(tone_instr).toBe(
      "Say the following with the same voice, in a cold, detached tone: 'I do not know what you mean.'. Subtext: hiding deep fear. Preceded by an audible, subtle intake of breath."
    );

    // 5. Default/empty direction falls back to calibrated emotional baseline
    const default_instr = build_auk_clone_instruction({
      direction: "default delivery",
      emotion: "calm",
      intensity_value: 0.3,
      dialogue_text: "The path is clear."
    });
    expect(default_instr).toContain("Say the following with the same voice, naturally, with collected delivery");

    // 6. Automatic translation of inline paralinguistic cues into natural language acting prompts
    const paralinguistic_instr = build_auk_clone_instruction({
      direction: "default delivery",
      emotion: "calm",
      intensity_value: 0.2,
      dialogue_text: "I cannot believe you did that! [laughs] Are you serious? [sighs]"
    });
    expect(paralinguistic_instr).toContain("laughing with an amused chuckle");
    expect(paralinguistic_instr).toContain("taking a heavy, audible sigh");
    expect(paralinguistic_instr).toContain("'I cannot believe you did that! Are you serious?'");
    expect(paralinguistic_instr).not.toContain("[laughs]");
    expect(paralinguistic_instr).not.toContain("[sighs]");

    // 7. Conversational delivery phrases like "spoken with amused banter"
    const banter_instr = build_auk_clone_instruction({
      direction: "spoken with amused banter",
      dialogue_text: "Well, look who finally decided to join us."
    });
    expect(banter_instr).toBe(
      "Say the following with the same voice, spoken with amused banter: 'Well, look who finally decided to join us.'"
    );

    // 8. Shouted directions like shouted "Get down!"
    const shouted_direction_instr = build_auk_clone_instruction({
      direction: "shouted",
      dialogue_text: "Get down!"
    });
    expect(shouted_direction_instr).toBe(
      "Say the following shouting with the same voice: 'Get down!'"
    );

    // 9. Inline paralinguistic tag for [shouted] in raw text
    const inline_shouted_instr = build_auk_clone_instruction({
      direction: "default delivery",
      emotion: "fearful",
      intensity_value: 0.8,
      dialogue_text: "[shouted] Get down!"
    });
    expect(inline_shouted_instr).toContain("shouting with forceful projection");
    expect(inline_shouted_instr).toContain("'Get down!'");
    expect(inline_shouted_instr).not.toContain("[shouted]");

    // 10. Dialogue text with various quote marks or lack of quote marks
    const single_quoted = build_auk_clone_instruction({
      direction: "in a questioning tone",
      dialogue_text: "'other round'"
    });
    expect(single_quoted).toBe(
      "Say the following with the same voice, in a questioning tone: 'other round'"
    );

    const curly_quoted = build_auk_clone_instruction({
      direction: "in a questioning tone",
      dialogue_text: "“other round”"
    });
    expect(curly_quoted).toBe(
      "Say the following with the same voice, in a questioning tone: 'other round'"
    );

    const unquoted = build_auk_clone_instruction({
      direction: "in a questioning tone",
      dialogue_text: "other round"
    });
    expect(unquoted).toBe(
      "Say the following with the same voice, in a questioning tone: 'other round'"
    );

    // 11. Director Note field usage (alone and combined with direction)
    const note_alone = build_auk_clone_instruction({
      director_note: "weary exhaustion, staring into the glass",
      dialogue_text: "'other round'"
    });
    expect(note_alone).toBe(
      "Say the following with the same voice, weary exhaustion, staring into the glass: 'other round'"
    );

    const note_with_direction = build_auk_clone_instruction({
      direction: "spoken with amused banter",
      director_note: "leaning over the mahogany counter",
      dialogue_text: "Well, look who finally decided to join us."
    });
    expect(note_with_direction).toBe(
      "Say the following with the same voice, spoken with amused banter [Director: leaning over the mahogany counter]: 'Well, look who finally decided to join us.'"
    );
  });
});
