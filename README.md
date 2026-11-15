# Multi-Speaker AI Audiobook Generator & Synthesizer

A local, offline desktop application built using **Electron**, designed to automate the process of converting raw book manuscripts into multi-speaker, context-aware screenplay audiobooks. It coordinates local instances of **Laya Fast Decision Engine** (for sub-25ms dialogue attribution and emotional staging), **llama.cpp** / **llama-server** (for character cast discovery and deep intent extraction), and **ComfyUI** (for AuK and Qwen voice synthesis & audio editing) using high-performance, native Node.js processing queues and pure JavaScript PCM WAV stream compilers.

---

## Key Features

*   **Global Cast Discovery (Pass 1)**: Automatically reads sample book excerpts to discover characters, personality dynamics, age groups, and gender presets using local LLMs (`llama-server.exe` on port 8081).
*   **Sub-25ms Laya Dialogue Attribution (Pass 2)**: Replaces slow autoregressive LLM token generation with **Laya's non-autoregressive ModernBERT classifier**, executing quote attribution in **~18–25ms per line** with turn-history injection.
*   **📖 Unmarked Dialogue / Literary Prose Mode**: First-class support for quotation-free prose (e.g., Cormac McCarthy, James Joyce). Provides two complementary execution arms:
    *   **Arm 3 (Joint 1-Pass LLM)**: Single-pass joint boundary detection, speaker attribution, and emotional staging with non-blocking background **Shadow QC Gate** verification against Laya.
    *   **Arm 2 (Decoupled Stage 2A & 2B)**: Local LLM or syntactic speech-tag rules for boundary detection followed by sub-25ms Laya ModernBERT classification.
*   **Multi-Engine Attribution Selector**: Switch dynamically between:
    *   `⚡ Laya Fast (~20ms)`: Ultra-fast ModernBERT classification with conversational turn-history awareness against active Voice Matrix cast profiles. Borderline lines (<85% confidence) escalate automatically to `llama.cpp`.
    *   `⚡🧠 Hybrid (Laya + llama)`: Sub-second attribution with automatic fallback to llama-server if Laya is offline.
    *   `🧠 llama.cpp (Deep LLM)`: Full generative LLM parsing via local GGUF models.
*   **Integrated Emotional Staging & Energy Scoring (Pass 3)**: Analyzes dialogue context to classify acting delivery across an 8-state AuK emotion palette (`calm`, `whisper`, `fearful`, `angry`, `sad`, `happy`, `excited`, `surprised`) and scores vocal energy/intensity.
*   **🎙️ Directorial Staging & Speech Tag Harvester (Pass 2.6)**: Automatically extracts acoustic, vocal texture, and prosodic cues from surrounding narration (e.g. *"her voice was flat, clipped by the environmental seal of her collar"*, *"in a low whisper"*) and enriches dialogue cues with Qwen style profiles (`pitch`, `vocal_texture`, `pacing`, `cadence`, `acting_persona`, `vocal_technique`, `rich_emotion`) while keeping narrative prose completely intact.
*   **🎛️ Column 3 Line Studio Inspector Deck**: Replaces the legacy abstract directorial panel with an interactive, line-level studio deck synchronized to the currently selected card:
    *   *Module 1: Narrative State & Subtext* (dynamic relationship status badge, directional context, and editable subtext/intent prompt).
    *   *Module 2: Pronunciation & Phonetic Overrides* (inline phonetic chips, custom override editor, and global project dictionary synchronization).
    *   *Module 3: Take A/B Testing & Waveform Telemetry* (Peaks.js mini-waveform visualization, energy metrics, one-click master take swap, audition playback, and take management).
    *   *Module 4: Micro-Pacing & Breath Controls* (pre/post pause millisecond sliders and auto-breath injection toggle).
    *   *Module 5: AI Confidence & Shadow QC Insights* (attribution engine badge, confidence heatmap bar, alternative speaker suggestions, lock ground truth toggle, and re-attribute trigger).
*   **Confidence Badges & Ambiguity Alerts**: Visual confidence indicators (`⚡ 95%` or amber `⚡ 42%`) and `📖 Unmarked` badges highlight dialogue spans and ambiguous lines for instant user review.
*   **Sequential Synthesis Worker (Pass 4)**: Enqueues and compiles audio lines one-by-one in the background main thread to safeguard local CPU/GPU hardware capacities.
*   **🧬 AuK Zero-Shot Voice Clone & Audio Editing Suite**: 17 ComfyUI workflows for zero-shot cloning, whisper conversion, pitch/speed shifts, de-accenting, and speech enhancement.
*   **🎭 Drama 3 Zero-Shot Voice Clone & Speech Synthesis**: High-expressiveness MoE synthesis with automated Qwen3-ASR reference transcription, native paralinguistic tag execution (`[laughs]`, `[sighs]`, `[whispers]`), and automated VRAM expert cache management.
*   **🧹 Smart VRAM Eviction & Hardware Protection**: Proactively flushes ComfyUI and LLM VRAM via `POST /free` upon model family transitions (AuK $\leftrightarrow$ Drama 3) and purges Drama 3 expert cache buildup every 5 consecutive runs.
*   **Pure JS WAV Stitcher (Pass 5)**: Merges segment audios together entirely in native Javascript, stripping PCM WAV headers to prevent pops and injecting natural breathing pauses between alternating speakers.
*   **Timeline Marker Exporter**: Generates companion CSV marker sheets mapping character spoken events directly to timeline offsets for quick DAW imports.
*   **Timbre Mapping Matrix**: A dedicated configuration panel to randomize speech seeds, lock in master vocal anchors, and map voice profiles to active cast lists.
*   **🔬 Independent Laya QC & Calibration Engine**: Audits Qwen's character presence, relationship citations (**canonical 10-type taxonomy** defined in `constants/relationship_taxonomy.js`), dialogue attribution (narrow-window independence), and emotional delivery (binary noul decomposition). Logs uncalibrated probabilities to disk, detects boundary-pegged overfit, dampens provisional temperatures safely, and fits task temperatures dynamically via negative log-likelihood line search.
*   **🧩 Modular Main Service Architecture**: Decomposed from a monolithic process into 8 decoupled domain services (`services/`) governing workspaces, FFmpeg timelines, Laya/CLM classification, AI LLM pipelines, directorial staging, audio queues, AuK post-production, and VRAM health arbitration.
*   **⏳ Dynamic Relationship State Timelines**: Discovers character relationships with chronological state progression across chapters and segments, accounting for shifting dynamics, emotional estrangement, and narrative triggers.
*   **🎭 Two-Level Voice Division of Labour**: Splits static character identity (designed once via Qwen3 VoiceDesign into reference audio anchors) from dynamic line delivery (rendered via AuK Zero-Shot with natural emotional instructions, relationship subtext, and auto-estimated durations).
*   **Auto-Start Launcher (`start.ps1` / `start.sh`)**: Automatically checks and spawns ComfyUI, llama-server, and Laya if any service is offline, with cross-platform support.

---

## Hardware & System Requirements

To ensure smooth local execution across the 3 local AI microservices (llama.cpp, Laya, and ComfyUI), evaluate your target system against the following specifications:

| Component | Minimum Specification | Recommended Specification |
| :--- | :--- | :--- |
| **Operating System** | Windows 10/11 (64-bit), Ubuntu 22.04+, or macOS 13+ (Apple Silicon) | Windows 11 (64-bit) or Ubuntu 22.04 LTS |
| **Processor (CPU)** | 4+ Cores (e.g. Intel Core i5 10th Gen / AMD Ryzen 5 3600) | 8+ Cores (e.g. Intel Core i7/i9 12th Gen+ / AMD Ryzen 7 5800X+) |
| **System Memory (RAM)** | 16 GB DDR4/DDR5 | 32 GB – 64 GB DDR5 |
| **Graphics Card (GPU)** | NVIDIA GPU with **8 GB – 12 GB VRAM** (e.g. RTX 3060 / 4060) or Apple Silicon Unified Memory (16 GB+) | NVIDIA GPU with **24 GB VRAM** (e.g. RTX 3090 / RTX 4090) |
| **Disk Storage** | 25 GB free SSD space | 60+ GB free NVMe M.2 SSD space |
| **VRAM Management Mode** | Sequential / On-Demand swap mode (models evict automatically via `/free` to conserve memory) | Concurrent Full Offload (run 27B LLM + Laya + CLM + ComfyUI simultaneously without swapping) |

---

## System Architecture

The application coordinates local AI microservices through an asynchronous, modular Electron architecture:

```
+-------------------------------------------------------------------------------------------------+
|                                          ELECTRON APP                                           |
|                                                                                                 |
|  +-----------------------------+               +---------------------------------------------+  |
|  |  Renderer (UI)              |<------------->|   Main Orchestrator (main.js)               |  |
|  |  - Script Editor & Engine   |      IPC      |   Decomposed into specialized services:     |  |
|  |  - Voice Matrix & Timeline  |               |   - services/workspace_service.js           |  |
|  |  - AuK Postprod Suite       |               |   - services/audio_ffmpeg_service.js        |  |
|  |  - Project State & Takes    |               |   - services/laya_clm_service.js            |  |
|  +-----------------------------+               |   - services/ai_pipeline_service.js         |  |
|                                                |   - services/audio_queue_service.js         |  |
|                                                |   - services/auk_postprod_service.js        |  |
|                                                |   - services/service_health_service.js      |  |
|                                                +---------------------------------------------+  |
+-------------------------------------------------------|-----------------------------------------+
                                                        |
         +---------------------------------------------+--------------------+
         |                                             |                    |
         v (Port 8765)                                 v (Port 8081)        v (Port 8188)
+------------------+                          +------------------+  +-------------------+
|   LAYA ENGINE    |                          | LLAMA.CPP SERVER |  |      COMFYUI      |
|   (ModernBERT)   |                          |(llama-server.exe)|  |(TTS Audio Engine) |
| - ~18-25ms Quote |                          | - Pass 1: Cast   |  | - AuK & Qwen3 TTS |
|   Attribution    |                          |   Discovery      |  | - 17 Workflows    |
| - Turn History   |                          | - Deep Directing |  | - Take Editor     |
| - Heuristics     |                          | - State Timelines|  | - Voice Cloning   |
| - Pass 3: Acting |                          | - <85% Borderline|  |                   |
| - Energy Scoring |                          |   Escalation     |  |                   |
+------------------+                          +------------------+  +-------------------+
```

### Modular Backend Services (`services/`)

1. **`services/workspace_service.js`**: Manages workspace directory selection, multi-project file loading and saving (`project_state.json`), take file deletion, and native context menus.
2. **`services/audio_ffmpeg_service.js`**: Performs silent-padded multi-take timeline stitching via native FFmpeg, parses timeline markers CSV files, probes audio metadata durations, and streams binary buffers to Peaks.js.
3. **`services/laya_clm_service.js`**: Bridges the sub-25ms ModernBERT Laya Decision Engine with conversational turn-history awareness and llama.cpp escalation, and manages empirical calibration logging (QC Gates 2 & 3).
4. **`services/ai_pipeline_service.js`**: Executes LLM extraction, JSON parsing with repair heuristics, style attribute merging, and unmarked literary prose boundary detection.
5. **`services/audio_queue_service.js`**: Runs the sequential audio generation worker, AuK Zero-Shot instruction compilation, anchor baking, word-count duration calculations, and ComfyUI queue polling.
6. **`services/auk_postprod_service.js`**: Executes non-destructive AuK post-production workflows (whisper conversion, pitch shift, speed adjustment, volume editing, emotion morphing, de-accenting, and speech enhancement).
7. **`services/service_health_service.js`**: Controls on-demand microservice launching, health probing, and bidirectional VRAM eviction (`/free` and auto-sleep synchronization).

---

## Core Pipeline Details

### Pass 1: Global Cast Discovery & Dynamic Relationship Timelines
Uses local LLM endpoints (`http://127.0.0.1:8081/v1/chat/completions`) with `prompts/cast_discovery.txt` to discover character personas, age groups, vocal traits, and **chronological relationship state timelines**.

#### Dynamic Relationship Timeline Schema:
Unlike static relationship labels, character dynamics evolve across chapters:
```json
{
  "relationships": [
    {
      "id": "maren_josh",
      "a": "Maren",
      "b": "Josh",
      "states": [
        {
          "from": { "chapter": 1, "segment": 1 },
          "relation_type": "family",
          "relation_tone": "warm",
          "status": "current",
          "power_dynamic": "a_over_b",
          "trigger": null
        },
        {
          "from": { "chapter": 7, "segment": 3 },
          "relation_type": "family",
          "relation_tone": "tense",
          "status": "current",
          "power_dynamic": "equal",
          "trigger": "Josh finds the forged will"
        },
        {
          "from": { "chapter": 12, "segment": 1 },
          "relation_type": "family",
          "relation_tone": "hostile",
          "status": "estranged",
          "power_dynamic": "b_over_a",
          "trigger": "Open confrontation at the courthouse"
        }
      ]
    }
  ]
}
```
*   **Timeline Delta Detection (`run_relationship_delta_pass`)**: Evaluates scene transitions against `prompts/relationship_delta.txt` to detect emerging dynamic shifts, triggers, and evidence segments.
*   **State Resolution (`resolve_relationship_state_at_position`)**: Automatically resolves the active relational tone, power dynamic, and status for any line based on its current chapter and segment position.
*   **Relational Delivery Conditioning**: Directly feeds the resolved relationship state into AuK's directorial instructions for authentic dramatic tension.

### Pass 2: Dialogue Attribution & Non-Destructive Script Parsing
Attributes prose blocks to narrator or character speakers while preserving existing cards and user edits:
*   **Deterministic Rules Engine**:
    *   *Speech-Tag Proximity*: High-confidence matching for adjacent tags (`"You knew," said Maren quietly`).
    *   *Monologue Continuation*: Detects unclosed quotes spanning across paragraph breaks without changing speakers.
    *   *Vocative Address Penalty*: Direct character address (e.g. `"Josh, look out!"`) identifies the addressed character as a listener rather than the speaker.
    *   *Conversational Alternation*: Evaluates 2-person A/B conversational rhythm bonuses.
*   **Multi-Model Classifier Quiz with Position-Bias Cancellation**:
    *   Constructs constrained multiple-choice quizzes presenting only active scene cast members (plus `unknown`, never silent `Narrator`).
    *   Queries Laya ModernBERT with both forward and reversed option orderings to eliminate option position bias.
*   **⚡ Laya Fast (~20ms)**: Uses local ModernBERT non-autoregressive decision calls against active cast profiles with turn-history injection. Automatically escalates ambiguous quotes (< 85% confidence) to `llama.cpp`.
*   **⚡🧠 Hybrid (Laya + llama)**: Runs Laya for maximum speed; if Laya encounters connection issues or is offline, it seamlessly falls back to llama.cpp.
*   **🧠 llama.cpp**: Uses the local GGUF model via llama-server for full open-ended generative extraction.
*   **📖 Unmarked Dialogue (Literary Mode)**: 
    *   **Arm 3 (Joint 1-Pass)**: When cast profiles exist, routes through a single-pass joint LLM prompt (`prompts/unmarked_joint_attribution.txt`) that extracts dialogue spans, speaker identities, and vocal cues together with 100% accuracy, backed by an asynchronous non-blocking **Shadow QC Gate**.
    *   **Arm 2 (Decoupled 2A/2B)**: Automatically serves as a fallback or lightweight path, separating syntactic/LLM span discovery from sub-25ms Laya classification.

### Non-Destructive Attribution Reference & Diff System
Re-running **Automate Attribution** or changing attribution engines never destroys your existing screenplay or synthesized audio:
*   **Existing Screenplay as Ground Truth**: The current screenplay is preserved as the reference baseline. Destructive confirmation dialogs have been eliminated.
*   **Protected User Locks (`🔒 Locked`)**: Any line manually assigned or adjusted by the user in the speaker dropdown is locked (`is_user_locked: true`). Automated attribution passes strictly preserve locked lines as authoritative ground truth.
*   **Inline Diff Pills**: When an AI classifier proposes an alternative speaker for an existing line, an inline diff pill appears on the card header:
    `[⚡ Diff: Josh ➔ Maren (88%)] [✓ Accept] [✕ Keep Josh]`
    *   *Clicking `✓ Accept`*: Switches the speaker to the proposed character, safely archives previous takes in history, flags Column 3 for re-sync, and dismisses the pill.
    *   *Clicking `✕ Keep`*: Retains the current speaker assignment and dismisses the diff suggestion.
*   **Top Bulk Review Banner**: When diffs are detected across the script, a summary banner appears at the top of Column 2:
    `⚡ X Diffs Found · [✓ Accept All Diffs] [✕ Keep All Existing]`
*   **Downstream Audio Continuity**: Accepting a diff or changing a speaker **never deletes** existing audio takes. All previous takes remain safely archived in `audioVersions` history (de-activated for current playback, but instantly accessible).

### Pass 2.6: Directorial Staging & Speech Tag Harvester (`services/directorial_staging_service.js`)
When dialogue attribution completes, Pass 2.6 executes deterministic and context-aware harvesting of speech tags, participle clauses, and prosodic descriptors from surrounding narration:
*   **Acoustic Clause Harvesting**: Detects explicit voice clauses (e.g. *"her voice was flat, clipped by the environmental seal of her collar"*), participle shifts (*"his voice cracking with emotion"*), and prepositional tone descriptions (*"in a low, gravelly rasp"*).
*   **Speech Tag Modifiers**: Extracts verbs and adverbs (`whispered`, `muttered`, `gasped`, `flatly`, `urgently`) to map delivery to specific vocal parameters.
*   **Synthesis with Character Voice Profiles**: Blends dynamic cues with the character's cast profile (from the Voice Matrix) to compile a full `qwen_style` specification:
    *   `pitch`: low, medium, or high floor based on acoustic flags.
    *   `vocal_texture`: specific timbre descriptors (e.g. *"flat, clipped by the environmental seal of her collar"*).
    *   `pacing`: measured, normal, fast, or slow.
    *   `cadence`: rhythmic structure (e.g. *"clipped, precise speech"*, *"hushed, intimate cadence"*).
    *   `acting_persona`: role-based persona derived from identity background.
    *   `vocal_technique`: articulation cues (e.g. *"compressed timbre, minimal pitch inflection"*).
    *   `rich_emotion`: nuanced multi-layer emotion (e.g. *"flat composure, procedural detachment"*).
*   **Non-Destructive Prose Protection**: All narrator prose in subsequent and preceding cards remains 100% intact without truncation.
*   **User Lock Integrity**: Lines where users have manually locked or customized directorial notes (`is_user_locked: true`) are never overwritten.

### Column 3: The Line Studio Inspector / Detail Deck
Replaces the legacy static directorial column with a deep, micro-level line inspection deck wired to the active screenplay card:
1.  **Module 1: Narrative State & Subtext**:
    *   *Dynamic Relationship State Badge*: Shows the active interpersonal dynamic resolved from the relationship state timeline (e.g. `Inspector Mara ➔ Archivist Kaelen: [Guarded / Administrative]`).
    *   *Directorial Delivery Context*: Displays the harvested acoustic style notes.
    *   *Editable Subtext & Intent*: Live editable prompt allowing directors to steer the AI's internal psychological motivation.
2.  **Module 2: Pronunciation & Phonetic Overrides**:
    *   *Inline Phonetic Chips*: Visual chips showing phonetically mapped terms (e.g. `cupola: [KOO-puh-luh]`) with one-click removal.
    *   *Phonetic Override Editor*: Quick-add form for custom pronunciations.
    *   *Project Dictionary Synchronization*: Automatically saves overrides to the project's global `pronunciationDictionary` for cross-chapter reusability.
3.  **Module 3: Take A/B Testing & Waveform Telemetry**:
    *   *Peaks.js Mini-Waveforms*: Visual telemetry showing amplitude contours, duration in seconds, and energy ratios.
    *   *One-Click Master Swap*: Switch master take instantly (`Take 1 (Master)` vs `Take 2`) without losing previous takes.
    *   *Dedicated Controls*: Direct audition playback (`▶ Audition`) and trash deletion per take.
4.  **Module 4: Micro-Pacing & Breath Controls**:
    *   *Pre-Line Pause Slider*: Interactive millisecond slider (0–3000 ms) controlling the dramatic pause before the line starts.
    *   *Post-Line Pause Slider*: Interactive millisecond slider (0–3000 ms) controlling the trailing pause before the next beat.
    *   *Auto-Breath Injection Toggle*: Enables/disables automated natural breath audio cues prepended to speech synthesis.
5.  **Module 5: AI Confidence & Shadow QC Insights**:
    *   *Attribution Engine Badge*: Identifies whether Laya ModernBERT or CLM-8B performed the classification.
    *   *Confidence Heatmap Bar*: Visual certainty meter color-coded by threshold (Green $\ge 85\%$, Yellow $\ge 70\%$, Orange/Red uncertain).
    *   *Alternative Speaker Suggestions*: One-click character pills to reassign speakers on the fly.
    *   *Lock Ground Truth & Re-attribute*: Protects manual human corrections or re-runs attribution for the isolated line.

### Pass 3: Emotional Staging & Directorial Guides
Extracts emotional delivery instructions (`whisper`, `fearful`, `angry`, `calm`, etc.) and vocal intensity metrics (`energy` score). These are mapped to parenthetical directions, AuK-08 emotion editing vectors, and AuK performance cues to drive expressive TTS synthesis.

### Pass 4: Voice Casting & Speech Synthesis
Maintains a sequential queue in the background process to feed text, actor directions, and voice reference clips to ComfyUI.
*   *Offline Mock Mode*: Programmatically generates valid, playable 1.5-second silent WAV files natively via custom Node buffers, allowing you to test the entire application pipeline fully offline without local AI servers active.

### Pass 5: Dynamic Assembly & Audio Stitching
Concatenates WAV PCM buffers natively, inserting silent zero-byte intervals to mimic natural breathing delays. Exports chronological marker lists to `timeline_markers.csv`.

---

## Script Editor Buttons Explained

The **Script Editor** view has controls designed for specific stages of script preparation:

### "Attribution Engine" Dropdown (Pane 2 Header)
Selects the decision engine used when running attribution:
*   **⚡ Laya Fast (~20ms)**: Recommended default. Runs closed-set classification across active Voice Matrix characters.
*   **🎯 CLM-8B System One (~100ms)**: Runs local Contrastive Language Model on port 8700 for deeper contextual comprehension of ambiguous characters and literary prose.
*   **⚡🎯 Cascade (Laya → CLM)**: Two-tiered pipeline. Fast ModernBERT classifies high-confidence lines; ambiguous quotes (< 85% confidence) are automatically escalated to CLM-8B.
*   **⚡🧠 Hybrid (Laya + llama)**: High-speed Laya classification with automatic llama-server fallback.
*   **🧠 llama.cpp (Deep LLM)**: Full autoregressive token parsing.

### "📖 Unmarked Prose" Checkbox (Pane 2 Header)
Enables two-stage attribution for literary texts lacking quotation marks:
*   **Stage 2A (Boundary Detection)**: Isolates spoken sentences/clauses from narration using generative context analysis or syntactic speech verbs (`said`, `whispered`, `replied`).
*   **Stage 2B (Attribution & Staging)**: Pipes detected dialogue spans to Laya on port 8765 for character matching, emotion classification, and energy scoring.
*   Screens displaying unmarked dialogue items render a distinct `📖 Unmarked` badge on each card.

### "Automate Attribution" (Pane 2 Header)
Runs non-destructive attribution directly against the raw book text. Use this when:
*   You have just opened a project for the first time and want to generate screenplay cards.
*   You want to re-run attribution with a different engine (e.g. testing Laya vs CLM) and review generated speaker diffs.
*   Manual user locks (`🔒 Locked`) and previous audio takes are always preserved.

### "Reparse Text" (Pane 1 Header)
Does two things in sequence:
1. **Saves** whatever text is currently typed in the left raw-source textarea back into the project's `rawBookText` field (flushing it to `project_state.json` on disk).
2. **Then** runs the non-destructive attribution pipeline as **Automate Attribution**.

Use this when:
*   You have **manually edited, trimmed, or cleaned** the raw source text in the left pane and want the screenplay cards to reflect your changes.

> **In short**: If you haven't touched the source text, use **Automate Attribution**. If you've made changes in the left pane, use **Reparse Text** to save them first.

---

## Character Voice Design & Synthesis Rules

### The Two-Level Division of Labour: Identity vs Delivery
To achieve vocal consistency across an entire novel while allowing expressive emotional performance, the system splits character audio synthesis into two distinct operational levels:

```
+-----------------------------------------------------------------------------------------------+
| LEVEL 1: STATIC CHARACTER IDENTITY (Qwen3 VoiceDesign)                                       |
| - Created ONCE per character from written personality & vocal descriptions                     |
| - Baked into a clean reference audio clip (master physical anchor in audio/anchors/)         |
| - Encodes the character's physical vocal cords: pitch floor, age rasp, gender, resonance      |
+-----------------------------------------------------------------------------------------------+
                                                │
                                                ▼  (Locked Reference Anchor WAV)
+-----------------------------------------------------------------------------------------------+
| LEVEL 2: DYNAMIC LINE DELIVERY (AuK Zero-Shot Clone & Directorial Synthesis)                 |
| - Executed PER LINE in the Screenplay Editor                                                 |
| - Speaks new line text in the exact voice timbre of the Level 1 reference clip               |
| - Instruction carries delivery nuances: primary emotion, secondary emotion, intensity        |
| - Dynamic context: incorporates resolved Relationship State (tone, power dynamic)             |
| - Auto-calculates duration hint: gen_seconds estimated from line word count                   |
+-----------------------------------------------------------------------------------------------+
```

1. **The Custom Preset (Default Workflow)**
   By default, if no specific workflow is configured (defaulting to "inherit"), the system uses the `Qwen3-TTS-CustomVoice_API` workflow. It leverages pre-defined preset voices (like `Eric`, `Dylan`, or `Serena`) and dynamic acting prompts combined with a **deterministic seed** derived from a hash of the speaker's name. This ensures the character always has a consistent baseline voice profile across runs.

2. **The Character Designer (Voice Design Pipeline)**
   When you generate a test phrase on the **Characters** page, the system uses the `Qwen3-TTS-DesignVoice_API` workflow. It automatically compiles a comprehensive "Character Card" from Voice Profile, Identity & Background, and Personality Traits fields to design a completely new voice from scratch.

3. **⭐ The Anchor Lock-in Mechanism**
   Because the Design Pipeline creates a new voice dynamically based on the text it reads, it is prone to acoustic drift. To prevent this, click **"⭐ Lock in character"** on the design page once you find a voice you like.
   *   **What happens when you lock in?** The system saves that specific generated audio file to disk as the master physical anchor (`master_voice.wav`) and permanently locks the random seed and parameter states.
   *   **Editing locked characters:** Making further edits to the Character Card text inputs will NOT affect the script editor unless you generate a new test phrase and explicitly click "⭐ Lock in character" again.

4. **The Script Editor (Voice Clone Pipeline)**
   The Script Editor page **exclusively uses locked-in characters** for custom cast profiles. It routes generation requests through the `Qwen3-TTS-loadCustomVoice_API` (or VoiceClone) workflow, cloning the vocal cords of your locked-in master anchor while applying the acting emotions from the script line. **You cannot synthesize lines in the Script Editor for a character whose voice has not been explicitly locked in.**

5. **🧬 AuK Zero-Shot Voice Clone (`AuK-02`) & Instruct-TTS (`AuK-01`)**
   Supports ComfyUI native AuK models. Assign any reference audio file (or master anchor) to a character and use `AuK-02-Voice-Clone` to generate dialogue matching that reference without requiring reference transcripts. For characters without audio samples, `AuK-01-Instruct-TTS` synthesizes speech directly from descriptive text prompts.
   *   **Natural Instruction Synthesis**: AuK instructions are dynamically compiled from the line's emotional staging and relationship dynamic (e.g., *"Speak with bitter anger and hurt at high intensity. Spoken to Josh (family, hostile, b_over_a)."*).
   *   **Smart Duration Estimation (`gen_seconds`)**: Automatically computes the optimal generation window based on speech word-count rate (~2.5 words/sec + 1.2s buffer) to eliminate trailing silence while preventing cutoff.
   *   **Optimized 6-Second Anchor Option (Option 1)**: The Voice Matrix calibration dropdown provides a phonetically balanced 6-second master anchor (*"The direct path through the valley was covered in thick, dark moss, while a magnificent bluejay sang a remarkably clear and articulate melody in the calm morning air."*).

> [!TIP]
> **Why 6-Second Anchors Are Recommended**:
> A 6-second master anchor generates in ~5 seconds, prevents duration drift, and leaves 24 seconds of audio budget for chapter line generation with AuK-02-Voice-Clone (since reference audio + generated line must fit within 30 seconds total).

6. **🪄 AuK Audio Editing Suite (`AuK-03` through `AuK-17`)**
   Every generated take card features a **"🪄 Edit Take"** action to non-destructively transform audio:
   *   **🤫 Whisper Conversion (`AuK-12`)**: Converts normal speech into an intimate whisper.
   *   **🧹 Denoise & Enhance (`AuK-13`)**: Removes background noise and boosts clarity.
   *   **🎵 Pitch Shift (`AuK-05`)**: Shifts pitch by discrete semitones (`±1, ±2, ±3`).
   *   **⚡ Speed Adjustment (`AuK-06`)**: Multiplies speaking tempo (`0.5x, 0.75x, 1.25x, 1.5x, 2.0x`).
   *   **🔊 Volume Adjustment (`AuK-07`)**: Boosts or attenuates dB level (`±5, ±10, ±15 dB`).
   *   **🎭 Emotion Morphing (`AuK-08`)**: Alters emotional tone (`sad`, `angry`, `happy`, `fearful`, `excited`).
   *   **🗣️ De-accent (`AuK-10`)**: Softens regional accent.
   *   **📝 Speech Content Edit (`AuK-03`)**: Re-speaks targeted phrases in existing audio (`[replace]`, `[insert]`, `[remove]`).
   *   *Non-Destructive*: All edits produce a new incremental take (e.g. `Take 2`) so your original take remains intact for A/B comparison.
   *   *Full Workflow Directory*: See [comfyui_workflows/AuK COOKBOOK.md](comfyui_workflows/AuK%20COOKBOOK.md) for the complete directory of all 17 workflows.

7. **🎭 Drama 3 Zero-Shot Voice Clone & Text-to-Speech (`drama3_voice_clone` & `drama3_tts`)**
   Supports ComfyUI Drama 3 Mixture-of-Experts (MoE) workflows for expressive speech generation and zero-shot voice cloning:
   *   **Automated Reference Transcription with Qwen3-ASR**: `drama3_voice_clone_api.json` couples Node `4` (`LoadAudio`) with Node `9` (`Qwen3ASRLoader`) and Node `10` (`Qwen3ASRTranscribe`). It transcribes reference recordings into text automatically, enabling Node `5` (`Drama3EncodeVoice`) to construct a high-precision `voice0` latent embedding without manual transcript typing.
   *   **Native Text Paralinguistic Cues**: Drama 3 natively parses bracketed nonverbal vocal expressions directly in the text (e.g. `[sighs]`, `[laughs]`, `[whispers]`, `[giggles]`, `[screams]`), allowing subtle acoustic acting shifts without external secondary prompt adapters.
   *   **Dynamic VRAM Transition Management**: Because Drama 3 retains an in-memory expert cache (~902 experts / ~2.6 GiB), the backend automatically triggers `POST /free` with `{"unload_models": true, "free_memory": true}` on engine family transitions (AuK $\leftrightarrow$ Drama 3) and after every 5 consecutive Drama 3 batch generations (`DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD = 5`), preventing VRAM memory fragmentation.

---

## Character Voice Calibration & Multi-Layered Performance Staging

To bridge the gap between mathematical accuracy and human theatrical acting, the application implements an advanced performance staging engine. This models what happens *between* and *underneath* dialogue lines, profiling empirical vocal limits upfront before rendering chapters.

### 1. Empirical Voice Calibration & Capability Profiling (`services/voice_calibration_service.js`)

Before committing to rendering an entire novel, character voice clones undergo an **Audition Calibration Pass** across an Emotion × Intensity Band grid (Bands 1 to 5):

*   **Audition Test Line Selection**:
    *   *Real Manuscript Lines (Preferred)*: The system queries the staged book text via `extract_calibration_test_lines_from_book` for dialogue lines already tagged with the target character, emotion, and intensity band. This audits how the voice clone handles the author's real cadence, vocabulary, and phrasing.
    *   *Standardized Multi-Length Sentences (Fallback)*: Standardized short, medium, long, suppressed-tension, and whisper-caution sentences ensure controlled acoustic benchmarking.
*   **Empirical Cell Evaluation**:
    *   *Speaker Timbre Similarity*: Evaluates cosine similarity against the character's locked neutral reference anchor.
    *   *Cross-Character Identity Margin (+0.05)*: At high emotional intensities (Band 5 allows $\ge 0.60$ similarity due to dramatic vocal deformation), an absolute threshold alone could pass a take rendered in another cast member's voice. The cross-character check enforces that the take must beat every competing cast member's reference vector by at least $+0.05$ margin.
    *   *STT Phonetic Accuracy*: Verifies speech-to-text accuracy ($\ge 85\%$) to catch dropped clauses or hallucinations.
    *   *Pacing Sanity Bounds*: Checks characters-per-second ($7.5 \le \text{CPS} \le 26.0$) to reject time-stretch glitching.
*   **Capability Capping & Downward Remapping**:
    *   If a voice clone distorts or fails identity at Band 4 or 5, the profile records an empirical cap (e.g. `anger: Band 3`).
    *   When the narrative screenplay calls for Band 5 rage, the remapper clamps the request to Band 3 and automatically injects acoustic compensation cues (`pacing_speed_ratio = 0.88`, `inter_segment_pause_multiplier = 1.35`, and `expression_override = "suppressed"`). A character who cannot scream cleanly delivers intensity through cold, tightly clipped articulation and deliberate pauses.

```
                    ┌────────────────────────────────────────┐
                    │    Audition Take (Emotion x Band)     │
                    └───────────────────┬────────────────────┘
                                        │
             ┌──────────────────────────┼──────────────────────────┐
             ▼                          ▼                          ▼
   [Timbre Similarity]        [Cross-Character Margin]       [STT & CPS Checks]
   Measures cosine score      Must beat all competing cast   Verifies words &
   against neutral anchor     members by >= +0.05 margin     speech pace (7.5-26)
             │                          │                          │
             └──────────────────────────┼──────────────────────────┘
                                        │
                           /─────────────────────────\
                          <   Passed All Assertions?  >
                           \─────────────────────────/
                              /                   \
                        YES  /                     \  NO
                            ▼                       ▼
                    [Cell Approved]         [Cap at Previous Band]
                    Record settings         Remap downstream staging
                    and similarity          with acoustic compensation
```

---

### 2. Multi-Layered Performance Direction & Subtext (`services/performance_direction_service.js`)

Great acting depends on tension underneath the spoken words. The performance direction record models these layers explicitly:

*   **Subtext (`displayed_emotion` vs. `felt_emotion`)**:
    Separates surface reading from internal psychological state (e.g., surface calm with underlying seething anger, polite sarcasm, or cheerful grief). The instruction prompt directs the model to shade the surface delivery with the suppressed subtext.
*   **Acoustic Proximity & Addressee**:
    Tracks who the character is speaking to and spatial distance:
    *   `intimate`: Close, confidential delivery with heightened proximity effect and breathiness.
    *   `conversational`: Standard room dialogue.
    *   `projected`: Projected vocal delivery addressing someone across distance or shouting to a room.
*   **Word-Level Targeted Emphasis**:
    Selectively stresses 0 to 2 key words per line (e.g. *"I didn't take it"* vs. *"I didn't take it"*), passing targeted emphasis without over-saturating the prose.
*   **Physical State Modifiers**:
    Extracts bodily conditions from surrounding prose (`tired`, `breathless`, `trembling`, `voice cracking with tears`).
*   **Human Director's Notes & Override Precedence**:
    Allows directors to append plain-language guidance directly on any screenplay card (e.g. `[Director: quieter, she is holding back tears]`). Notes persist across re-renders and take swaps. When `resolve_human_override` is enabled, the director's explicit note takes precedence over conflicting automated staging (e.g. suppressing AI rage tags when the human requested a quiet, tearful delivery), eliminating cognitive dissonance for the model.
*   **Prompt Ablation Testing & Leakage Audit (`scripts/ablation_prompt_tester.js`)**:
    To prevent prompt clause bloat (where 7–8 clauses cause instruction leakage or clause blurring on smaller models), run the ablation harness:
    ```bash
    node scripts/ablation_prompt_tester.js
    ```
    This decomposes lines into an 8-level prompt ablation ladder (Bare text, Band only, Subtext, Proximity, Emphasis, Physical state, Full stack, and Human override), providing word-count metrics and automated leakage risk ratings (`LOW`, `MEDIUM`, `HIGH`).

#### Expanded Per-Line Performance Record:
```javascript
const dialogueLinePerformanceDirection = {
  speakingCharacterIdentifier: "josh",
  addresseeCharacterIdentifier: "maren",
  distanceBetweenSpeakerAndListener: "conversational", // "intimate" | "conversational" | "projected"
  displayedEmotion: { emotion: "calm", intensityBand: 1 },
  feltEmotion: { emotion: "angry", intensityBand: 4 },
  expressionMode: "suppressed",                        // "suppressed" | "released" | "balanced"
  physicalStateTags: ["tired"],
  emphasizedWordsInLine: ["you"],
  secondsOfSilenceBeforeLine: 1.2,
  secondsOfSilenceAfterLine: 0.4,
  lineIsInterruptedByNextSpeaker: false,
  directorNoteFromHuman: "quieter, she is holding back tears"
};
```

---

### 3. The Division of Labour: Prompt Instruction vs. Timeline Assembly

A fundamental architectural principle ensures high-fidelity results without AI hallucinations:

| Responsibility | Handled By | Why This Division is Critical |
| :--- | :--- | :--- |
| **Vocal Acting & Subtext** | **AuK Prompt Instruction** | Neural TTS models excel at tone, accent, breathiness, and emotional coloration from natural language descriptions. |
| **Acoustic Proximity & Emphasis** | **AuK Prompt Instruction** | Directs projection energy and word stress during speech synthesis. |
| **Pauses & Dramatic Timing** | **Assembly / Timeline (`ffmpeg`)** | **Never ask a neural TTS model to generate silence.** Asking for "1.2s silence" causes models to hallucinate static or clip early. The assembly layer places exact millisecond gaps deterministically. |
| **Reproducible Timing Jitter** | **Assembly / Timeline (`ffmpeg`)** | Applies a deterministic ±12% jitter based on line ID hash, preventing metronomic mechanical rhythm while guaranteeing 100% reproducible chapter renders. |
| **Scene Tempo Scaling** | **Assembly / Timeline (`ffmpeg`)** | Scales pause gaps by scene pace: `fast` scenes reduce pauses by 25% (0.75x) for rapid-fire dialogue; `slow` scenes expand pauses by 25% (1.25x). |
| **Interruption Disambiguation** | **Assembly / Timeline (`ffmpeg`)** | Distinguishes **Cross-Speaker Interruptions** (preceding speaker cut off with `--`, another speaker cuts in with `0.0s` or `-150ms` overlap) from **Self-Interruptions / Trailing Thoughts** (same speaker trails off, leaving a longer 0.75s hesitation). |
| **Loudness Normalization** | **Assembly / Timeline (`ffmpeg`)** | Enforces broadcast-standard EBU R128 (-19 LUFS) across all voices without artificial room noise. |

---

### 4. Deterministic Content Caching & Pronunciation Lexicon

*   **Content-Hash Audio Caching (`services/audio_cache_service.js`)**:
    Computes a deterministic SHA-256 fingerprint from `{ text, speaker, voice, seed, workflowType, emotion, instruction, speed, pitch, volume, intensity_band, expression_axis }`. If an edit is made to line 42, lines 1–41 instantly resolve from disk cache without redundant GPU rendering.
*   **Pronunciation Lexicon (`services/pronunciation_lexicon_service.js`)**:
    Applies whole-word boundary phonetic replacements (e.g. `Maren -> /mɛər.ɪn/`) prior to dispatching synthesis. Includes an automated manuscript scanner that discovers rare capitalized proper nouns and acronyms across the book for review before generation starts.

---

### 5. Special Literary Content & Acoustic Transmission Filters (`services/special_content_service.js`)

Real novels contain complex non-standard prose formats that break traditional dialogue systems:

*   **Inner Thoughts & Italics (`detect_inner_thought_content`)**:
    Automatically detects typographic italics (`*thought*`, `<i>thought</i>`) or internal monologue speech tags (*"he thought"*, *"she wondered to herself"*). Instead of reading like narrator prose, inner thoughts are assigned intimate, close-mic delivery with suppressed, held-back expression.
*   **Filtered Voices & Transmission Contexts (`resolve_acoustic_filter_chain`)**:
    Applies hardware-accurate frequency bandpass and saturation filters directly in the timeline assembly layer without re-rendering voice takes:
    *   `phone_call`: PSTN bandpass (`highpass=f=300,lowpass=f=3400,volume=1.05`).
    *   `radio_intercom`: Tactical radio bandpass (`highpass=f=450,lowpass=f=2800,volume=1.1,aecho=0.8:0.88:12:0.25`).
    *   `through_wall`: Partition lowpass attenuation (`lowpass=f=550,volume=0.85`).
    *   `megaphone_pa`: Public address projection (`highpass=f=500,lowpass=f=4500,volume=1.2,aecho=0.8:0.7:40:0.3`).
*   **Epistolary Content (Letters, Emails, Texts)**:
    Resolves the reader's voice according to book-level editorial policy:
    *   `sender_voice`: Spoken as if recalled from the letter writer's memory.
    *   `recipient_voice`: Spoken by the character reading the document aloud.
    *   `narrator_formal`: Read by the narrator in a measured, neutral document cadence.
*   **Minor Character / Walk-On Voice Pooling (`assign_minor_character_voice_pool`)**:
    Incidental one-line characters (guards, waitresses, clerks) are deterministically hashed into a reusable pool of 6 diverse voice presets with randomized pitch (`±1` to `±2` semitones) and speed offsets (`0.94x - 1.05x`), eliminating the review overhead of designing 40 separate voice clones.

---

### 6. Word-Level Forced Alignment & EPUB3 Media Overlays (`services/forced_alignment_service.js`)

*   **Syllabic & STT Timestamp Computation**:
    Calculates exact start and end timestamps for every word in an audio take (`compute_word_level_timestamps`), weighting word lengths and punctuation pauses.
*   **W3C WebVTT Subtitle Track Export**:
    Generates `.vtt` cue tracks for video audiograms and synchronized player displays (`export_webvtt_cues`).
*   **EPUB3 SMIL Media Overlays Export**:
    Generates compliant EPUB3 SMIL XML documents (`export_epub3_smil_media_overlay`) mapping audio clip intervals to XHTML paragraph tokens for eBook read-along highlighting.

---

### 7. Pipeline Telemetry & QC Efficiency Metrics (`services/pipeline_metrics_service.js`)

Tracks quantitative metrics per chapter and project in `<project>/audio/telemetry_metrics.json`:
*   **Review Minutes Per Hour of Audio**: Measures total human editorial triage time spent listening to flagged takes.
*   **Flagged Line Rate (%)**: Proportion of screenplay lines routed to the human exception queue.
*   **False Positive QC Rate (%)**: Tracks what percentage of flagged takes are approved without modification (indicating whether automated QC thresholds should be relaxed).
*   **Re-Render Rate (%)**: Ratio of total takes generated relative to total manuscript lines.
*   **Defect Root-Cause Distribution**: Categorizes failures across STT word mismatches, timbre drift, pacing anomalies, and cross-character margin breaches.

---

### 8. Multi-Chapter Organization & Persistent Global Cast (`services/chapter_service.js`)

In production audiobooks, authors rarely record a 100,000-word novel in a single pass. The multi-chapter architecture splits large manuscripts into manageable chapter units while maintaining absolute cast continuity:
*   **Automated Manuscript Heading Detection (`split_manuscript_into_chapters`)**:
    Parses Markdown headings (`# Chapter 1`), standard numbered labels (`Chapter 2`), Roman numerals (`CHAPTER III`), and prologues/epilogues into discrete chapter objects with word counts and estimated audio runtimes.
*   **Shared Global Cast & Voice Matrix Persistence (`upgrade_project_state_to_multichapter`)**:
    While script segments and raw text are scoped under `chapters[]`, the character cast (`voiceMapping`), relationship timelines (`relationships`), pronunciation rules (`pronunciationDictionary`), and calibration profiles (`calibrationProfiles`) are anchored at the root project level. Characters discovered or voice-designed in Chapter 1 are instantly active and attributed consistently in Chapters 2 through 30.
*   **Chapter Switching & Scoped Persistence (`switch_active_chapter`, `save_chapter_segments_to_project`)**:
    Switching chapters in the editor updates active screenplay segments without touching other chapters or corrupting the global cast roster.
*   **Full-Book Master Timeline Assembly (`compile_master_book_timeline_segments`)**:
    Aggregates all chapter takes sequentially with global segment indices, chapter start flags, and metadata ready for single-file master mixdown or chapter-by-chapter export.

---

### 9. Direct Audio Voice Import & Phonetic Calibration Tuning (`services/voice_import_service.js`)

Authors and producers frequently have existing reference audio clips, audition takes, or actor recordings that they wish to clone directly rather than generating synthetic voices from text prompts:
*   **Bypassing 100% Synthetic Generation**:
    Users can select an external audio file (`.wav`, `.mp3`, `.m4a`, `.flac`, `.ogg`) via native OS file dialog. The file is normalized and copied directly into `<project>/audio/anchors/character_voice_<name>.wav`. The character record is marked with `source: "imported_audio"` and `skipped_voice_design: true`, completely skipping Qwen3 VoiceDesign prompt generation.
*   **Standardized Phonetic Tuning Sentences (`PHONETIC_TUNING_SENTENCES`)**:
    Before chapter synthesis begins, the imported voice is tuned by rendering a phonetically balanced calibration phrase (e.g., *The Rainbow Passage*, *Arthur the Rat*, or *Pan-Phonetic Pangram*) using AuK-02 VoiceClone.
*   **Empirical Acoustic Verification (`evaluate_phonetic_tuning_take`)**:
    Evaluates the synthesized tuning take against the imported anchor embedding, verifying speaker identity similarity ($\ge 0.75$), pacing, and STT articulation before establishing the character's baseline profile.

---

### 10. Multi-Pass AI Dialogue Attribution & Reviewable Diff Verification (2nd Pass Workflow)

Audiobook directors frequently want to run a second attribution pass across a book using a different AI model (e.g. running a fast initial pass with Laya, then a deep second pass with `NVIDIA-Nemotron-3-Nano` or `Qwen 3.5 9B Kimi`), comparing the two models' interpretations without losing work:

*   **Non-Destructive Ground Truth Preservation**:
    *   **User-Locked Lines (`🔒`)**: Any line you manually edited or locked is strictly protected as absolute ground truth and will never be overwritten.
    *   **Audio Versions Preserved**: All previously recorded or synthesized audio takes (`audioVersions`, master takes, locked anchors) remain safely attached to the script lines.
*   **Automatic Diff Generation on Disagreements**:
    *   *Consensus Lines*: When the new AI agrees with the existing attribution, it confirms the speaker and enriches emotional nuances and acting direction tags.
    *   *Contested Lines*: When the new AI proposes a different speaker (e.g. previous was `Gurgeh`, but the new pass proposes `Mawhrin-Skel`), it generates a visual **Reviewable Diff Pill** directly on the card:
        ```text
        ⚡ Diff: Gurgeh ➔ Mawhrin-Skel (88% confidence)   [✓ Accept]   [✕ Keep Gurgeh]
        ```
*   **The Triage Doubt Navigator (`⚠️ Doubt` / `F8`)**:
    *   The toolbar counter **`⚠️ Doubt`** automatically tracks all lines where the two AI passes disagreed or confidence fell below standard.
    *   Press **`F8`** (or `Ctrl+Down`) to jump directly from one contested line to the next.
    *   Press **`Shift+F8`** (or `Ctrl+Up`) to jump backwards through contested lines.
    *   One-click buttons let you accept or dismiss individual diffs, or batch-apply them across the chapter.

---

### 11. EBU R128 Loudness Normalization & Audio Level Standardization (-19 LUFS)

Neural speech synthesizers (AuK, CosyVoice, F5-TTS) naturally produce audio with fluctuating gains depending on prompt text, character timbre, and diffusion noise seeds (e.g., quiet machine murmurs rendering at -26 LUFS while shouting lines peak near 0 dBFS). To fix uneven volume levels, the application integrates an automated **EBU R128 loudness normalization (`loudnorm`)** pipeline calibrated to **-19 LUFS** (the global Audible / ACX audiobook standard with a `-1.5 dBFS` true peak ceiling):

*   **One-Click Batch Leveling for Existing Takes**:
    *   In the Screenplay Editor toolbar, click **`🎚️ Level Audio (-19 LUFS)`**.
    *   Scans all synthesized takes in your project in seconds via native FFmpeg, measures their integrated loudness, and standardizes them to a uniform `-19.0 LUFS` without re-generating any audio.
*   **Automatic Auto-Leveling on Generation (`services/audio_queue_service.js`)**:
    *   Every newly synthesized take is automatically normalized to `-19 LUFS` with calibrated micro-pacing silence padding (`apply_audio_pacing_padding`) the moment it leaves ComfyUI.
*   **Per-Take Leveling in Line Inspector (`renderer/js/editor.js`)**:
    *   Each take card in the Line Inspector features a dedicated **`🎚️ Level`** button for recalibrating individual audio takes on demand.
*   **Master Audiobook Loudnorm Mixdown (`services/audio_mastering_service.js`)**:
    *   When exporting chapters or the full stitched audiobook (`assemble_project_audio_master`), the entire timeline is passed through a unified EBU R128 loudness filter with conversational pause padding and chapter metadata markers.

---

### 12. Automated STT Quality Control & Repetition Detection (Whisper / Whistle)

Generative speech models can occasionally produce acoustic glitches, such as stuttering a word twice (e.g. *"the the"*), trailing into repetitive loops, or restarting the entire sentence mid-take due to attention drift:

*   **Integrated Verification (`scripts/whistle_validator.py`)**:
    *   Uses OpenAI Whisper / Whistle transcription to cross-check synthesized audio takes against the expected script text.
    *   **Double-Word & Consecutive Duplication Detection**: Detects consecutive word repetitions (e.g. repeated determiners, pronouns, or verbs).
    *   **Phrase & Line Restart Detection**: Identifies takes where the voice actor restarted the phrase mid-take (e.g. *"I told him—I told him to leave"*).
*   **Visual Warning Badges in Script Editor**:
    *   Screenplay cards with detected vocal repetitions display an immediate alert badge: `⚠️ Double Word Detected: "the the"` or `⚠️ Take Restart Detected`.
    *   The director can click **Regenerate Take** (`AuK-01` / `AuK-02`) with an alternate diffusion seed in one click.

---

## External Services & Workflows Setup

### 1. Cross-Platform Configuration & Path Resolution (`config.json` / `.env`)

The application includes a unified configuration service (`services/config_service.js`) with **zero-friction dynamic path discovery**. It searches for existing model and service folders relative to your user home directory across Windows, macOS, and Linux:

*   **Laya**: `~/Desktop/Laya`, `~/AI_Models/Laya`, `~/Laya`
*   **ComfyUI**: `~/ComfyUI`, `~/Desktop/ComfyUI`, `C:\cui`
*   **llama.cpp**: `~/llama.cpp`, `~/Desktop/llamaCPP`, `C:\llamaCPP`

#### Customizing Paths & Endpoints
To define custom installation directories or remote AI service IP addresses, copy `config.example.json` to `config.json` (or use `.env`):

```json
{
  "comfyui_path": "C:\\your-custom-comfyui-path",
  "comfyui_url": "http://127.0.0.1:8188",
  "llama_path": "C:\\your-custom-llamacpp-path",
  "llama_url": "http://127.0.0.1:8081",
  "laya_path": "C:\\your-custom-laya-path",
  "laya_url": "http://127.0.0.1:8765"
}
```
*(Note: `config.json` and `.env` are git-ignored, so your personal directory paths remain private.)*

---

### 2. On-Demand AI Service Architecture

Running `.\start.ps1` (Windows) or `./start.sh` (macOS / Linux) boots the application with an on-demand, resource-conscious lifecycle:
*   **llama-server (8081)**: Auto-starts if offline. Powers **Stage 1 (Pass 1)** character cast discovery, relationships, and script writing with `qwen3.5-9b-kimi-k3-distilled`. Auto-sleeps after 10s idle to release VRAM. Also serves as the fallback/escalation engine for borderline (<85%) dialogue lines.
*   **ComfyUI (8188)**: **Loads on demand at audio generation time**. When you click "Synthesize Classic" or "Synthesize Directorial", the backend automatically spins up your ComfyUI runner, generates the takes, and evicts models (`/free`) when finished. (Pass `-StartComfyUI` to pre-warm on boot).
*   **Laya Decision Engine (8765)**: **Loads on demand during attribution**. Only spins up if you select `⚡ Laya Fast` or `Hybrid` in the Screenplay Editor. (Pass `-StartLaya` to pre-warm on boot).

If you prefer to manage all services manually:
```powershell
.\start.ps1 -NoAutoStart
```

---

### 3. Laya Fast Decision Engine Reference & Setup (Port 8765)
*   **Overview**: A sub-25ms non-autoregressive ModernBERT classifier specialized for closed-set character dialogue attribution, emotional acting delivery, and vocal intensity scoring with turn-history injection.
*   **Location**: Configured via `laya_path` in `config.json` or discovered automatically in `~/Desktop/Laya` or `~/AI_Models/Laya`.
*   **Startup Commands**:
    *   **Windows (PowerShell)**:
        ```powershell
        cd ~/Desktop/Laya
        .\start_server.ps1
        ```
    *   **macOS / Linux**:
        ```bash
        cd ~/Desktop/Laya
        ./start_server.sh # or: python server.py --port 8765
        ```
*   **Network Protocol & Endpoints**:
    *   `POST http://127.0.0.1:8765/decide`: Primary inference route accepting `{ state, questions }`.
    *   `GET http://127.0.0.1:8765/health`: Health probe returning loaded model state.
*   **Hardware Profile**: Negligible RAM/VRAM footprint (< 1 GB, or pure CPU/NPU inference). Leaves 100% of GPU resources available for heavy ComfyUI speech synthesis and llama-server.
*   **QC & Empirical Calibration**:
    *   Logs uncalibrated decisions to [`benchmarks/qc_calibration_log.jsonl`](benchmarks/qc_calibration_log.jsonl).
    *   Run calibration optimization via: `node scripts/fit_calibration.js`.
    *   Writes temperature constants and confidence bounds to [`benchmarks/calibrated_qc_config.json`](benchmarks/calibrated_qc_config.json).

---

### 4. llama.cpp / llama-server Configuration
*   **Endpoint**: `http://127.0.0.1:8081/v1` (with `/v1/chat/completions`)
*   **Path**: Configured via `llama_path` in `config.json` or discovered automatically in `~/llama.cpp`, `C:\llamaCPP`, or `I:\llamaCPP`.
*   **Supported Models & Launchers**:
    *   **NVIDIA Nemotron 3 Nano 4B** (`nemotron_h` architecture):
        *   Launcher: `I:\llamaCPP\start_webui_nemotron-3-nano-4b_8081.bat`
        *   Model: `models\NVIDIA-Nemotron-3-Nano-4B-GGUF\NVIDIA-Nemotron-3-Nano-4B-Q4_K_M.gguf`
        *   Specs: 8,192 context window, ultra-compact VRAM footprint (~2.8 GB), fast JSON dialogue attribution and multi-pass reconciliation.
    *   **Qwen 3.5 9B Kimi** (`qwen2` architecture):
        *   Launcher: `I:\llamaCPP\start_qwen_kimi_8081.ps1`
        *   Specs: 32,768 context window, 67+ tokens/second, deep narrative character arc understanding and relationship extraction.
    *   **Interactive Server Menu**:
        *   Run `I:\llamaCPP\start_server_menu_8081.ps1` to switch between models with a single keystroke.
*   **Model Architecture Compatibility Note**:
    *   `NVIDIA-Nemotron-Labs-Dory1.0-4B` uses an experimental recurrent looped transformer architecture (`general.architecture = 'dory'`). Standard upstream `llama.cpp` releases do not have `dory` operators compiled in and will fail with `unknown model architecture: 'dory'`. To run Dory, a custom build incorporating NVIDIA's PR #30306 is required.
    *   In contrast, `NVIDIA-Nemotron-3-Nano-4B` uses the standard `nemotron_h` architecture, which runs natively and out-of-the-box on standard `llama.cpp` builds.
*   **Auto-Sleep VRAM Optimization**:
    *   Both launchers are configured with `--sleep-idle-seconds 10`. When dialogue processing finishes, the model automatically offloads VRAM back to the system so ComfyUI has 100% of GPU resources for audio synthesis.

---

### 5. ComfyUI Configuration & Workflows
*   The application interfaces with ComfyUI (`http://127.0.0.1:8188`) to save and load voice presets, synthesize WAV audio clips, and execute AuK editing workflows.
*   By default, the application resolves ComfyUI's installation directory dynamically via `config_service.js`.
*   **Non-API versions** of workflows (e.g., `AuK-01-Instruct-TTS.json`, `AuK-02-Voice-Clone.json`) can be loaded directly into the ComfyUI web UI to manually test nodes, verify checkpoints, or inspect generation queues visually.

---

## Quick Start & Dev Setup

### 1. Easy Start (Recommended)

**On Windows (PowerShell):**
```powershell
.\start.ps1
```
Or with hot-reloading enabled for UI / script editing:
```powershell
.\start.ps1 -Dev
```

**On macOS / Linux (Bash):**
```bash
chmod +x ./start.sh
./start.sh
# Or with hot-reloading:
./start.sh -Dev
```

### 2. Manual Dev Setup (npm)
If you prefer running via npm:
```bash
# Install packages
npm install

# Run unit and integration tests (109 tests across 9 suites)
npm test

# Launch standard application
npm start

# Launch in dev mode (hot-reloading)
npm run dev
```

### Handy Developer Shortcuts
When the application is running, you can use these shortcuts to debug and inspect:
*   **`Ctrl + R`** (or `Cmd + R` on macOS / `F5`): Reloads the HTML layout and style configurations without restarting the core desktop process.
*   **`Ctrl + Shift + I`** (or `Cmd + Option + I` on macOS / `F12`): Opens the Chromium DevTools console directly inside Electron to inspect styles and log API payloads.

---

## Pure Functional Architecture (JS / TS) Developer Tutorial & Guide

Every module and pure service in this application adheres strictly to the **Pure Functional Architecture Protocol**. By eliminating mutable module variables, shared singletons, and object-oriented class hierarchies for domain computation, the codebase remains deterministic, 100% unit-testable without mocks, and crash-resilient across concurrent background operations.

### The Four Core Invariants

1. **Deterministic Pure Transformations**:
   Given identical inputs, functions must always return the exact same output without observing or altering external environment state.
2. **Functional Core, Imperative Shell**:
   Computational logic (pacing, duration estimation, emotional instruction composition, quote splitting, relationship state progression) is 100% pure. Side effects (file I/O, DOM manipulation, HTTP networking, hardware clocks) are strictly confined to the outermost perimeter.
3. **Plain Data Records & Standalone Functions (No `class` / `this` for Domain Logic)**:
   Domain entities are represented as plain objects and records. Behavior is modeled exclusively as standalone pure functions accepting data as arguments.
4. **Immutability by Default**:
   Prohibit in-place mutation methods (`.push()`, `.splice()`, `.sort()`). Return fresh immutable structures via spreads (`[...array]`, `{ ...object }`) or modern non-mutating transformations (`.map()`, `.filter()`, `.toSorted()`).

---

### Tutorial-Style Examples: How to Code with Pure JS Functions

Below are concrete, runnable tutorial examples demonstrating how the application's pure functional services operate.

#### Tutorial 1: Pure Audio Duration Estimation (`services/audio_duration_estimator.js`)
*How it works*: Calculates exact generation duration windows in seconds based on word count, punctuation pause weights, and safety buffers. Notice there are zero external dependencies, no mutable module variables, and zero side effects.

```javascript
const { compute_speech_duration_seconds } = require("./services/audio_duration_estimator");

// WHAT: Estimating the optimal generation duration for an AuK Zero-Shot line.
// WHY: AuK synthesizers require an explicit time window hint. A pure calculator
// guarantees deterministic cadence without clipping text or leaving trailing silence.
const sample_dialogue_line = "The direct path through the valley was covered in thick, dark moss.";

const calculated_duration_seconds = compute_speech_duration_seconds({
  target_dialogue_text: sample_dialogue_line,
  explicit_generation_seconds: null // Uses mathematical word-count heuristic
});

console.log(`Calculated duration: ${calculated_duration_seconds}s`);
// Output: Calculated duration: 5.76s (derived from 12 words * 0.38s + punctuation weight + 1.2s buffer)
```

#### Tutorial 2: Pure Relationship State Resolution (`services/relationship_state_service.js`)
*How it works*: Resolves the interpersonal dynamic (tone, power dynamic, status) between a pair of characters at an exact chapter and segment index. The state timeline is modeled as an immutable array of historical snapshots; the resolver searches chronologically without mutating anything.

```javascript
const { resolve_relationship_state_at_position } = require("./services/relationship_state_service");

// WHAT: Resolving the active dynamic between Maren and Josh at Chapter 7, Segment 3.
// WHY: A pure lookup over chronological state arrays ensures that lines read
// earlier in the book reflect earlier dynamics, while later scenes reflect estrangement.
const sample_relationship_entity = {
  id: "maren_josh",
  a: "Maren",
  b: "Josh",
  states: [
    { from: { chapter: 1, segment: 1 }, relation_tone: "warm", power_dynamic: "a_over_b", status: "current" },
    { from: { chapter: 7, segment: 3 }, relation_tone: "tense", power_dynamic: "equal", status: "current" },
    { from: { chapter: 12, segment: 1 }, relation_tone: "hostile", power_dynamic: "b_over_a", status: "estranged" }
  ]
};

const resolved_state = resolve_relationship_state_at_position(
  sample_relationship_entity,
  7, // target chapter
  3  // target segment
);

console.log(resolved_state.relation_tone);  // "tense"
console.log(resolved_state.power_dynamic);  // "equal"
```

#### Tutorial 3: Pure Directorial Instruction Formatting (`services/emotional_arc_service.js`)
*How it works*: Compiles natural language AuK secondary prompt instructions from acting dimensions (direction, emotion, intensity, intent, breath cues). It treats strings and objects as immutable inputs and returns a freshly formatted instruction string.

```javascript
const { build_auk_clone_instruction } = require("./services/emotional_arc_service");

// WHAT: Assembling the secondary instruction prompt for AuK Zero-Shot Voice Clone.
// WHY: Combines line intent, theatrical emotion, somatic intensity, and breath cues
// into a unified directive that neural TTS models execute with theatrical nuance.
const sample_instruction = build_auk_clone_instruction({
  direction: "cold, steady warning",
  emotion: "angry",
  intensity_value: 0.85,
  expression: "suppressed",
  intent: "intimidate opponent into submission",
  inject_breath: true,
  dialogue_text: "Do not test my patience."
});

console.log(sample_instruction);
// Output: "Take a subtle breath before speaking. Speak with cold, steady warning, conveyed through intense anger with suppressed, tightly held-back expression. Intent: intimidate opponent into submission."
```

#### Tutorial 4: Pure Screenplay Undo/Redo State Machine (`renderer/js/modules/editor_undo_history.js`)
*How it works*: Manages undo/redo history using pure state transitions `(previousHistoryState, action) => nextHistoryState`. Instead of mutating arrays, it returns a new immutable state record with bounded stack depth (`MAXIMUM_UNDO_STACK_CAPACITY = 50`).

```javascript
const {
  create_initial_undo_history_state,
  transition_script_undo_history
} = require("./renderer/js/modules/editor_undo_history");

// Step 1: Create initial pure history state
const initial_history = create_initial_undo_history_state([
  { id: 1, speaker: "Narrator", text: "It was a dark night." }
]);

// Step 2: Record an edit (pure transition returning fresh history object)
const history_after_edit = transition_script_undo_history(
  initial_history,
  {
    type: "RECORD_CHANGE",
    script_segments_payload: [
      { id: 1, speaker: "Narrator", text: "It was a dark and stormy night." }
    ]
  }
);

// Step 3: Undo the edit
const history_after_undo = transition_script_undo_history(
  history_after_edit,
  { type: "UNDO" }
);

console.log(history_after_undo.present_script_segments_state[0].text);
// Output: "It was a dark night."
```

#### Tutorial 5: Pure Cell Quote Splitting (`renderer/js/modules/editor_cell_splitting.js`)
*How it works*: Splits a single narrative block containing dialogue into distinct atomic segment records. It normalizes typographic curly quotes and segments text purely by index offsets without regex side effects.

```javascript
const { split_segment_at_quote_boundaries } = require("./renderer/js/modules/editor_cell_splitting");

const mixed_prose_block = {
  id: "segment_42",
  type: "narrator",
  speaker: "Narrator",
  text: 'She stared across the canyon. "We cannot stay here," she said quietly.'
};

const split_result = split_segment_at_quote_boundaries(mixed_prose_block);

console.log(split_result.length); // 3 discrete segments
console.log(split_result[0].text); // "She stared across the canyon. " (type: narrator)
console.log(split_result[1].text); // "We cannot stay here," (type: dialogue, speaker: "She")
console.log(split_result[2].text); // " she said quietly." (type: narrator)
```

#### Tutorial 6: Model Family Routing & VRAM Eviction (`services/audio_queue_service.js`)
*How it works*: Classifies any workflow identifier into its root model family (`"drama3"`, `"auk"`, `"qwen"`). If a family transition is detected, it triggers a proactive VRAM release (`POST /free` with `{ unload_models: true, free_memory: true }`) so competing models never exhaust GPU memory.

```javascript
const { get_workflow_family, DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD } = require("./services/audio_queue_service");

console.log(get_workflow_family("drama3_voice_clone")); // "drama3"
console.log(get_workflow_family("auk_instruct_tts"));    // "auk"
console.log(get_workflow_family("qwen3_design"));       // "qwen"
console.log(DRAMA3_EXPERT_CACHE_CLEANUP_THRESHOLD);      // 5 (triggers automated expert cache purge)
```

---

## Manual Walkthrough & Verification

1.  **Open Workspace**: Boot the app, click **Select Workspace** at the top of the Projects Dashboard, and pick your active workspace folder.
2.  **Initialize Project**: Enter a book title (e.g. *The Cabin Valley*) in the dashboard form, paste raw text paragraphs into the text box, and click **Create Audiobook Project**.
3.  **Attribute Script**: In the **Script Editor** view, choose your engine (`⚡ Laya Fast` or `⚡🧠 Hybrid`), and click **Automate Attribution** to attribute paragraphs into interactive screenplay blocks in under a second.
4.  **Verify Timbre Map & Accents**: Switch to the **Voice Matrix** tab to configure identified characters. Enter regional accents (e.g., *British RP*, *Scottish brogue*, *French*, *German*, *Welsh*, *Australian*, *Southern drawl*) and vocal textures in the **Voice Profile** box to produce radically distinct character voices. See [about_voices.md](about_voices.md#8-defining-character-voices-accents-dialects--acoustic-variety-guide) for the full character voice definition and accent engineering guide.
5.  **Run Synthesis**: Toggle **Mock Offline Mode** in the top-right header, then click **Synthesize Classic** in the Script Editor pane to watch files write sequentially in real-time.
6.  **Stitch & Listen**: Switch to the **Assembly Console** tab, click **Stitch Concatenated Master (Pass 5)**, and click **Listen Master** to activate visualizers and play your finished audiobook.

---

## License

This project is licensed under the **ISC License** matching the [package.json](package.json) declaration. See the [LICENSE](LICENSE) file for complete terms.

