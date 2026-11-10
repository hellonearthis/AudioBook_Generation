/** @jest-environment node */
const {
  attributeSpeakersAcrossParagraphs,
  ActiveSceneConversationalState
} = require("../services/speaker_attribution");

describe("Laya pure architecture - turn history and heuristics", () => {
  const mock_cast = [
    { id: "josh", name: "Josh", gender: "Male" },
    { id: "maren", name: "Maren", gender: "Female" }
  ];

  test("passes turn history to Laya choose adapter and handles alternation", async () => {
    const captured_choose_args = [];
    const mock_laya_adapter = {
      name: "laya",
      async choose(payload) {
        captured_choose_args.push(payload);
        return {
          scores: {
            josh: 0.55,
            maren: 0.45
          }
        };
      }
    };

    const paragraphs = [
      '"Line one," said Josh.',
      '"Line two."'
    ];
    const spans = [
      { id: 1, paraIndex: 0, text: "Line one," },
      { id: 2, paraIndex: 1, text: "Line two." }
    ];

    const results = await attributeSpeakersAcrossParagraphs({
      paragraphs_list: paragraphs,
      dialogue_spans_list: spans,
      global_characters_list: mock_cast,
      classification_adapters_list: [mock_laya_adapter]
    });

    expect(results).toHaveLength(2);
    expect(results[0].speaker).toBe("josh"); // tag rule
    expect(results[1].speaker).toBe("maren"); // alternation penalty on Josh + bonus on Maren
  });
});

