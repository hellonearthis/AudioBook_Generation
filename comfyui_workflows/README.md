# ComfyUI Workflows Directory

This directory contains the ComfyUI workflow JSON templates used by the Multi-Speaker AI Audiobook Generator. It includes both **human-readable canvas workflows** (for interactive testing in the ComfyUI Web UI) and **API payloads** (used programmatically by the Electron backend).

For in-depth prompt engineering syntax, parameter guidelines, and CLI examples for all AuK models, see the [AuK Inference Cookbook](AuK%20COOKBOOK.md).

---

## Workflow File Naming Conventions

*   **`[Name].json` (Canvas Format):** Contains full node coordinates, canvas links, visual groups, and layout metadata. Drag-and-drop or load these into the ComfyUI Web UI (`http://127.0.0.1:8188`) to visually inspect node graphs and test parameters.
*   **`[Name]_api.json` (API Format):** Minimal JSON payload containing only node inputs, class types, and execution connections. Dispatched via HTTP POST to `/prompt` by the app's Node.js synthesis worker.

---

## 1. AuK Workflows & Task Directory

| Task # | Task Name | Human-Readable Canvas (`.json`) | App Backend API (`_api.json`) | Description & Parameters |
| :---: | :--- | :--- | :--- | :--- |
| **01** | Instruct-TTS | [`AuK-01-Instruct-TTS.json`](AuK-01-Instruct-TTS.json) | [`AuK-01-Instruct-TTS_api.json`](AuK-01-Instruct-TTS_api.json) | Text-to-speech from descriptive natural-language style prompts |
| **02** | Zero-Shot Voice Clone | [`AuK-02-Voice-Clone.json`](AuK-02-Voice-Clone.json) | [`AuK-02-Voice-Clone_api.json`](AuK-02-Voice-Clone_api.json) | Clones reference audio sample without requiring reference transcripts |
| **03** | Speech Content Editing | [`AuK-03-Speech-Content-Editing.json`](AuK-03-Speech-Content-Editing.json) | [`AuK-03-Speech-Content-Editing_api.json`](AuK-03-Speech-Content-Editing_api.json) | In-place text replacement, insertion, or word removal |
| **04** | Lyric Editing | [`AuK-04-Lyric-Editing.json`](AuK-04-Lyric-Editing.json) | [`AuK-04-Lyric-Editing_api.json`](AuK-04-Lyric-Editing_api.json) | Re-sings lyrics using isolated a cappella vocal inputs |
| **05** | Pitch Editing | [`AuK-05-Pitch-Editing.json`](AuK-05-Pitch-Editing.json) | [`AuK-05-Pitch-Editing_api.json`](AuK-05-Pitch-Editing_api.json) | Discrete semitone shifting (`±1, ±2, ±3` semitones) |
| **06** | Speed Editing | [`AuK-06-Speed-Editing.json`](AuK-06-Speed-Editing.json) | [`AuK-06-Speed-Editing_api.json`](AuK-06-Speed-Editing_api.json) | Speaking rate multiplier (`0.5x, 0.75x, 1.25x, 1.5x, 2.0x`) |
| **07** | Volume Editing | [`AuK-07-Volume-Editing.json`](AuK-07-Volume-Editing.json) | [`AuK-07-Volume-Editing_api.json`](AuK-07-Volume-Editing_api.json) | Discrete decibel adjustments (`±5, ±10, ±15` dB) |
| **08** | Emotion Editing | [`AuK-08-Emotion-Editing.json`](AuK-08-Emotion-Editing.json) | [`AuK-08-Emotion-Editing_api.json`](AuK-08-Emotion-Editing_api.json) | Emotional morphing (`happy`, `sad`, `angry`, `fearful`, `excited`) |
| **09** | Timbre Editing | [`AuK-09-Timbre-Editing.json`](AuK-09-Timbre-Editing.json) | [`AuK-09-Timbre-Editing_api.json`](AuK-09-Timbre-Editing_api.json) | Alters vocal texture from text description (e.g. raspy, breathy) |
| **10** | De-accent | [`AuK-10-De-accent.json`](AuK-10-De-accent.json) | [`AuK-10-De-accent_api.json`](AuK-10-De-accent_api.json) | Softens regional accents toward standard neutral delivery |
| **11** | Nonverbal Sound Editing | [`AuK-11-Nonverbal-Sound-Editing.json`](AuK-11-Nonverbal-Sound-Editing.json) | [`AuK-11-Nonverbal-Sound-Editing_api.json`](AuK-11-Nonverbal-Sound-Editing_api.json) | Inserts or removes sighs, chuckles, coughs, and gasps |
| **12** | Whisper Conversion | [`AuK-12-Whisper-Conversion.json`](AuK-12-Whisper-Conversion.json) | [`AuK-12-Whisper-Conversion_api.json`](AuK-12-Whisper-Conversion_api.json) | Transforms spoken voice into intimate whisper, or vice-versa |
| **13** | Speech Enhancement | [`AuK-13-Speech-Enhancement.json`](AuK-13-Speech-Enhancement.json) | [`AuK-13-Speech-Enhancement_api.json`](AuK-13-Speech-Enhancement_api.json) | Removes room reverb and background noise, boosts presence |
| **14** | Audio Quality Restoration | [`AuK-14-Audio-Quality-Restoration.json`](AuK-14-Audio-Quality-Restoration.json) | [`AuK-14-Audio-Quality-Restoration_api.json`](AuK-14-Audio-Quality-Restoration_api.json) | Repairs clipping, muffled bandpass, and telephone artifacts |
| **15** | Speaker Separation | [`AuK-15-Speaker-Separation.json`](AuK-15-Speaker-Separation.json) | [`AuK-15-Speaker-Separation_api.json`](AuK-15-Speaker-Separation_api.json) | Separates overlapping voices by turn order (1st, 2nd) |
| **16** | Music / Vocal Separation | [`AuK-16-Music-Vocal-Separation.json`](AuK-16-Music-Vocal-Separation.json) | [`AuK-16-Music-Vocal-Separation_api.json`](AuK-16-Music-Vocal-Separation_api.json) | Extracts singing or speech from background music |
| **17** | Target Speaker Extraction | [`AuK-17-Target-Speaker-Extraction.json`](AuK-17-Target-Speaker-Extraction.json) | [`AuK-17-Target-Speaker-Extraction_api.json`](AuK-17-Target-Speaker-Extraction_api.json) | Isolates a specific speaker based on a spoken anchor phrase |

---

## 2. Qwen3-TTS Workflows

| Task | Human-Readable Canvas (`.json`) | App Backend API (`_api.json`) | Description |
| :--- | :--- | :--- | :--- |
| **Voice Design** | [`Qwen3-tts-DesignVoice.json`](Qwen3-tts-DesignVoice.json) | [`Qwen3-tts-DesignVoice_API.json`](Qwen3-tts-DesignVoice_API.json) | Creates new character vocal cord profiles from natural-language descriptions |
| **Load Custom Voice** | [`QWEN3-TTS-loadCustomVoice.json`](QWEN3-TTS-loadCustomVoice.json) | [`QWEN3-TTS-loadCustomVoice_api.json`](QWEN3-TTS-loadCustomVoice_api.json) | Clones master vocal anchors with new line text and emotion prompts |
| **Save Custom Voice** | [`QWEN3-TTS-saveCustomVoice.json`](QWEN3-TTS-saveCustomVoice.json) | [`QWEN3-TTS-saveCustomVoice_api.json`](QWEN3-TTS-saveCustomVoice_api.json) | Persists newly designed voices into ComfyUI's preset storage directory |

---

## 3. Drama 3 Workflows (Zero-Shot Clone & Text-to-Speech)

Drama 3 is a Mixture-of-Experts (MoE) neural speech synthesizer capable of high-fidelity zero-shot voice cloning and rich theatrical acting with native paralinguistic tag understanding.

| Task | Human-Readable Canvas (`.json`) | App Backend API (`_api.json`) | Description |
| :--- | :--- | :--- | :--- |
| **Drama 3 Voice Clone** | Visual node graph in ComfyUI | [`drama3_voice_clone_api.json`](drama3_voice_clone_api.json) | Zero-shot voice clone with automatic Qwen3-ASR transcription of reference audio |
| **Drama 3 Text-to-Speech** | Visual node graph in ComfyUI | [`drama3_text_to_speech_api.json`](drama3_text_to_speech_api.json) | Direct speech synthesis from text and seed without requiring reference audio |

### Detailed Node Architecture Walkthrough (Voice Clone)

```
                    ┌────────────────────────────────────────┐
                    │      Node 4: LoadAudio (Reference)     │
                    └───────────────────┬────────────────────┘
                                        │
                         ┌──────────────┴──────────────┐
                         ▼                             ▼
         ┌───────────────────────────────┐     ┌───────────────────────────────────┐
         │ Node 10: Qwen3ASRTranscribe   │     │    Node 3: Drama3CodecLoader      │
         │ (uses Node 9: Qwen3ASRLoader) │     │    (drama3_codec.safetensors)     │
         └───────────────┬───────────────┘     └─────────────────┬─────────────────┘
                         │                                       │
                         └──────────────┬────────────────────────┘
                                        ▼
                        ┌────────────────────────────────┐
                        │    Node 5: Drama3EncodeVoice   │
                        │    (Compiles voice0 latent)    │
                        └───────────────┬────────────────┘
                                        │
     ┌────────────────────────────┐     │
     │  Node 2: Drama3Loader      │     │
     │ (drama3_fp8experts_bf16)   │     │
     └──────────────┬─────────────┘     │
                    └───────────┬───────┘
                                ▼
                ┌────────────────────────────────┐
                │   Node 6: Drama3Generate       │
                │   - Target dialogue text       │
                │   - Seed, temperature, top-p   │
                │   - Expressive tags ([sighs])  │
                └───────────────┬────────────────┘
                                ▼
                ┌────────────────────────────────┐
                │   Node 7: Drama3Decode         │
                │   - Shorten long pauses        │
                │   - 44.1/48kHz waveform rebuild│
                └───────────────┬────────────────┘
                                ▼
                ┌────────────────────────────────┐
                │   Node 8: SaveAudio            │
                │   - take/line_X_take_Y.wav     │
                └────────────────────────────────┘
```

1. **Node `4` (`LoadAudio`)**: Reads the staged reference audio clip (`.wav`, `.mp3`, `.flac`) from ComfyUI's `input/` folder.
2. **Nodes `9` & `10` (`Qwen3ASRLoader` & `Qwen3ASRTranscribe`)**: Uses `qwen3_asr_1.7b_bf16.safetensors` to transcribe the reference audio into text with zero human intervention. This acoustic-to-phonetic alignment allows Drama 3 to map speech sounds accurately to words.
3. **Node `3` (`Drama3CodecLoader`)**: Loads `drama3_codec.safetensors` for discrete speech token encoding and decoding.
4. **Node `5` (`Drama3EncodeVoice`)**: Combines the audio waveform, the transcribed text, and the neural codec into a compact `voice0` latent embedding.
5. **Node `2` (`Drama3Loader`)**: Loads `drama3_fp8experts_bf16.safetensors` with `experts: "in RAM"` for minimal GPU VRAM consumption while keeping MoE routing fast.
6. **Node `6` (`Drama3Generate`)**: The core MoE transformer that generates speech tokens conditioned on the `voice0` latent, target dialogue, random seed, and sampling temperature.
7. **Node `7` (`Drama3Decode`)**: Decodes speech codes back into high-fidelity PCM audio with `shorten_long_pauses: true` to prevent dead space between sentences.
8. **Node `8` (`SaveAudio`)**: Writes the finalized audio take to the project's `takes/` subfolder.

### Native Expressive Acoustic Cues in Text

Unlike models that require separate secondary emotion prompts, Drama 3 natively recognizes bracketed nonverbal vocal tags embedded directly in the spoken text string:
* `[laughs]` or `[giggles]`: Injects natural laughter or chuckle into the phrase.
* `[sighs]`: Prepends or inserts an audible respiratory sigh.
* `[whispers]`: Drops vocal cords into a quiet, breathy register.
* `[yawns]`: Stretches vowels with tired acoustic resonance.
* `[screams]` or `[gasps]`: Injects sudden vocal tension and sharp respiratory intake.

*Example:*
```text
"Hello there! [laughs] I certainly didn't expect to see you here today. [sighs] It has been a rather exhausting morning."
```

### Automatic Memory Management & Expert Cache Eviction

Drama 3 maintains an in-memory expert cache during inference (~902 experts / ~2.6 GiB). Over successive generations or when alternating between AuK and Drama 3, this cache can fragment VRAM:
* **Model Family Swap Eviction**: The application tracks active workflow families (`"drama3"`, `"auk"`, `"qwen"`). Whenever the queue switches engines, it automatically dispatches `POST /free` with `{"unload_models": true, "free_memory": true}` to ensure clean VRAM handoff.
* **Batch Run Threshold Cleanup**: Every 5 consecutive Drama 3 generations (`DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD = 5`), the background queue issues an automated memory flush to purge expert cache buildup.

---

## 4. Performance Directorial Prompts for AuK (`AuK-01` & `AuK-02`)

AuK accepts an explicit **Secondary Prompt** (instruction text) alongside the primary dialogue text and reference audio. To capture theatrical subtext, the app's performance direction compiler automatically synthesizes multi-dimensional acting directives into the secondary prompt:

*   **Default System — Paralinguistic Cues in Natural Language**: When script lines contain inline vocal tags like `[laughs]`, `[sighs]`, `[whispers]`, `[giggles]`, `[yawns]`, `[screams]`, `[gasps]`, or `[coughs]`, the default system automatically:
    1. Sanitizes the primary dialogue string (stripping brackets and tokens so AuK never pronounces tags or glitches).
    2. Translates the cues into natural language acting descriptors (e.g. `laughing with an amused chuckle`, `taking a heavy, audible sigh`, `in a hushed, breathy whisper`).
    3. Injects them directly into the secondary directorial instruction at the generation stage.
*   **Subtext Shading**: Formats surface reading shaded by underlying emotion (e.g. `Surface delivery is steady (calm), with underlying suppressed furious subtext (seething, venomous fury)`).
*   **Acoustic Proximity**: Directs vocal projection based on addressee and distance (`intimate` [close whisper with breathiness], `conversational`, `projected` [across distance / shouting]).
*   **Word-Level Stress**: Instructs targeted emphasis for 0–2 critical words (`emphasizing the word(s) 'you'`).
*   **Physical State**: Injects bodily state modifiers (`Physical state: tired, breathless`).
*   **Human Director Notes**: Directly embeds editorial notes (`[Director: quieter, she is holding back tears]`).

> **Prompt vs. Assembly Boundary**: Never include silence or pause instructions in AuK prompts (e.g. *"pause for 1.2 seconds"*), as neural TTS models will hallucinate trailing static or clip audio. Exact millisecond pauses and interruption cuts are handled deterministically in the downstream Assembly stage (`services/audio_mastering_service.js`).

---

## How to Test in ComfyUI

1. Start ComfyUI (e.g. `C:\cui\goLow.ps1`).
2. Open `http://127.0.0.1:8188` in your browser.
3. Drag any **canvas file** (without `_api` suffix) directly onto the browser window.
4. Verify node connections, check model paths in loaders, and click **Queue Prompt** to run a manual generation.
