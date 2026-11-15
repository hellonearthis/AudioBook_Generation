const {
  compute_speech_duration_seconds,
  compute_adaptive_poll_interval_ms
} = require('../services/audio_duration_estimator');

const {
  format_natural_auk_voice_description,
  transform_simple_emotion_label_into_rich_description_string,
  assemble_directorial_speech_prompt_blocks,
  extract_and_translate_paralinguistic_cues,
  clean_and_strip_dialogue_quotes
} = require('../services/audio_prompt_formatter');

const {
  get_workflow_family,
  DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD
} = require('../services/audio_queue_service');

const {
  create_initial_undo_history_state,
  transition_script_undo_history,
  MAXIMUM_UNDO_STACK_CAPACITY
} = require('../renderer/js/modules/editor_undo_history');

const {
  is_segment_doubtful,
  count_doubtful_segments,
  find_next_doubtful_segment_index,
  classify_segment_confidence_tier
} = require('../renderer/js/modules/editor_triage_pure');

const {
  normalize_typographic_quotes,
  split_segment_at_quote_boundaries
} = require('../renderer/js/modules/editor_cell_splitting');

const {
  hsl_to_hex_color,
  assign_unique_character_timeline_color,
  get_calibration_script_by_option_key,
  format_single_relationship_item,
  format_relationships_to_readable_string,
  format_general_metadata_field_to_string,
  format_character_timbre_card_inner_html
} = require('../renderer/js/modules/voice_matrix_pure_helpers');

const {
  build_turn_aware_laya_state_payload,
  apply_turn_history_and_domain_heuristics_to_laya_speaker,
  prune_speaker_criteria_for_npu
} = require('../services/laya_turn_heuristics');

const {
  escape_html_attribute_or_text,
  format_speaker_dropdown_options_html,
  format_take_select_pill_html,
  format_inline_qwen_style_input_html,
  format_screenplay_card_inner_html
} = require('../renderer/js/modules/editor_card_templates');

describe('Pure Functional Architecture Modules', () => {

  describe('services/audio_duration_estimator.js', () => {
    test('computes speech duration from word count and punctuation pauses', () => {
      const line = "The direct path through the valley was covered in thick, dark moss.";
      const duration = compute_speech_duration_seconds({ target_dialogue_text: line });
      expect(duration).toBeGreaterThan(3.0);
      expect(duration).toBeLessThan(10.0);
    });

    test('respects explicit generation seconds override and clamps within limits', () => {
      expect(compute_speech_duration_seconds({ target_dialogue_text: 'Hi', explicit_generation_seconds: 6.2 })).toBe(6.2);
      expect(compute_speech_duration_seconds({ target_dialogue_text: 'Hi', explicit_generation_seconds: 45.0 })).toBe(28.0);
      expect(compute_speech_duration_seconds({ target_dialogue_text: 'Hi', explicit_generation_seconds: 0.2 })).toBe(1.0);
    });

    test('computes progressive adaptive polling backoff intervals', () => {
      expect(compute_adaptive_poll_interval_ms(0)).toBe(200);
      expect(compute_adaptive_poll_interval_ms(4)).toBe(200);
      expect(compute_adaptive_poll_interval_ms(10)).toBe(400);
      expect(compute_adaptive_poll_interval_ms(25)).toBe(800);
    });
  });

  describe('services/audio_prompt_formatter.js', () => {
    test('formats structured voice profiles into single-line prose with dry studio tags', () => {
      const rawProfile = `
        Voice Profile: Articulate scholar with crisp diction.
        Age Category: Middle-aged.
        Vocal Demeanor: Measured and analytical.
      `;
      const cleanDescription = format_natural_auk_voice_description(rawProfile);
      expect(cleanDescription).not.toContain('\n');
      expect(cleanDescription).not.toContain('Voice Profile:');
      expect(cleanDescription.toLowerCase()).toContain('zero reverb');
      expect(cleanDescription.toLowerCase()).toContain('dry studio');
      expect(cleanDescription).not.toContain('..');
    });

    test('transforms simple emotion tags into rich paralinguistic descriptions', () => {
      expect(transform_simple_emotion_label_into_rich_description_string('happy')).toBe('bubbly, energetic, and optimistic');
      expect(transform_simple_emotion_label_into_rich_description_string('angry')).toBe('intense, aggressive, and booming');
      expect(transform_simple_emotion_label_into_rich_description_string('whispered')).toBe('intimate, quiet, and breathy');
      expect(transform_simple_emotion_label_into_rich_description_string('neutral tone')).toBe('neutral tone');
    });

    test('assemble_directorial_speech_prompt_blocks produces clean Qwen3 and AuK instruction blocks', () => {
      const promptResult = assemble_directorial_speech_prompt_blocks({
        speaker_gender_specification: 'Male',
        speaker_age_specification: 'Adult',
        speaker_personality_traits: 'measured and calm',
        speaker_voice_profile: 'warm baritone with gentle articulation',
        active_pitch_level: 'low',
        active_pacing_level: 'slow pacing',
        active_acting_style: 'deliberate scholar',
        active_emotional_state: 'thoughtful reflection',
        has_rich_qwen_style_metadata: true,
        rich_qwen_style_texture: 'resonant and warm',
        rich_qwen_style_persona: 'introspective philosopher',
        rich_qwen_style_technique: 'gentle pauses between clauses',
        rich_qwen_style_emotion: 'deep contemplation',
        raw_segment_intent: 'reveal hidden truth',
        inject_breath_flag: true,
        raw_segment_energy: 0.8
      });

      expect(promptResult.compiled_voice_quality_block).toContain('Voice Quality:');
      expect(promptResult.compiled_voice_quality_block).toContain('warm baritone');
      expect(promptResult.compiled_prosody_block).toContain('Prosody:');
      expect(promptResult.compiled_prosody_block).toContain('slow pacing');
      expect(promptResult.compiled_style_block).toContain('Style:');
      expect(promptResult.compiled_style_block).toContain('introspective philosopher');
      expect(promptResult.compiled_emotion_block).toContain('Emotion:');
      expect(promptResult.compiled_emotion_block).toContain('deep contemplation');
      expect(promptResult.generated_qwen3_style_prompt_string).toContain('Subtext and dramatic intent: reveal hidden truth');
    });

    test('extracts inline bracketed and asterisk paralinguistic cues and translates them into natural language instructions', () => {
      const rawText = "I knew you would come [laughs], but I honestly cannot believe it. [sighs]";
      const parsedResult = extract_and_translate_paralinguistic_cues(rawText);

      expect(parsedResult.has_paralinguistic_cues).toBe(true);
      expect(parsedResult.sanitized_dialogue_text).toBe("I knew you would come, but I honestly cannot believe it.");
      expect(parsedResult.extracted_cues).toEqual(["laughs", "sighs"]);
      expect(parsedResult.descriptive_performance_cues).toEqual([
        "laughing with an amused chuckle",
        "taking a heavy, audible sigh"
      ]);
    });

    test('translates whispers, yawns, screams, giggles, gasps, and compound cues', () => {
      const rawText = "[whispers] Don't make a sound. [yawns] I am so tired. [screams]";
      const parsedResult = extract_and_translate_paralinguistic_cues(rawText);

      expect(parsedResult.sanitized_dialogue_text).toBe("Don't make a sound. I am so tired.");
      expect(parsedResult.descriptive_performance_cues).toContain("in a hushed, breathy whisper");
      expect(parsedResult.descriptive_performance_cues).toContain("with a drowsy, yawning cadence");
      expect(parsedResult.descriptive_performance_cues).toContain("in an intense, projected scream");

      // Asterisk cues and compound expressions
      const asteriskText = "Wait, *laughs softly* that is hilarious [clears throat].";
      const asteriskResult = extract_and_translate_paralinguistic_cues(asteriskText);
      expect(asteriskResult.sanitized_dialogue_text).toBe("Wait, that is hilarious.");
      expect(asteriskResult.descriptive_performance_cues).toContain("laughing with an amused chuckle");
      expect(asteriskResult.descriptive_performance_cues).toContain("clearing throat deliberately before speaking");
    });

    test('handles clean dialogue without paralinguistic cues gracefully', () => {
      const cleanText = "The road was long and winding.";
      const parsedResult = extract_and_translate_paralinguistic_cues(cleanText);

      expect(parsedResult.has_paralinguistic_cues).toBe(false);
      expect(parsedResult.sanitized_dialogue_text).toBe("The road was long and winding.");
      expect(parsedResult.extracted_cues).toHaveLength(0);
      expect(parsedResult.descriptive_performance_cues).toHaveLength(0);
    });

    test('clean_and_strip_dialogue_quotes handles curly, straight, single, double, guillemets, and dash dialogue while preserving contractions', () => {
      // Single quotes
      expect(clean_and_strip_dialogue_quotes("'other round'")).toBe("other round");
      // Double quotes
      expect(clean_and_strip_dialogue_quotes('"other round"')).toBe("other round");
      // Curly double quotes
      expect(clean_and_strip_dialogue_quotes('“other round”')).toBe("other round");
      // Curly single quotes
      expect(clean_and_strip_dialogue_quotes('‘other round’')).toBe("other round");
      // Guillemets
      expect(clean_and_strip_dialogue_quotes('«other round»')).toBe("other round");
      // Em-dash dialogue
      expect(clean_and_strip_dialogue_quotes('— other round')).toBe("other round");
      // Lack of quote marks
      expect(clean_and_strip_dialogue_quotes('other round')).toBe("other round");

      // Internal contractions preserved
      expect(clean_and_strip_dialogue_quotes('"Don\'t do that!"')).toBe("Don't do that!");
      expect(clean_and_strip_dialogue_quotes("“I can't believe it's happening.”")).toBe("I can't believe it's happening.");
    });
  });

  describe('renderer/js/modules/editor_undo_history.js', () => {
    test('handles PUSH_SNAPSHOT, UNDO, and REDO transitions purely', () => {
      const state0 = create_initial_undo_history_state();
      expect(state0.past).toHaveLength(0);

      const state1 = transition_script_undo_history(state0, {
        type: 'PUSH_SNAPSHOT',
        label: 'Edit 1',
        snapshot: [{ text: 'Version 1' }]
      });
      expect(state1.past).toHaveLength(1);
      expect(state1.future).toHaveLength(0);

      const state2 = transition_script_undo_history(state1, {
        type: 'UNDO',
        current_snapshot: [{ text: 'Version 2' }]
      });
      expect(state2.past).toHaveLength(0);
      expect(state2.future).toHaveLength(1);
      expect(state2.restored_snapshot[0].text).toBe('Version 1');

      const state3 = transition_script_undo_history(state2, {
        type: 'REDO',
        current_snapshot: [{ text: 'Version 1' }]
      });
      expect(state3.past).toHaveLength(1);
      expect(state3.future).toHaveLength(0);
      expect(state3.restored_snapshot[0].text).toBe('Version 2');
    });

    test('enforces MAXIMUM_UNDO_STACK_CAPACITY', () => {
      let state = create_initial_undo_history_state();
      for (let index = 0; index < 50; index++) {
        state = transition_script_undo_history(state, {
          type: 'PUSH_SNAPSHOT',
          label: `Edit ${index}`,
          snapshot: [{ index }]
        });
      }
      expect(state.past.length).toBeLessThanOrEqual(MAXIMUM_UNDO_STACK_CAPACITY);
    });
  });

  describe('renderer/js/modules/editor_triage_pure.js', () => {
    test('evaluates doubtful segments based on flags, confidence, and unknown speaker', () => {
      expect(is_segment_doubtful({ is_flagged: true, confidence: 0.95, speaker: 'Gurgeh' })).toBe(true);
      expect(is_segment_doubtful({ confidence: 0.65, speaker: 'Gurgeh' })).toBe(true);
      expect(is_segment_doubtful({ confidence: 0.90, speaker: 'Unknown' })).toBe(true);
      expect(is_segment_doubtful({ confidence: 0.90, speaker: 'Character' })).toBe(true);
      expect(is_segment_doubtful({ confidence: 0.92, speaker: 'Gurgeh' })).toBe(false);
    });

    test('counts total doubtful segments accurately', () => {
      const segments = [
        { speaker: 'Gurgeh', confidence: 0.95 },
        { speaker: 'Unknown', confidence: 0.90 },
        { speaker: 'Yay', confidence: 0.60 }
      ];
      expect(count_doubtful_segments(segments)).toBe(2);
    });

    test('finds next doubtful segment index circularly', () => {
      const segments = [
        { speaker: 'Gurgeh', confidence: 0.95 },
        { speaker: 'Unknown', confidence: 0.90 },
        { speaker: 'Yay', confidence: 0.95 }
      ];
      expect(find_next_doubtful_segment_index(segments, 0, 1)).toBe(1);
      expect(find_next_doubtful_segment_index(segments, 1, 1)).toBe(1);
      expect(find_next_doubtful_segment_index([{ speaker: 'Gurgeh', confidence: 0.99 }], 0, 1)).toBe(-1);
    });

    test('classifies confidence tier into red, yellow, green', () => {
      expect(classify_segment_confidence_tier({ speaker: 'Unknown', confidence: 0.95 })).toBe('red');
      expect(classify_segment_confidence_tier({ speaker: 'Gurgeh', confidence: 0.78 })).toBe('yellow');
      expect(classify_segment_confidence_tier({ speaker: 'Gurgeh', confidence: 0.95 })).toBe('green');
    });
  });

  describe('renderer/js/modules/editor_cell_splitting.js', () => {
    test('normalizes typographic curled quotes to ASCII straight quotes', () => {
      expect(normalize_typographic_quotes('“Hello,” said ‘Kin’')).toBe('"Hello," said \'Kin\'');
    });

    test('splits mixed dialogue and narrator lines into separate segments', () => {
      const mixed = {
        speaker: 'Kin',
        text: '"Oh no," said Kin, looking at the door.',
        direction: 'worried'
      };
      const parts = split_segment_at_quote_boundaries(mixed);
      expect(parts).toHaveLength(2);
      expect(parts[0].type).toBe('dialogue');
      expect(parts[0].speaker).toBe('Kin');
      expect(parts[0].text).toBe('Oh no,');
      expect(parts[1].type).toBe('narrator');
      expect(parts[1].speaker).toBe('Narrator');
      expect(parts[1].text).toBe('said Kin, looking at the door.');
    });

    test('returns null when no distinct quotation boundaries exist', () => {
      expect(split_segment_at_quote_boundaries({ text: 'Pure narrative sentence.' })).toBeNull();
    });
  });

  describe('renderer/js/modules/voice_matrix_pure_helpers.js', () => {
    test('converts HSL to Hex color correctly', () => {
      expect(hsl_to_hex_color(0, 100, 50)).toBe('#ff0000');
      expect(hsl_to_hex_color(120, 100, 50)).toBe('#00ff00');
      expect(hsl_to_hex_color(240, 100, 50)).toBe('#0000ff');
    });

    test('assigns unique timeline colors without collision', () => {
      const voiceMapping = {
        'Gurgeh': { colorCode: '#38bdf8' },
        'Yay': { colorCode: '#f43f5e' }
      };
      const newColor = assign_unique_character_timeline_color(voiceMapping, 'Chamlis');
      expect(newColor).toBe('#a855f7');
    });

    test('looks up standardized calibration option scripts', () => {
      const option1 = get_calibration_script_by_option_key('option1');
      expect(option1).toContain('bluejay sang a remarkably clear and articulate melody');
      expect(get_calibration_script_by_option_key('invalid')).toBeNull();
    });

    test('formats relationship timelines into human-readable strings', () => {
      const rel = {
        a: 'Gurgeh',
        b: 'Mawhrin-Skel',
        states: [
          { relation_type: 'adversary', relation_tone: 'hostile', from: { chapter: 1, segment: 1 } },
          { relation_type: 'blackmailer', relation_tone: 'mocking', from: { chapter: 2, segment: 14 } }
        ]
      };
      const formatted = format_single_relationship_item(rel);
      expect(formatted).toContain('Gurgeh ↔ Mawhrin-Skel');
      expect(formatted).toContain('adversary (hostile)');
      expect(formatted).toContain('blackmailer (mocking)');
    });

    test('format_general_metadata_field_to_string handles strings, arrays, objects, and nulls', () => {
      expect(format_general_metadata_field_to_string('Simple string')).toBe('Simple string');
      expect(format_general_metadata_field_to_string(null)).toBe('');
      expect(format_general_metadata_field_to_string(['calm', 'analytical'])).toBe('calm, analytical');
      expect(format_general_metadata_field_to_string([{ tag: 'accent' }])).toContain('{"tag":"accent"}');
      expect(format_general_metadata_field_to_string({ role: 'protagonist' })).toBe('{"role":"protagonist"}');
    });

    test('format_character_timbre_card_inner_html produces deterministic cast card markup', () => {
      const cardHtml = format_character_timbre_card_inner_html({
        character_name_string: 'Gurgeh',
        character_timbre_details: {
          gender: 'Male',
          age: 'Adult',
          workflowType: 'auk_instruct_tts',
          seed: 42424
        },
        is_auk_clone_mode: false,
        is_auk_design_mode: true,
        has_reference_audio: false,
        is_narrator_profile: false,
        is_locked: true,
        character_entity_type: 'Human',
        entity_badge_icon: '👤',
        human_readable_voice_profile_string: 'Deep articulate tone',
        human_readable_identity_background_string: 'Master gamer',
        human_readable_physical_appearance_string: 'Tall and slender',
        human_readable_personality_traits_string: 'Calm and analytical',
        human_readable_directorial_notes_string: 'Measured pace',
        test_audio_players_html: '<div class="test-player">Audio</div>'
      });

      expect(cardHtml).toContain('<h3>Gurgeh</h3>');
      expect(cardHtml).toContain('🔒');
      expect(cardHtml).toContain('Deep articulate tone');
      expect(cardHtml).toContain('AuK Voice Design');
      expect(cardHtml).toContain('Master gamer');
    });

    test('format_character_timbre_card_inner_html renders Drama 3 Voice Clone and Drama 3 TTS options properly', () => {
      const drama3CloneCardHtml = format_character_timbre_card_inner_html({
        character_name_string: 'Tess',
        character_timbre_details: {
          gender: 'Female',
          age: 'Adult',
          workflowType: 'drama3_voice_clone',
          synthesisMode: 'drama3_clone'
        },
        has_reference_audio: true,
        reference_audio_file_path: '/audio/references/tess/sample.wav',
        reference_audio_filename: 'sample.wav',
        reference_audio_extension: 'WAV',
        reference_audio_src_url: 'file:///audio/references/tess/sample.wav'
      });

      expect(drama3CloneCardHtml).toContain('🧬 Drama 3 Voice Clone (Qwen3-ASR)');
      expect(drama3CloneCardHtml).toContain('Drama 3 Clone');
      expect(drama3CloneCardHtml).toContain('Drama 3 Zero-Shot Voice Clone (Qwen3-ASR) active');
      expect(drama3CloneCardHtml).toContain('Generate Test Phrase (Drama 3 Clone)');

      const drama3TtsCardHtml = format_character_timbre_card_inner_html({
        character_name_string: 'Robot',
        character_timbre_details: {
          gender: 'Synthetic',
          age: 'Adult',
          workflowType: 'drama3_tts',
          synthesisMode: 'drama3_tts',
          seed: 99887
        },
        has_reference_audio: false
      });

      expect(drama3TtsCardHtml).toContain('🎭 Drama 3 Text-to-Speech');
      expect(drama3TtsCardHtml).toContain('Drama 3 TTS');
      expect(drama3TtsCardHtml).toContain('Voice Seed (Drama 3 TTS)');
      expect(drama3TtsCardHtml).toContain('Generate Test Phrase (Drama 3 TTS)');
    });
  });

  describe('services/audio_queue_service.js - Drama 3 & Model Family Routing', () => {
    test('get_workflow_family correctly classifies workflow families', () => {
      expect(get_workflow_family('drama3_voice_clone')).toBe('drama3');
      expect(get_workflow_family('drama3_tts')).toBe('drama3');
      expect(get_workflow_family('drama3_clone')).toBe('drama3');
      expect(get_workflow_family('drama3')).toBe('drama3');

      expect(get_workflow_family('auk_voice_clone')).toBe('auk');
      expect(get_workflow_family('auk_instruct_tts')).toBe('auk');
      expect(get_workflow_family('auk_clone')).toBe('auk');
      expect(get_workflow_family('design')).toBe('auk');
      expect(get_workflow_family(null)).toBe('auk');
      expect(get_workflow_family(undefined)).toBe('auk');

      expect(get_workflow_family('qwen_design')).toBe('qwen');
      expect(get_workflow_family('qwen3_clone')).toBe('qwen');
    });

    test('DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD is defined as 5', () => {
      expect(DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD).toBe(5);
    });
  });

  describe('services/laya_turn_heuristics.js', () => {
    test('build_turn_aware_laya_state_payload injects previous turns cleanly', () => {
      const raw_context = { quote: "Wait!", preceding_context: "John stopped." };
      const turn_history = ["Alice", "Bob"];
      const turn_aware_payload = build_turn_aware_laya_state_payload(raw_context, turn_history);

      expect(turn_aware_payload.last_speaker).toBe("Bob");
      expect(turn_aware_payload.previous_speaker_1).toBe("Bob");
      expect(turn_aware_payload.previous_speaker_2).toBe("Alice");
      expect(turn_aware_payload.quote).toBe("Wait!");
    });

    test('prune_speaker_criteria_for_npu clamps cast to maximum 16 options and retains Narrator', () => {
      const criteria = {
        Narrator: "Narrator voice description",
        Alice: "Alice description",
        Bob: "Bob description"
      };
      for (let index = 1; index <= 20; index++) {
        criteria[`Character_${index}`] = `Description for Character ${index}`;
      }
      expect(Object.keys(criteria).length).toBe(23);

      const pruned = prune_speaker_criteria_for_npu(criteria, "Alice turned around and shouted", ["Bob"], 16);
      const pruned_keys = Object.keys(pruned);

      expect(pruned_keys.length).toBeLessThanOrEqual(16);
      expect(pruned_keys).toContain("Narrator");
      expect(pruned_keys).toContain("Bob");
      expect(pruned_keys).toContain("Alice");
    });

    test('apply_turn_history_and_domain_heuristics_to_laya_speaker boosts adjacent speech tags', () => {
      const raw_laya_answer = { choice: "Bob", confidence: 0.6, scores: { Bob: 0.6, Alice: 0.4 } };
      const context = { quote: "We must go", preceding_context: "Alice said firmly," };
      const result = apply_turn_history_and_domain_heuristics_to_laya_speaker(
        raw_laya_answer,
        context,
        ["Alice", "Bob"],
        [],
        true
      );
      expect(result.choice).toBe("Alice");
      expect(result.confidence).toBeGreaterThanOrEqual(0.95);
      expect(result.evidence).toBe("speech_tag");
    });
  });

  describe('renderer/js/modules/editor_card_templates.js', () => {
    test('escapes HTML special characters safely', () => {
      expect(escape_html_attribute_or_text('<div class="test">&\'</div>')).toBe(
        '&lt;div class=&quot;test&quot;&gt;&amp;&#039;&lt;/div&gt;'
      );
    });

    test('format_speaker_dropdown_options_html generates valid selected option tags', () => {
      const html = format_speaker_dropdown_options_html(['Narrator', 'Alice', 'Bob'], 'Alice');
      expect(html).toContain('<option value="Alice" selected>Alice</option>');
      expect(html).toContain('<option value="Bob" >Bob</option>');
    });

    test('format_take_select_pill_html generates dropdown only when audio takes exist', () => {
      expect(format_take_select_pill_html(0, [])).toBe('');
      const takes_html = format_take_select_pill_html(1, [{ take: 1, isActive: true }, { take: 2, isActive: false }]);
      expect(takes_html).toContain('<select class="take_select_pill"');
      expect(takes_html).toContain('<option value="1" selected>Take 1</option>');
      expect(takes_html).toContain('<option value="2" >Take 2</option>');
    });

    test('format_screenplay_card_inner_html deterministically outputs screenplay card markup', () => {
      const card_html = format_screenplay_card_inner_html({
        segment_index_counter: 0,
        active_script_segment_item: {
          index_position: 0,
          type: "dialogue",
          speaker: "Alice",
          text: "What do you think?",
          direction: "curious inquiry",
          confidence: 0.92,
          engine: "laya"
        },
        character_select_options_html: '<option value="Alice" selected>Alice</option>',
        voice_mapping_dictionary: { Alice: { age: "Adult", gender: "Female" } }
      });

      expect(card_html).toContain('Line 0');
      expect(card_html).toContain('What do you think?');
      expect(card_html).toContain('⚡ 92%');
      expect(card_html).toContain('dialogue');
    });

    test('format_screenplay_card_inner_html pre-renders synthesis status indicators cleanly', () => {
      const completedCardHtml = format_screenplay_card_inner_html({
        segment_index_counter: 1,
        active_script_segment_item: { text: "Done line.", audioPath: "/path/to/take1.wav" },
        card_synthesis_status: "completed"
      });
      expect(completedCardHtml).toContain('class="status_dot state_completed"');
      expect(completedCardHtml).toContain('>Synthesized</span>');
      expect(completedCardHtml).toContain('btn_play_audio" style="display: flex;"');

      const processingCardHtml = format_screenplay_card_inner_html({
        segment_index_counter: 2,
        active_script_segment_item: { text: "Generating line." },
        card_synthesis_status: "processing",
        card_synthesis_message: "Rendering step 15/30"
      });
      expect(processingCardHtml).toContain('class="status_dot state_processing"');
      expect(processingCardHtml).toContain('Rendering step 15/30</span>');
      expect(processingCardHtml).toContain('btn_play_audio" style="display: none;"');

      const idleCardHtml = format_screenplay_card_inner_html({
        segment_index_counter: 3,
        active_script_segment_item: { text: "Fresh unrendered line." },
        card_synthesis_status: "idle"
      });
      expect(idleCardHtml).toContain('class="status_dot"');
      expect(idleCardHtml).toContain('>Idle</span>');
      expect(idleCardHtml).toContain('btn_play_audio" style="display: none;"');
    });
  });

});
