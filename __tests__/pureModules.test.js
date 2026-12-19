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
  format_character_timbre_card_inner_html,
  collect_characters_present_in_scene,
  classify_and_order_characters_for_scene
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
  compile_card_comfyui_prompt_preview,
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

    test('classify_and_order_characters_for_scene puts new characters first and marks returning characters with prior scene info', () => {
      const voiceMapping = {
        Narrator: { gender: 'Narrator' },
        Mara: { gender: 'Female' },
        Kaelen: { gender: 'Male' },
        Barman: { gender: 'Male' },
        Ghost: { gender: 'Neutral' }
      };

      const chapters = [
        {
          chapter_id: 'scene_1',
          title: 'The Silo',
          raw_text: 'Mara walked into the silo.',
          scriptSegments: [
            { type: 'narrator', speaker: 'Narrator', text: 'Mara walked into the silo.' },
            { type: 'dialogue', speaker: 'Mara', text: 'Explain this.' }
          ]
        },
        {
          chapter_id: 'scene_2',
          title: 'The Tavern',
          raw_text: 'Mara sat at the bar. The Barman polished a glass.',
          scriptSegments: [
            { type: 'dialogue', speaker: 'Mara', text: 'Give me a drink.' },
            { type: 'dialogue', speaker: 'Barman', text: 'Other round?' }
          ]
        },
        {
          chapter_id: 'scene_3',
          title: 'The Crypt',
          raw_text: 'Kaelen and Ghost waited in silence.',
          scriptSegments: [
            { type: 'dialogue', speaker: 'Kaelen', text: 'We are alone.' }
          ]
        }
      ];

      const scene2Ordered = classify_and_order_characters_for_scene(voiceMapping, chapters, 'scene_2');
      // Barman is brand new in scene_2 -> MUST come first!
      expect(scene2Ordered[0].character_name).toBe('Barman');
      expect(scene2Ordered[0].appearance_status).toBe('new_in_scene');
      expect(scene2Ordered[0].first_seen_scene_number).toBe(2);

      // Mara appeared in scene_1 -> returning_in_scene!
      const maraEntry = scene2Ordered.find((entry) => entry.character_name === 'Mara');
      expect(maraEntry.appearance_status).toBe('returning_in_scene');
      expect(maraEntry.first_seen_scene_number).toBe(1);
      expect(maraEntry.first_seen_scene_title).toBe('The Silo');

      // Kaelen and Ghost are not in scene_2 -> other_scene (at the end)
      const kaelenEntry = scene2Ordered.find((entry) => entry.character_name === 'Kaelen');
      expect(kaelenEntry.appearance_status).toBe('other_scene');
      const ghostEntry = scene2Ordered.find((entry) => entry.character_name === 'Ghost');
      expect(ghostEntry.appearance_status).toBe('other_scene');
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
      expect(idleCardHtml).toContain('flip_screenplay_card(3)');
      expect(idleCardHtml).toContain('screenplay_card_back_3');
    });

    test('compile_card_comfyui_prompt_preview returns exact ComfyUI primary and secondary prompt preview', () => {
      const preview = compile_card_comfyui_prompt_preview(
        {
          speaker: 'Gurgeh',
          text: "'other round' [sighs]",
          direction: 'in a questioning tone',
          directorNoteFromHuman: 'weary, leaning over the bar'
        },
        {
          workflowType: 'auk_voice_clone',
          anchorFilePath: '/audio/anchors/gurgeh_anchor.wav',
          seed: 77777
        }
      );

      expect(preview.engine_label).toContain('AuK-02 Voice Clone');
      expect(preview.primary_text).toBe('other round');
      expect(preview.secondary_prompt).toContain('Say the following with the same voice:');
      expect(preview.secondary_prompt).toContain('Emotion Editing → "sad"');
      expect(preview.secondary_prompt).toContain('Nonverbal Sound Editing → "Add sigh at the end"');
      expect(preview.seed_value).toBe(77777);
      expect(preview.anchor_label).toBe('gurgeh_anchor.wav');
      expect(preview.estimated_seconds).toBeGreaterThan(0.6);
    });

    test('compile_card_comfyui_prompt_preview auto-routes inherited auk_instruct_tts to AuK-02 Voice Clone when anchorFilePath exists', () => {
      const preview = compile_card_comfyui_prompt_preview(
        {
          speaker: 'Gurgeh',
          text: 'Your move.',
          direction: 'calmly'
        },
        {
          workflowType: 'auk_instruct_tts',
          anchorFilePath: '/audio/anchors/gurgeh_anchor.wav',
          seed: 42424
        }
      );

      expect(preview.engine_label).toContain('AuK-02 Voice Clone');
      expect(preview.anchor_label).toBe('gurgeh_anchor.wav');
    });
  });

  describe('phonetics_dictionary_pure', () => {
    const {
      upsert_phonetics_entry,
      remove_phonetics_entry,
      build_pronunciation_dictionary_map,
      merge_cast_and_scanned_candidates
    } = require('../renderer/js/modules/phonetics_dictionary_pure');

    test('upsert_phonetics_entry adds, updates case-insensitively, and sorts immutably', () => {
      const initial = Object.freeze([]);
      const step1 = upsert_phonetics_entry(initial, { target_word: 'Yay', replacement: 'Yay', notes: 'Character' });
      const step2 = upsert_phonetics_entry(step1, { target_word: 'Gurgeh', replacement: 'Ger-geh' });
      const step3 = upsert_phonetics_entry(step2, { target_word: 'gurgeh', replacement: 'Gerr-geh' });

      expect(initial).toHaveLength(0);
      expect(step3).toHaveLength(2);
      expect(step3[0].target_word).toBe('gurgeh');
      expect(step3[0].replacement).toBe('Gerr-geh');
      expect(step3[1].target_word).toBe('Yay');
    });

    test('remove_phonetics_entry and build_pronunciation_dictionary_map work cleanly', () => {
      const entries = upsert_phonetics_entry(
        upsert_phonetics_entry([], { target_word: 'Chiark', replacement: 'Chee-ark' }),
        { target_word: 'Azad', replacement: 'Ah-zahd' }
      );
      const map = build_pronunciation_dictionary_map(entries);
      expect(map).toEqual({ Azad: 'Ah-zahd', Chiark: 'Chee-ark' });

      const after_remove = remove_phonetics_entry(entries, 'chiark');
      expect(after_remove).toHaveLength(1);
      expect(after_remove[0].target_word).toBe('Azad');
    });

    test('merge_cast_and_scanned_candidates deduplicates and excludes existing rules and Narrator', () => {
      const candidates = merge_cast_and_scanned_candidates(
        ['Narrator', 'Gurgeh', 'Yay Meristinoux'],
        [
          { token: 'Gurgeh', frequency: 12, is_acronym: false },
          { token: 'Azad', frequency: 8, is_acronym: false },
          { token: 'SC', frequency: 4, is_acronym: true }
        ],
        [{ target_word: 'Azad', replacement: 'Ah-zahd' }]
      );

      expect(candidates.map((c) => c.token)).toEqual(['Gurgeh', 'Yay Meristinoux', 'SC']);
      expect(candidates[0].source).toBe('cast');
      expect(candidates[2].source).toBe('acronym');
    });
  });

  describe('detect_card_vocalization_hint', () => {
    const { detect_card_vocalization_hint } = require('../renderer/js/modules/editor_card_templates');

    test('flags narrator prose describing character vocalizations like "Yay laughed"', () => {
      const hint = detect_card_vocalization_hint({
        type: 'narrator',
        speaker: 'Narrator',
        text: 'Yay laughed, alongside him. She swivelled on one knee.'
      });

      expect(hint).not.toBeNull();
      expect(hint.kind).toBe('narrator_vocalization');
      expect(hint.matched_verb).toBe('laughed');
      expect(hint.suggested_tag).toBe('[laughs]');
    });

    test('flags dialogue missing inline tag when direction mentions vocalization, and ignores dismissed cards', () => {
      const dialogue_hint = detect_card_vocalization_hint({
        type: 'dialogue',
        speaker: 'Yay',
        text: 'Ah, it was a good run though.',
        direction: 'she laughed warmly'
      });

      expect(dialogue_hint).not.toBeNull();
      expect(dialogue_hint.kind).toBe('dialogue_missing_tag');
      expect(dialogue_hint.suggested_tag).toBe('[laughs]');

      const dismissed = detect_card_vocalization_hint({
        type: 'narrator',
        text: 'She sighed.',
        vocalization_hint_dismissed: true
      });
      expect(dismissed).toBeNull();
    });
  });

  describe('AuK-native Prompt, Duration, Chunking & Two-Pass Graph Helpers', () => {
    const {
      estimate_auk_tts_seconds,
      split_text_for_auk_30s_budget,
      extract_auk_nonverbal_edit_instruction,
      sanitize_direction_for_auk_pass2,
      select_auk_pass2_steps_for_chunk,
      build_auk_two_pass_plan,
      build_auk_chained_workflow_graph
    } = require('../services/audio_prompt_formatter');
    const { resolve_speaker_profile_from_mapping } = require('../renderer/js/modules/editor_card_templates');
    const { compute_take_content_hash } = require('../services/audio_cache_service');

    test('estimate_auk_tts_seconds mirrors Comfyui-Auk-T8 duration estimator', () => {
      expect(estimate_auk_tts_seconds('Hi')).toBeGreaterThanOrEqual(0.6);
      const medium_sec = estimate_auk_tts_seconds('Hello, this is a test sentence for AuK narration.');
      expect(medium_sec).toBeGreaterThan(2.0);
      expect(medium_sec).toBeLessThan(10.0);
      const huge_text = 'word '.repeat(200);
      expect(estimate_auk_tts_seconds(huge_text)).toBe(30.0);
    });

    test('split_text_for_auk_30s_budget splits long narration into <=18s chunks without dropping text', () => {
      const sentence = 'Dust drifted across the basalt plain while the drones hovered silently overhead. ';
      const long_paragraph = sentence.repeat(8).trim();
      const chunks = split_text_for_auk_30s_budget(long_paragraph, 18.0);

      expect(chunks.length).toBeGreaterThan(1);
      chunks.forEach((chunk) => {
        expect(estimate_auk_tts_seconds(chunk)).toBeLessThanOrEqual(18.0);
      });
      expect(chunks.join(' ')).toBe(long_paragraph);
    });

    test('extract_auk_nonverbal_edit_instruction maps inline cues to AuK accepted phrases', () => {
      expect(extract_auk_nonverbal_edit_instruction('[laughs] Well played!')).toBe('Add laughter at the start');
      expect(extract_auk_nonverbal_edit_instruction('Fine, whatever you say. [sighs]')).toBe('Add sigh at the end');
      expect(extract_auk_nonverbal_edit_instruction('Plain narration without tags.')).toBeNull();
    });

    test('build_auk_two_pass_plan separates clean Pass 1 clone from Pass 2 Whisper/Emotion/Nonverbal', () => {
      const plan = build_auk_two_pass_plan({
        raw_dialogue_text: '[laughs] Do not move a muscle.',
        sanitized_dialogue_text: 'Do not move a muscle.',
        emotion: 'neutral',
        direction: 'whispered tensely',
        is_whisper: true
      });

      expect(plan.pass1_secondary).toBe('');
      expect(plan.pass1_compiled_instruction).toBe('Say the following with the same voice: "Do not move a muscle."');
      expect(plan.pass2_steps).toEqual([
        { task: 'Whisper Conversion', primary: 'Convert to whisper', secondary: '' },
        { task: 'Nonverbal Sound Editing', primary: 'Add laughter at the start', secondary: '' }
      ]);

      const calm_plan = build_auk_two_pass_plan({
        raw_dialogue_text: 'The sun set slowly.',
        sanitized_dialogue_text: 'The sun set slowly.',
        emotion: 'calm',
        direction: 'calm delivery'
      });
      expect(calm_plan.pass2_steps).toEqual([]);
    });

    test('build_auk_chained_workflow_graph clears secondary, uses Auto Estimate, and wires Pass 2 without mutating input', () => {
      const base_nodes = {
        '1': { inputs: { model_variant: 'AuK Base' }, class_type: 'AuKModelLoader' },
        '2': { inputs: { audio: 'ref.wav' }, class_type: 'LoadAudio' },
        '3': {
          inputs: {
            task: 'Zero-Shot TTS (Voice Clone)',
            primary: '',
            secondary: 'legacy prompt',
            generation_seconds: 3,
            seed: 42,
            duration_mode: 'Manual Duration',
            engine: ['1', 0],
            input_audio: ['2', 0]
          },
          class_type: 'AuKGenerateEdit'
        },
        '4': { inputs: { audio: ['3', 0] }, class_type: 'PreviewAudio' },
        '5': { inputs: { filename_prefix: 'auk/vc', audio: ['3', 0] }, class_type: 'SaveAudio' }
      };

      const pass2_steps = [
        { task: 'Emotion Editing', primary: 'sad', secondary: '' },
        { task: 'Nonverbal Sound Editing', primary: 'Add sigh at the end', secondary: '' }
      ];

      const chained = build_auk_chained_workflow_graph(base_nodes, 'Your move.', pass2_steps, 777, null);

      expect(base_nodes['3'].inputs.secondary).toBe('legacy prompt');
      expect(chained['3'].inputs.secondary).toBe('');
      expect(chained['3'].inputs.duration_mode).toBe('Auto Estimate (TTS Recommended)');
      expect(chained['10'].class_type).toBe('AuKGenerateEdit');
      expect(chained['10'].inputs.input_audio).toEqual(['3', 0]);
      expect(chained['10'].inputs.engine).toEqual(['1', 0]);
      expect(chained['11'].inputs.task).toBe('Nonverbal Sound Editing');
      expect(chained['11'].inputs.input_audio).toEqual(['10', 0]);
      expect(chained['4'].inputs.audio).toEqual(['11', 0]);
      expect(chained['5'].inputs.audio).toEqual(['11', 0]);

      // Manual duration clamping guard when Pass 2 edits are present vs clean Pass 1
      const clamped_with_pass2 = build_auk_chained_workflow_graph(base_nodes, 'Your move.', pass2_steps, 777, 29.0);
      expect(clamped_with_pass2['3'].inputs.generation_seconds).toBe(24.0);
      const clamped_no_pass2 = build_auk_chained_workflow_graph(base_nodes, 'Your move.', [], 777, 30.0);
      expect(clamped_no_pass2['3'].inputs.generation_seconds).toBe(29.5);
    });

    test('select_auk_pass2_steps_for_chunk applies style edits to all chunks and places nonverbals on start/end chunk', () => {
      const steps = [
        { task: 'Emotion Editing', primary: 'angry', secondary: '' },
        { task: 'Nonverbal Sound Editing', primary: 'Add laughter at the start', secondary: '' },
        { task: 'Nonverbal Sound Editing', primary: 'Add sigh at the end', secondary: '' }
      ];

      expect(select_auk_pass2_steps_for_chunk(steps, 0, 3).map((s) => s.primary)).toEqual([
        'angry',
        'Add laughter at the start'
      ]);
      expect(select_auk_pass2_steps_for_chunk(steps, 1, 3).map((s) => s.primary)).toEqual([
        'angry'
      ]);
      expect(select_auk_pass2_steps_for_chunk(steps, 2, 3).map((s) => s.primary)).toEqual([
        'angry',
        'Add sigh at the end'
      ]);
    });

    test('sanitize_direction_for_auk_pass2 and is_narrator prevent false-positive Pass 2 emotions', () => {
      expect(sanitize_direction_for_auk_pass2("Say the following with the same voice, calm: 'Are you happy now?'")).toBe('calm');
      expect(sanitize_direction_for_auk_pass2('firmly, not angry and without fear')).toBe('firmly,  and');

      const quoted_false_positive = build_auk_two_pass_plan({
        raw_dialogue_text: 'Are you happy now?',
        sanitized_dialogue_text: 'Are you happy now?',
        emotion: 'neutral',
        direction: "Say the following with the same voice, steady tone: 'Are you happy now?'"
      });
      expect(quoted_false_positive.pass2_steps).toEqual([]);

      const narrator_prose = build_auk_two_pass_plan({
        raw_dialogue_text: 'He felt angry.',
        sanitized_dialogue_text: 'He felt angry.',
        emotion: 'angry',
        direction: 'angry tension in the story',
        is_narrator: true
      });
      expect(narrator_prose.pass2_steps).toEqual([]);

      const narrator_with_human_note = build_auk_two_pass_plan({
        raw_dialogue_text: 'He spoke softly.',
        sanitized_dialogue_text: 'He spoke softly.',
        emotion: 'neutral',
        director_note: 'whispered tensely',
        is_narrator: true
      });
      expect(narrator_with_human_note.pass2_steps).toEqual([
        { task: 'Whisper Conversion', primary: 'Convert to whisper', secondary: '' }
      ]);
    });

    test('resolve_speaker_profile_from_mapping handles exact, casing, and partial/alias speaker names', () => {
      const mapping = {
        Gurgeh: { anchorFilePath: '/anchors/gurgeh.wav', seed: 111 },
        'Yay Meristinoux': { anchorFilePath: '/anchors/yay.wav', seed: 222 }
      };

      expect(resolve_speaker_profile_from_mapping(mapping, 'gurgeh').seed).toBe(111);
      expect(resolve_speaker_profile_from_mapping(mapping, 'Jernau Gurgeh').seed).toBe(111);
      expect(resolve_speaker_profile_from_mapping(mapping, 'Yay').seed).toBe(222);
      expect(resolve_speaker_profile_from_mapping(mapping, 'Unknown')).toEqual({});
    });

    test('compute_take_content_hash invalidates on director_note, anchor_path, and pipeline_rev while staying backwards-compatible', () => {
      const base = {
        text: 'Hello',
        speaker: 'Gurgeh',
        voice: 'Gurgeh',
        seed: 123,
        workflowType: 'auk_voice_clone',
        emotion: 'calm'
      };
      const base_hash = compute_take_content_hash(base);
      const with_director_note = compute_take_content_hash({ ...base, director_note: 'whisper' });
      const with_anchor_a = compute_take_content_hash({ ...base, anchor_path: '/a.wav' });
      const with_anchor_b = compute_take_content_hash({ ...base, anchor_path: '/b.wav' });
      const with_rev = compute_take_content_hash({ ...base, pipeline_rev: 'auk_v2' });

      expect(with_director_note).not.toBe(base_hash);
      expect(with_anchor_a).not.toBe(base_hash);
      expect(with_anchor_b).not.toBe(with_anchor_a);
      expect(with_rev).not.toBe(base_hash);
    });

    test('estimate_auk_tts_seconds works without Node Buffer global (renderer safety)', () => {
      const { estimate_auk_tts_seconds } = require('../services/audio_prompt_formatter');
      const saved_node_buffer_global = global.Buffer;
      try {
        global.Buffer = undefined;
        const estimated_ascii_seconds = estimate_auk_tts_seconds('Hello Gurgeh, welcome to Azad.');
        const estimated_unicode_seconds = estimate_auk_tts_seconds('こんにちは 😀');
        expect(estimated_ascii_seconds).toBeGreaterThanOrEqual(0.6);
        expect(estimated_ascii_seconds).toBeLessThanOrEqual(30.0);
        expect(estimated_unicode_seconds).toBeGreaterThanOrEqual(0.6);
      } finally {
        global.Buffer = saved_node_buffer_global;
      }
    });

    test('remove_phonetics_entry honors case_sensitive entries and build_pronunciation_dictionary_map stays frozen', () => {
      const {
        upsert_phonetics_entry,
        remove_phonetics_entry,
        build_pronunciation_dictionary_map
      } = require('../renderer/js/modules/phonetics_dictionary_pure');

      let entries_list = [];
      entries_list = upsert_phonetics_entry(entries_list, {
        target_word: 'US',
        replacement: 'United States',
        case_sensitive: true
      });
      entries_list = upsert_phonetics_entry(entries_list, {
        target_word: 'us',
        replacement: 'uhss',
        case_sensitive: false
      });

      const after_removing_uppercase_only = remove_phonetics_entry(entries_list, 'US', true);
      expect(after_removing_uppercase_only).toHaveLength(1);
      expect(after_removing_uppercase_only[0].target_word).toBe('us');

      const dictionary_map = build_pronunciation_dictionary_map(entries_list);
      expect(Object.isFrozen(dictionary_map)).toBe(true);
      expect(dictionary_map).toEqual({ US: 'United States', us: 'uhss' });
    });

    test('collect_characters_present_in_scene matches character names containing trailing punctuation', () => {
      const {
        collect_characters_present_in_scene
      } = require('../renderer/js/modules/voice_matrix_pure_helpers');

      const matched_characters = collect_characters_present_in_scene(
        { raw_text: 'Then Mr. X. nodded quietly beside Drone #2.' },
        ['Narrator', 'Mr. X.', 'Drone #2', 'Unseen']
      );
      expect(matched_characters.has('Mr. X.')).toBe(true);
      expect(matched_characters.has('Drone #2')).toBe(true);
      expect(matched_characters.has('Unseen')).toBe(false);
    });

    test('compute_take_content_hash invalidates on is_whisper, auk08_emotion, is_narrator, and gen_seconds', () => {
      const base_cache_parameters = {
        text: 'Hello there.',
        speaker: 'Gurgeh',
        voice: 'Gurgeh',
        seed: 42,
        workflowType: 'auk_voice_clone',
        emotion: 'neutral'
      };
      const base_fingerprint = compute_take_content_hash(base_cache_parameters);
      expect(compute_take_content_hash({ ...base_cache_parameters, is_whisper: true })).not.toBe(base_fingerprint);
      expect(compute_take_content_hash({ ...base_cache_parameters, auk08_emotion: 'angry' })).not.toBe(base_fingerprint);
      expect(compute_take_content_hash({ ...base_cache_parameters, is_narrator: true })).not.toBe(base_fingerprint);
      expect(compute_take_content_hash({ ...base_cache_parameters, gen_seconds: 5.5 })).not.toBe(base_fingerprint);
    });

    test('build_auk_two_pass_plan detects whisper directly from emotion field', () => {
      const whisper_emotion_plan = build_auk_two_pass_plan({
        raw_dialogue_text: 'Keep your voice down.',
        sanitized_dialogue_text: 'Keep your voice down.',
        emotion: 'whisper',
        direction: ''
      });
      expect(whisper_emotion_plan.pass2_steps).toEqual([
        { task: 'Whisper Conversion', primary: 'Convert to whisper', secondary: '' }
      ]);
    });

    test('resolve_speaker_profile_from_mapping prefers longest partial match over first key', () => {
      const ordered_voice_mapping = {
        Ann: { seed: 100 },
        Annette: { seed: 200 },
        Nar: { seed: 300 },
        Narrator: { seed: 400 }
      };
      expect(resolve_speaker_profile_from_mapping(ordered_voice_mapping, 'Annette Vance').seed).toBe(200);
      expect(resolve_speaker_profile_from_mapping(ordered_voice_mapping, 'Narrator Voice').seed).toBe(400);
    });
  });

  describe('Editor Visuals Pure Module (editor_visuals_pure.js)', () => {
    const {
      normalize_visual_metadata_record,
      update_visual_field_immutably,
      resolve_effective_line_visuals,
      format_local_image_preview_url,
      compute_editor_grid_template_columns
    } = require('../renderer/js/modules/editor_visuals_pure');

    test('normalize_visual_metadata_record returns trimmed frozen defaults', () => {
      const empty_record = normalize_visual_metadata_record(null);
      expect(empty_record).toEqual({
        location: '',
        image_path: '',
        visual_cue: '',
        camera_note: ''
      });
      expect(Object.isFrozen(empty_record)).toBe(true);

      const populated_record = normalize_visual_metadata_record({
        location: '  Chiark Orbital  ',
        image_path: ' C:\\art\\terrace.png ',
        visual_cue: ' Warm dusk rim light ',
        camera_note: ' Wide establishing '
      });
      expect(populated_record.location).toBe('Chiark Orbital');
      expect(populated_record.image_path).toBe('C:\\art\\terrace.png');
    });

    test('update_visual_field_immutably updates allowed keys without mutating source', () => {
      const initial_record = { location: 'Bridge', image_path: '', visual_cue: '', camera_note: '' };
      const updated_record = update_visual_field_immutably(initial_record, 'camera_note', '  Low angle  ');
      expect(initial_record.camera_note).toBe('');
      expect(updated_record.camera_note).toBe('Low angle');
      expect(updated_record.location).toBe('Bridge');

      const ignored_unknown_key = update_visual_field_immutably(updated_record, 'unknown_field', 'abc');
      expect(ignored_unknown_key).toEqual(updated_record);
    });

    test('resolve_effective_line_visuals inherits scene defaults and tracks line overrides', () => {
      const scene_visuals = {
        location: 'Game Room',
        image_path: 'C:\\scenes\\game_room.png',
        visual_cue: 'Soft overhead tungsten',
        camera_note: 'Wide static'
      };

      const inherited_result = resolve_effective_line_visuals(scene_visuals, null);
      expect(inherited_result.effective_image_path).toBe('C:\\scenes\\game_room.png');
      expect(inherited_result.image_source).toBe('scene');
      expect(inherited_result.effective_visual_cue).toBe('Soft overhead tungsten');
      expect(inherited_result.visual_cue_source).toBe('scene');
      expect(inherited_result.effective_camera_note).toBe('Wide static');
      expect(inherited_result.camera_note_source).toBe('scene');
      expect(inherited_result.has_line_override).toBe(false);

      const overridden_result = resolve_effective_line_visuals(scene_visuals, {
        image_path: 'C:\\lines\\closeup.webp',
        camera_note: 'Tight close-up'
      });
      expect(overridden_result.effective_image_path).toBe('C:\\lines\\closeup.webp');
      expect(overridden_result.image_source).toBe('line');
      expect(overridden_result.effective_visual_cue).toBe('Soft overhead tungsten');
      expect(overridden_result.visual_cue_source).toBe('scene');
      expect(overridden_result.effective_camera_note).toBe('Tight close-up');
      expect(overridden_result.camera_note_source).toBe('line');
      expect(overridden_result.has_line_override).toBe(true);
    });

    test('format_local_image_preview_url encodes local paths via peaksaudio:// and preserves URLs', () => {
      expect(format_local_image_preview_url('')).toBe('');
      expect(format_local_image_preview_url('https://example.com/frame.png')).toBe('https://example.com/frame.png');
      expect(format_local_image_preview_url('peaksaudio:///C:/art/frame.png')).toBe('peaksaudio:///C:/art/frame.png');
      expect(format_local_image_preview_url('C:\\My Art\\scene #1.png')).toBe('peaksaudio:///C:/My%20Art/scene%20%231.png');
      expect(format_local_image_preview_url('/home/user/art/scene 1.webp')).toBe('peaksaudio:///home/user/art/scene%201.webp');
    });

    test('compute_editor_grid_template_columns handles 3-col, 4-col, and empty states', () => {
      expect(compute_editor_grid_template_columns({
        show_raw: true,
        show_screenplay: true,
        show_inspector: true,
        show_visuals: false
      })).toBe('0.85fr 1.05fr 1.15fr');

      expect(compute_editor_grid_template_columns({
        show_raw: true,
        show_screenplay: true,
        show_inspector: true,
        show_visuals: true
      })).toBe('0.85fr 1.05fr 1.15fr 0.95fr');

      expect(compute_editor_grid_template_columns({
        show_raw: false,
        show_screenplay: false,
        show_inspector: false,
        show_visuals: false
      })).toBe('1fr');
    });

    test('build_storyboard_manifest_rows and serialize_storyboard_manifest_to_csv resolve inheritance and escape CSV', () => {
      const {
        build_storyboard_manifest_rows,
        serialize_storyboard_manifest_to_csv
      } = require('../renderer/js/modules/editor_visuals_pure');

      const manifest_rows = build_storyboard_manifest_rows({
        projectName: 'Azad',
        active_chapter_id: 'sc_1',
        chapters: [
          {
            chapter_id: 'sc_1',
            title: 'Opening',
            visuals: {
              location: 'Chiark, terrace',
              image_path: 'C:\\art\\scene1.png',
              visual_cue: 'Warm "dusk" light',
              camera_note: 'Wide'
            },
            scriptSegments: []
          }
        ],
        scriptSegments: [
          { index_position: 0, speaker: 'Narrator', text: 'Dust drifted.', audioPath: 'C:\\a\\0.wav' },
          {
            index_position: 1,
            speaker: 'Gurgeh',
            text: 'Your move.',
            visuals: { camera_note: 'Close-up' }
          }
        ]
      });

      expect(manifest_rows).toHaveLength(2);
      expect(manifest_rows[0].image_source).toBe('scene');
      expect(manifest_rows[1].camera_note).toBe('Close-up');
      expect(manifest_rows[1].camera_note_source).toBe('line');

      const csv_output = serialize_storyboard_manifest_to_csv(manifest_rows);
      expect(csv_output).toContain('"Chiark, terrace"');
      expect(csv_output).toContain('"Warm ""dusk"" light"');
    });
  });

  describe('Narrative Vocalizations & Mastering Upgrades', () => {
    const {
      detect_narrative_vocalization_in_text,
      detect_subject_character_name,
      apply_narrative_vocalizations_to_script
    } = require('../services/narrative_vocalization_service');
    const {
      parse_loudnorm_measurement_json,
      build_second_pass_loudnorm_filter,
      build_ffconcat_demuxer_manifest,
      build_storyboard_ffconcat_manifest
    } = require('../services/audio_mastering_service');
    const { format_screenplay_card_inner_html } = require('../renderer/js/modules/editor_card_templates');

    test('apply_narrative_vocalizations_to_script injects dialogue tags and inserts idempotent standalone beats', () => {
      expect(detect_narrative_vocalization_in_text('She sighed softly.').inline_tag).toBe('[sighs]');
      expect(detect_subject_character_name('Yay Meristinoux laughed.', ['Yay', 'Yay Meristinoux', 'Narrator']))
        .toBe('Yay Meristinoux');

      const initial_script = [
        { index_position: 0, type: 'dialogue', speaker: 'Yay', text: 'Good run though.' },
        { index_position: 1, type: 'narrator', speaker: 'Narrator', text: 'Yay laughed.' },
        { index_position: 2, type: 'narrator', speaker: 'Narrator', text: 'Gurgeh leaned back and sighed.' },
        { index_position: 3, type: 'narrator', speaker: 'Narrator', text: 'Za chuckled.' },
        { index_position: 4, type: 'dialogue', speaker: 'Za', text: 'I mean, really.' }
      ];

      const first_pass = apply_narrative_vocalizations_to_script(initial_script, ['Yay', 'Gurgeh', 'Za']);
      expect(first_pass.dialogue_tags_injected).toBe(2);
      expect(first_pass.standalone_beats_inserted).toBe(1);
      expect(first_pass.updated_segments[0].text).toBe('Good run though. [laughs]');
      expect(first_pass.updated_segments[3]).toMatchObject({
        speaker: 'Gurgeh',
        type: 'dialogue',
        text: '[sighs]',
        is_vocalization_beat: true
      });
      expect(first_pass.updated_segments[5].text).toBe('[chuckles] I mean, really.');

      // Running a second time must be idempotent
      const second_pass = apply_narrative_vocalizations_to_script(first_pass.updated_segments, ['Yay', 'Gurgeh', 'Za']);
      expect(second_pass.dialogue_tags_injected).toBe(0);
      expect(second_pass.standalone_beats_inserted).toBe(0);
    });

    test('mastering two-pass loudnorm and concat-demuxer helpers format cleanly', () => {
      const sample_stderr = 'frame=100\n{\n  "input_i" : "-23.10",\n  "input_tp" : "-4.20",\n  "input_lra" : "6.80",\n  "input_thresh" : "-33.40",\n  "target_offset" : "0.15"\n}\n';
      const parsed_stats = parse_loudnorm_measurement_json(sample_stderr);
      expect(parsed_stats).toEqual({
        input_i: '-23.10',
        input_tp: '-4.20',
        input_lra: '6.80',
        input_thresh: '-33.40',
        target_offset: '0.15'
      });

      const second_pass_filter = build_second_pass_loudnorm_filter(parsed_stats, -19);
      expect(second_pass_filter).toContain('measured_I=-23.10');
      expect(second_pass_filter).toContain('linear=true');
      expect(build_second_pass_loudnorm_filter(null, -19)).toBe('loudnorm=I=-19:TP=-1.5:LRA=11');

      const audio_manifest = build_ffconcat_demuxer_manifest(["C:\\book\\it's_0.wav", 'C:\\book\\1.wav']);
      expect(audio_manifest).toContain("file 'C:/book/it'\\''s_0.wav'");

      const storyboard_manifest = build_storyboard_ffconcat_manifest([
        { image_path: 'C:\\art\\a.png', duration_seconds: 2.5 },
        { image_path: 'C:\\art\\b.png', duration_seconds: 1.25 }
      ]);
      expect(storyboard_manifest).toContain('duration 2.500');
      expect(storyboard_manifest.trim().endsWith("file 'C:/art/b.png'")).toBe(true);
    });

    test('format_screenplay_card_inner_html renders Visual pip only when segment has visual overrides', () => {
      const base_ctx = {
        segment_index_counter: 0,
        voice_mapping_dictionary: { Gurgeh: {} },
        list_of_known_character_names: ['Gurgeh'],
        is_tech_book: false,
        active_script_segment_item: { type: 'dialogue', speaker: 'Gurgeh', text: 'Hello.' }
      };
      expect(format_screenplay_card_inner_html(base_ctx)).not.toContain('open_visuals_column_for_line(0)');

      const overridden_html = format_screenplay_card_inner_html({
        ...base_ctx,
        active_script_segment_item: {
          type: 'dialogue',
          speaker: 'Gurgeh',
          text: 'Hello.',
          visuals: { camera_note: 'Close-up' }
        }
      });
      expect(overridden_html).toContain('open_visuals_column_for_line(0)');
    });

    test('escape_ffmetadata_value, normalize_target_lufs_value, and unnamed vocalization guards hold', () => {
      const {
        escape_ffmetadata_value,
        normalize_target_lufs_value,
        generate_ffmetadata_file_content
      } = require('../services/audio_mastering_service');

      expect(escape_ffmetadata_value('A=B; #1\\2\n3')).toBe('A\\=B\\; \\#1\\\\2\\\n3');
      const ffmetadata = generate_ffmetadata_file_content({
        title: 'Part 1 = Opening',
        author: 'A; Author',
        chapters: [{ title: 'Scene #1', start_seconds: 0, end_seconds: 10 }]
      });
      expect(ffmetadata).toContain('title=Part 1 \\= Opening');
      expect(ffmetadata).toContain('artist=A\\; Author');
      expect(ffmetadata).toContain('title=Scene \\#1');

      expect(normalize_target_lufs_value(NaN)).toBe(-19);
      expect(normalize_target_lufs_value(0)).toBe(-19);
      expect(normalize_target_lufs_value(-50)).toBe(-36);
      expect(normalize_target_lufs_value(-16)).toBe(-16);

      // Long unnamed narrator sentence (> 5 words) must not falsely tag preceding speaker's dialogue
      const unnamed_result = apply_narrative_vocalizations_to_script(
        [
          { index_position: 0, type: 'dialogue', speaker: 'Gurgeh', text: 'I am staying here.' },
          { index_position: 1, type: 'narrator', speaker: 'Narrator', text: 'Somewhere down the dark hallway a stranger laughed loudly.' }
        ],
        ['Gurgeh']
      );
      expect(unnamed_result.dialogue_tags_injected).toBe(0);
      expect(unnamed_result.updated_segments[0].text).toBe('I am staying here.');
    });

    test('apply_pronunciation_lexicon enforces non-word boundaries on punctuation-ended terms', () => {
      const { apply_pronunciation_lexicon } = require('../services/pronunciation_lexicon_service');
      const lexicon_result = apply_pronunciation_lexicon('Dr. Smith visited Dr.Smith and learned C++ today.', [
        { target_word: 'Dr.', replacement: 'Doctor' },
        { target_word: 'C++', replacement: 'C plus plus' }
      ]);
      expect(lexicon_result.transformed_text).toBe('Doctor Smith visited Dr.Smith and learned C plus plus today.');
    });
  });

  describe('Dynamic Architecture Modules (Engine Registry, WS Parser, Visual Chips)', () => {
    test('TTS_ENGINE_REGISTRY resolves overrides, aliases, and clone auto-upgrades consistently', () => {
      const {
        resolve_active_tts_engine_route,
        resolve_tts_engine_family
      } = require('../services/tts_engine_registry');

      expect(resolve_active_tts_engine_route({}, {}).id).toBe('auk_instruct_tts');
      expect(resolve_active_tts_engine_route({}, { anchorFilePath: '/a.wav' }).id).toBe('auk_voice_clone');
      expect(resolve_active_tts_engine_route({}, { workflowType: 'drama3_tts', anchorFilePath: '/a.wav' }).id).toBe('drama3_voice_clone');
      expect(resolve_active_tts_engine_route({ workflowType: 'drama3_tts' }, { anchorFilePath: '/a.wav' }).id).toBe('drama3_tts');
      expect(resolve_active_tts_engine_route({ workflowType: 'drama3' }, { anchorFilePath: '/a.wav' }).id).toBe('drama3_voice_clone');
      expect(resolve_tts_engine_family('drama3_clone')).toBe('drama3');
      expect(resolve_tts_engine_family('qwen_custom')).toBe('qwen');
      expect(resolve_tts_engine_family('auk_clone')).toBe('auk');
    });

    test('comfyui_ws_client builds IPv4 WS URLs and parses ComfyUI event frames cleanly', () => {
      const {
        build_comfyui_websocket_url,
        parse_comfyui_ws_message
      } = require('../services/comfyui_ws_client');

      expect(build_comfyui_websocket_url('http://localhost:8188/', 'cid 1'))
        .toBe('ws://127.0.0.1:8188/ws?clientId=cid%201');
      expect(parse_comfyui_ws_message('not-json', 'p1').event).toBe('ignore');
      expect(parse_comfyui_ws_message(JSON.stringify({ type: 'progress', data: { prompt_id: 'other', value: 1, max: 4 } }), 'p1').event)
        .toBe('ignore');
      expect(parse_comfyui_ws_message(JSON.stringify({ type: 'progress', data: { prompt_id: 'p1', value: 3, max: 12 } }), 'p1'))
        .toEqual({ event: 'progress', prompt_id: 'p1', current_step: 3, total_steps: 12, percent_complete: 25 });
      expect(parse_comfyui_ws_message(JSON.stringify({ type: 'executing', data: { prompt_id: 'p1', node: null } }), 'p1'))
        .toEqual({ event: 'completed', prompt_id: 'p1' });
      expect(parse_comfyui_ws_message(JSON.stringify({ type: 'execution_error', data: { prompt_id: 'p1', exception_message: 'OOM' } }), 'p1'))
        .toEqual({ event: 'error', prompt_id: 'p1', message: 'OOM' });
    });

    test('build_scene_visual_prompt_chips extracts scene-cast visual traits and appends idempotently', () => {
      const {
        build_scene_visual_prompt_chips,
        append_visual_prompt_snippet_idempotently
      } = require('../renderer/js/modules/editor_visuals_pure');

      const chips = build_scene_visual_prompt_chips(
        {
          voiceMapping: {
            Narrator: { physical_appearance: 'should be ignored' },
            Gurgeh: {
              physical_appearance: 'dark-curled hair',
              current_attire: 'charcoal cloak',
              key_objects: ['Azad board piece']
            },
            Unseen: { physical_appearance: 'tall' }
          }
        },
        [{ speaker: 'Narrator' }, { speaker: 'Gurgeh' }]
      );

      expect(chips.map((c) => c.label)).toEqual([
        'Gurgeh: appearance',
        'Gurgeh: attire',
        'Gurgeh: Azad board piece'
      ]);

      const once = append_visual_prompt_snippet_idempotently('Warm dusk light', chips[1].text);
      const twice = append_visual_prompt_snippet_idempotently(once, chips[1].text);
      expect(once).toBe('Warm dusk light, Gurgeh wearing charcoal cloak');
      expect(twice).toBe(once);
    });

    test('llm_json_extractor rescues multiple fences and trailing commas without altering valid JSON', () => {
      const { extract_json_from_llm_response_text } = require('../services/llm_json_extractor');

      const multi_fence_output = 'Example:\n```text\nnot json\n```\nResult:\n```json\n{"cast": [{"name": "Gurgeh",}],}\n```';
      expect(extract_json_from_llm_response_text(multi_fence_output)).toEqual({
        cast: [{ name: 'Gurgeh' }]
      });

      const valid_json = '{"path": "C:\\\\art\\\\scene.png", "ok": true}';
      expect(extract_json_from_llm_response_text(valid_json)).toEqual({
        path: 'C:\\art\\scene.png',
        ok: true
      });
    });

    test('divide_text_into_sliding_overlapping_windows preserves trailing unpunctuated text', () => {
      const { divide_text_into_sliding_overlapping_windows } = require('../services/text_windowing_service');
      const windows = divide_text_into_sliding_overlapping_windows('One two three. Four five six. Seven eight nine', 5, 1);
      expect(windows.join(' ')).toContain('Seven eight nine');
    });

    test('chunk_timeline_into_safe_batches guards against zero or negative batch sizes', () => {
      const { chunk_timeline_into_safe_batches } = require('../services/audio_ffmpeg_service');
      expect(chunk_timeline_into_safe_batches([1, 2, 3], 0)).toHaveLength(1);
      expect(chunk_timeline_into_safe_batches([1, 2, 3], -5)).toHaveLength(1);
      expect(chunk_timeline_into_safe_batches([], 10)).toEqual([]);
    });
  });

});
