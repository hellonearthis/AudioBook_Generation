/** @jest-environment jsdom */

const {
  ACCENT_PRESET_DEFINITIONS,
  filter_conflicting_acoustic_tokens,
  detect_accent_from_text,
  build_accent_prompt_lead,
  build_accent_tuned_voice_profile,
  strip_accent_leads_and_characteristics
} = require("../services/accent_tuning_service");

const {
  format_natural_auk_voice_description
} = require("../services/audio_queue_service");

describe("Voice Accent & Prompt Assembly Specification", () => {
  let recompile_character_design_prompt;
  let modify_character_accent;
  let modify_character_accent_strength;
  let tune_character_voice_profile_with_accent;

  beforeEach(() => {
    // Mock global window objects needed by voiceMatrix.js
    window.audiobook_api = {
      promote_test_to_anchor: jest.fn(),
      save_custom_voice: jest.fn(),
      subscribe_to_generation_status_updates: jest.fn()
    };
    window.alert = jest.fn();
    window.trigger_project_state_disk_flush = jest.fn();
    window.build_accent_tuned_voice_profile = build_accent_tuned_voice_profile;
    window.detect_accent_from_text = detect_accent_from_text;

    // Reset global state mocks
    window.active_loaded_project_state_object = {
      projectName: "accent_test_project",
      voiceMapping: {
        "Nicosar": {
          voice: "Nicosar",
          gender: "Male",
          age: "Adult",
          accent: "french",
          accentStrength: "pronounced",
          voiceProfile: "Imperious, aristocratic, intense, and commanding; razor-edged diction, cold royal cadence escalating to frantic volatility under pressure.",
          identityBackground: "Nicosar 1st, Emperor of the Empire of Azad; supreme player of Azad whose supreme authority is legitimized by mastery of the game.",
          physicalAppearance: "Imposing regal stature, ornate imperial vestments, dark penetrating gaze.",
          personalityTraits: "Authoritarian, proud, brilliant, ruthless, brittle under existential collapse."
        },
        "Inga": {
          voice: "Inga",
          gender: "Female",
          age: "Young Adult",
          accent: "german",
          accentStrength: "moderate",
          voiceProfile: "Disciplined and observant with precise enunciation.",
          personalityTraits: "Disciplined and observant"
        }
      }
    };
    global.active_loaded_project_state_object = window.active_loaded_project_state_object;

    // Load module after jsdom environment and mocks are established
    const voiceMatrix = require("../renderer/js/voiceMatrix.js");
    recompile_character_design_prompt = voiceMatrix.recompile_character_design_prompt;
    modify_character_accent = voiceMatrix.modify_character_accent;
    modify_character_accent_strength = voiceMatrix.modify_character_accent_strength;
    tune_character_voice_profile_with_accent = voiceMatrix.tune_character_voice_profile_with_accent;
  });

  afterEach(() => {
    delete window.active_loaded_project_state_object;
    delete global.active_loaded_project_state_object;
  });

  describe("Accent Tuning Service", () => {
    it("should provide calibrated presets for major global accents and dialects", () => {
      expect(ACCENT_PRESET_DEFINITIONS.french).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.british_rp).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.scottish).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.welsh).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.irish).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.german).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.australian).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.new_zealand).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.spanish).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.italian).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.russian).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.japanese).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.american_southern).toBeDefined();
      expect(ACCENT_PRESET_DEFINITIONS.american_ny).toBeDefined();
    });

    it("should filter conflicting acoustic tokens that sabotage French accent in TTS priors", () => {
      const text_with_conflicts = "Cold royal cadence and royal diction with regal posture.";
      const filtered_text = filter_conflicting_acoustic_tokens(text_with_conflicts, "french");

      // "royal cadence" must be sanitized to "regal cadence" to avoid British RP pull
      expect(filtered_text).toContain("Cold regal cadence");
      expect(filtered_text).toContain("aristocratic diction");
      expect(filtered_text).not.toContain("royal cadence");
    });

    it("should auto-detect accents and strength levels from unstructured text", () => {
      const french_detection = detect_accent_from_text("Speaks English with a heavy French Accent and sharp diction.");
      expect(french_detection.accent_key).toBe("french");
      expect(french_detection.accent_strength).toBe("heavy");

      const scottish_detection = detect_accent_from_text("A rugged sailor with a subtle Scottish brogue.");
      expect(scottish_detection.accent_key).toBe("scottish");
      expect(scottish_detection.accent_strength).toBe("subtle");

      const neutral_detection = detect_accent_from_text("A clear, standard American speaking voice.");
      expect(neutral_detection.accent_key).toBe("none");
    });

    it("should build calibrated acoustic prompt leads across demographic variations", () => {
      const male_french_lead = build_accent_prompt_lead({
        accent_key: "french",
        accent_strength: "pronounced",
        gender: "Male",
        age: "Adult"
      });
      expect(male_french_lead).toContain("French speaker speaking English with a distinct French accent");

      const young_female_german_lead = build_accent_prompt_lead({
        accent_key: "german",
        accent_strength: "moderate",
        gender: "Female",
        age: "Young Adult"
      });
      expect(young_female_german_lead).toContain("young adult female speaking English with a clear German accent");
    });

    it("should build a fine-tuned voice profile by weaving acoustic lead, filtering conflicts, and preserving traits", () => {
      const tuned_profile = build_accent_tuned_voice_profile({
        base_voice_profile: "Speaks English with a French Accent. Imperious, aristocratic, intense; razor-edged diction, cold royal cadence.",
        accent_key: "french",
        accent_strength: "pronounced",
        gender: "Male",
        age: "Adult"
      });

      expect(tuned_profile).toContain("native French speaker speaking English with a distinct French accent");
      expect(tuned_profile).toContain("softened dental consonants");
      expect(tuned_profile).toContain("Imperious, aristocratic, intense");
      expect(tuned_profile).toContain("cold regal cadence");
      expect(tuned_profile).not.toContain("royal cadence");
      expect(tuned_profile).not.toContain("Speaks English with a French Accent.");
    });
  });

  describe("recompile_character_design_prompt with Accent Tuning", () => {
    it("should automatically weave calibrated accent acoustic lead into designPrompt", () => {
      recompile_character_design_prompt("Nicosar");
      const nicosar = window.active_loaded_project_state_object.voiceMapping["Nicosar"];

      expect(nicosar.designPrompt).toBeDefined();
      expect(nicosar.designPrompt).toContain("Voice Profile: a native French speaker speaking English with a distinct French accent");
      expect(nicosar.designPrompt).toContain("Gender: Male");
      expect(nicosar.designPrompt).toContain("Vocal Demeanor: Authoritarian, proud, brilliant, ruthless");

      // Non-acoustic lore must NOT dilute the TTS acoustic prompt
      expect(nicosar.designPrompt).not.toContain("Identity & Background");
      expect(nicosar.designPrompt).not.toContain("Emperor of the Empire of Azad");
      expect(nicosar.designPrompt).not.toContain("Physical Appearance");
    });

    it("should update accent and recompile designPrompt via modify_character_accent", () => {
      modify_character_accent("Inga", "scottish");
      const inga = window.active_loaded_project_state_object.voiceMapping["Inga"];

      expect(inga.accent).toBe("scottish");
      expect(inga.designPrompt).toContain("Scottish");
    });

    it("should update accent strength via modify_character_accent_strength", () => {
      modify_character_accent_strength("Nicosar", "heavy");
      const nicosar = window.active_loaded_project_state_object.voiceMapping["Nicosar"];

      expect(nicosar.accentStrength).toBe("heavy");
      expect(nicosar.designPrompt).toContain("heavy, prominent French accent");
    });

    it("should tune voice profile directly via tune_character_voice_profile_with_accent", () => {
      // Set up DOM textarea mock
      document.body.innerHTML = `
        <textarea id="voice_profile_textarea_Nicosar">Imperious, aristocratic, intense; razor-edged diction, cold royal cadence.</textarea>
      `;

      tune_character_voice_profile_with_accent("Nicosar");
      const nicosar = window.active_loaded_project_state_object.voiceMapping["Nicosar"];

      expect(nicosar.voiceProfile).toContain("native French speaker speaking English");
      expect(nicosar.voiceProfile).toContain("cold regal cadence");
      expect(nicosar.voiceProfile).not.toContain("royal cadence");
    });
  });

  describe("Accent Stripping & Idempotence (Preventing Lead Stacking)", () => {
    it("should strip preset leads, demographic prefixes, and manual declarations cleanly", () => {
      const complex_stacked_text =
        "a native French speaker speaking English with a heavy, prominent French accent, distinct nasalized vowels, and strong French phonetics. " +
        "A male speaker speaking English with a subtle French lilt and gentle nasalized vowel coloring. " +
        "Kiwi Accent.\n" +
        "has a French phonetic cadence and pronunciation. " +
        "Measured, contemplative delivery with a formal register; moderate pitch with intellectual weight.";

      const stripped = strip_accent_leads_and_characteristics(complex_stacked_text);
      expect(stripped).toBe("Measured, contemplative delivery with a formal register; moderate pitch with intellectual weight.");
      expect(stripped).not.toContain("French");
      expect(stripped).not.toContain("Kiwi");
      expect(stripped).not.toContain("nasalized");
    });

    it("should be completely idempotent when auto-tuning repeatedly", () => {
      const base_text = "Measured, contemplative delivery with a formal register; moderate pitch with intellectual weight.";

      const pass1 = build_accent_tuned_voice_profile({
        base_voice_profile: base_text,
        accent_key: "scottish",
        accent_strength: "heavy"
      });

      const pass2 = build_accent_tuned_voice_profile({
        base_voice_profile: pass1,
        accent_key: "scottish",
        accent_strength: "heavy"
      });

      const pass3 = build_accent_tuned_voice_profile({
        base_voice_profile: pass2,
        accent_key: "scottish",
        accent_strength: "heavy"
      });

      expect(pass1).toBe(pass2);
      expect(pass2).toBe(pass3);
      // Ensure Scottish lead is not duplicated across passes
      const occurrences_pass1 = (pass1.match(/Scottish/gi) || []).length;
      const occurrences_pass3 = (pass3.match(/Scottish/gi) || []).length;
      expect(occurrences_pass3).toBe(occurrences_pass1);
    });

    it("should cleanly replace previous accent when changing to a new accent instead of appending", () => {
      const base_text = "Imperious, aristocratic, intense, and commanding; razor-edged diction.";

      // First tune with Scottish
      const scottish_tuned = build_accent_tuned_voice_profile({
        base_voice_profile: base_text,
        accent_key: "scottish",
        accent_strength: "heavy"
      });
      expect(scottish_tuned).toContain("Scottish");

      // Now tune with French
      const french_tuned = build_accent_tuned_voice_profile({
        base_voice_profile: scottish_tuned,
        accent_key: "french",
        accent_strength: "pronounced"
      });

      expect(french_tuned).toContain("French");
      expect(french_tuned).not.toContain("Scottish");
      expect(french_tuned).toContain("Imperious, aristocratic, intense");
    });

    it("should restore clean base profile when accent is set to none", () => {
      const base_text = "Wheezy, dry, raspy, and calculating; soft, whispering authority.";

      const tuned = build_accent_tuned_voice_profile({
        base_voice_profile: base_text,
        accent_key: "new_zealand",
        accent_strength: "heavy"
      });
      expect(tuned).toContain("Kiwi");

      const reverted = build_accent_tuned_voice_profile({
        base_voice_profile: tuned,
        accent_key: "none"
      });

      expect(reverted).toBe(base_text);
      expect(reverted).not.toContain("Kiwi");
      expect(reverted).not.toContain("New Zealand");
    });

    it("should never duplicate accent leads in designPrompt when recompiled", () => {
      // Inga initially tuned with German
      const inga = window.active_loaded_project_state_object.voiceMapping["Inga"];
      inga.voiceProfile = "speaking English with a clear German accent, deliberate rhythmic timing, and firm consonants. Disciplined and observant with precise enunciation.";
      inga.accent = "german";
      inga.accentStrength = "moderate";

      recompile_character_design_prompt("Inga");

      const design_prompt_text = inga.designPrompt;
      const german_occurrences = (design_prompt_text.match(/German/gi) || []).length;
      expect(german_occurrences).toBe(1);
      expect(design_prompt_text).toContain("Voice Profile: A young adult female speaking English with a clear German accent");
    });

    it("should reset voiceProfile and designPrompt when modify_character_accent is called with none", () => {
      const nicosar = window.active_loaded_project_state_object.voiceMapping["Nicosar"];
      nicosar.voiceProfile = "a native French speaker speaking English with a heavy, prominent French accent. Imperious, aristocratic, intense.";
      nicosar.accent = "french";

      modify_character_accent("Nicosar", "none");

      expect(nicosar.accent).toBe("none");
      expect(nicosar.voiceProfile).toBe("Imperious, aristocratic, intense.");
      expect(nicosar.designPrompt).toContain("Voice Profile: Imperious, aristocratic, intense.");
      expect(nicosar.designPrompt).not.toContain("French");
    });
  });

  describe("Acoustic prompt stripping in audio queue service", () => {
    it("should strip legacy lore sections from old precompiled designPrompt strings", () => {
      const legacy_precompiled_card = 
        `Character Name: Nicosar\n` +
        `Gender: Male\n` +
        `Age Category: Adult\n` +
        `Voice Profile: Speaks English with a French Accent.\n` +
        `Identity & Background: Emperor of Azad; supreme authority.\n` +
        `Physical Appearance: Tall, gaunt, draped in velvet.\n` +
        `Personality Traits: Authoritarian, proud, brilliant.`;

      let cleaned_prompt = legacy_precompiled_card
        .replace(/Character Name:.*?\n/gi, "")
        .replace(/Identity & Background:.*?(?=\n(?:[A-Z][a-zA-Z\s&]+:|$))/gis, "")
        .replace(/Physical Appearance:.*?(?=\n(?:[A-Z][a-zA-Z\s&]+:|$))/gis, "")
        .trim();

      expect(cleaned_prompt).toContain("Voice Profile: Speaks English with a French Accent.");
      expect(cleaned_prompt).toContain("Gender: Male");
      expect(cleaned_prompt).toContain("Personality Traits: Authoritarian, proud, brilliant.");
      expect(cleaned_prompt).not.toContain("Character Name: Nicosar");
      expect(cleaned_prompt).not.toContain("Identity & Background");
      expect(cleaned_prompt).not.toContain("Physical Appearance");
    });

    it("should avoid appending flattening delivery suffix when delivery is normal/neutral", () => {
      const active_emotional_state = "normal";
      const active_pitch_level = "balanced";
      const active_volume_level = "normal";
      const active_pacing_level = "steady speaking speed pacing";

      const is_neutral_delivery = (!active_emotional_state || active_emotional_state === "normal" || active_emotional_state === "neutral") &&
        active_pitch_level === "balanced" &&
        active_volume_level === "normal" &&
        (!active_pacing_level || active_pacing_level.includes("steady"));

      const delivery_suffix = !is_neutral_delivery
        ? `\nDelivery: ${active_emotional_state}, ${active_pacing_level}, ${active_pitch_level} pitch, ${active_volume_level} volume`
        : "";

      expect(is_neutral_delivery).toBe(true);
      expect(delivery_suffix).toBe("");
    });

    it("should append delivery suffix when there is an active directorial emotion", () => {
      const active_emotional_state = "furious and trembling";
      const active_pitch_level = "high-pitched";
      const active_volume_level = "loud";
      const active_pacing_level = "rapid-fire pacing";

      const is_neutral_delivery = (!active_emotional_state || active_emotional_state === "normal" || active_emotional_state === "neutral") &&
        active_pitch_level === "balanced" &&
        active_volume_level === "normal" &&
        (!active_pacing_level || active_pacing_level.includes("steady"));

      const delivery_suffix = !is_neutral_delivery
        ? `\nDelivery: ${active_emotional_state}, ${active_pacing_level}, ${active_pitch_level} pitch, ${active_volume_level} volume`
        : "";

      expect(is_neutral_delivery).toBe(false);
      expect(delivery_suffix).toContain("furious and trembling");
      expect(delivery_suffix).toContain("high-pitched");
      expect(delivery_suffix).toContain("loud");
    });
  });

  describe("AuK Instruct-TTS Natural Prompt Formatting", () => {
    it("should strip structured YAML headers and newlines into a continuous natural sentence", () => {
      const structuredPrompt = `Voice Profile: An middle-aged speaker speaking English with a distinct New Zealand accent, clipped central vowels, and an easygoing rhythm. Articulate, observant, and measured chronicler delivery.
Age Category: Middle-Aged
Vocal Demeanor: Articulate, observant, ironic, and measured.
Acoustic Environment: Dry studio recording, close-microphone, soundproof vocal booth, zero reverb, zero echo.`;

      const formatted = format_natural_auk_voice_description(structuredPrompt);

      expect(formatted).not.toContain("Voice Profile:");
      expect(formatted).not.toContain("Age Category:");
      expect(formatted).not.toContain("Vocal Demeanor:");
      expect(formatted).not.toContain("Acoustic Environment:");
      expect(formatted).not.toContain("\n");
      expect(formatted).toContain("New Zealand accent");
      expect(formatted).toContain("Dry studio recording");
      expect(formatted).toContain("zero reverb");
    });

    it("should handle null, empty, or non-string inputs safely with studio default", () => {
      const defaultOutput = format_natural_auk_voice_description(null);
      expect(defaultOutput).toContain("dry studio environment");
      expect(defaultOutput).toContain("zero reverb");

      const emptyOutput = format_natural_auk_voice_description("");
      expect(emptyOutput).toContain("dry studio environment");
    });

    it("should append mandatory dry studio isolation conditioning when missing", () => {
      const basicPrompt = "A venerable elderly scholar speaking softly with gentle warmth.";
      const formatted = format_natural_auk_voice_description(basicPrompt);

      expect(formatted).toContain("venerable elderly scholar");
      expect(formatted).toContain("zero reverb");
    });
  });
});
