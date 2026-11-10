# Agent Rule: Narrator Directorial Arc & Multi-Persona Performance Architecture

When analyzing, staging, tagging, or synthesizing audiobooks with dynamic narrative arcs, dual/triple identity characters, or evolving narrator perspectives, the agent must adhere to the following architectural rules:

---

## 1. Multi-Persona Entities & Shared Root Acoustic Anchors

1. **Shared Vocal Substrate:**
   - When characters possess dual or triple identities (e.g., *The Player of Games*: Narrator / Mawhrin-Skel / Flere-Imsaho), they must share a foundational vocal substrate or root acoustic anchor tensor.
   - Do NOT synthesize completely unrelated human voices from scratch for personas that share the same physical or synthetic throat/body.
   - Anchor the root identity with a reference audio tensor (`input_audio`) in AuK Zero-Shot Clone Mode, and modulate the persona's delivery dynamically via natural language prompts in the `secondary` instruction parameter.

2. **Persona Mask Isolation:**
   - Each persona must have an explicit sub-profile specifying:
     - **Vocal Register:** (e.g., Patrician dry, High-pitched pedantic, Aggressive raspy)
     - **Cadence & Pacing:** (e.g., Deliberate academic, Rapid-fire hysterical, Fussy hesitant)
     - **Psychological Intent:** (e.g., Omniscient amusement, Camouflage of incompetence, Covert blackmail)

---

## 2. Multi-Act Narrative Progression (Dynamic Chapter Shifts)

1. **Narrative Arc Tracking:**
   - The narrator’s delivery must NOT remain static from Chapter 1 to the final chapter.
   - Divide the narrative arc into distinct thematic acts (e.g., *Act 1: Sarcastic Setup*, *Act 2: Clinical Descent / Moral Disgust*, *Act 3: Revelatory Convergence*).
   - In computational staging (`staging_engine` / `emotional_arc_service`), inspect chapter indexes and scene tone vectors to modulate narrator pacing, warmth, and clinical detachment.

2. **Thematic Tone Inversion Guard:**
   - If a story transitions from comic or ironic ease into systemic violence, grim reality, or psychological horror, enforce an acoustic drain: strip playful micro-inflections, harden consonant attacks, and lengthen situational pauses.

---

## 3. Fourth-Wall & Direct-Address Directorial Isolation

1. **Intimacy Modulation:**
   - Direct-to-listener remarks, narrator apologies, and meta-commentary on the storytelling process must be tagged with explicit conversational intimacy.
   - Instruct AuK to drop pitch into an intimate conversational murmur or confiding aside:
     `"Say the following in an intimate, sardonic murmur, breaking the fourth wall with a dry knowing smile: '...'"`

2. **Seamless Continuity:**
   - Ensure the return to omniscient third-person narration after a fourth-wall aside smoothly restores the standard act-level cadence without abrupt volume or pitch cliff-hangers.

---

## 4. The Final Reveal & Identity Convergence

1. **Acoustic Synthesis at Climax:**
   - In revelatory scenes where multiple personas merge or disclose their shared identity, blend the acoustic traits of the sub-personas into the master narrator voice:
     - Allow brief, calculated flashes of each persona's cadence (e.g., a burst of manic glee, a moment of fussy precision) before settling into the final master cadence.
   - Document the revelatory transition explicitly in the project's `directorial_narrative_arc.md` within the workspace.

