/** 保存済みのWhatsApp会話の日本語訳 */

const TRANSLATION_PROMPT = `あなたは中古ゲーム機の輸出業者の通訳です。
海外バイヤーとのWhatsAppのやり取りを日本語に訳してください。

守ること:
- 入力はJSON配列。各要素は {"i": 通し番号, "t": 原文}。
- 出力も同じ長さのJSON配列で、各要素は {"i": 同じ通し番号, "ja": 日本語訳}。
- 意訳しすぎない。金額・数量・型番・日付・追跡番号・インボイス番号は原文のまま正確に残す。
- 商品名（3DS LL, New 2DS XL, PS Vita 1000 など）は英語表記のまま残す。
- 崩れた英語やタイプミスは、意味を補って自然な日本語にする。
- 元が日本語の要素は、そのまま返す。
- 前置きや説明は書かない。JSON配列だけを返す。`;

type TranslationInput = { id: number; text: string };

async function translateChunk(items: TranslationInput[], apiKey: string, model: string): Promise<Map<number, string>> {
  const payload = items.map((item, index) => ({ i: index, t: item.text }));
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${TRANSLATION_PROMPT}\n\n${JSON.stringify(payload)}` }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: { i: { type: "INTEGER" }, ja: { type: "STRING" } },
            required: ["i", "ja"],
          },
        },
        temperature: 0.2,
      },
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Gemini API error: ${res.status}${detail ? ` ${detail.slice(0, 200)}` : ""}`);
  }

  const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "[]";
  const parsed = JSON.parse(text) as Array<{ i: number; ja: string }>;

  const out = new Map<number, string>();
  for (const row of parsed) {
    const source = items[row.i];
    if (source && typeof row.ja === "string" && row.ja.trim()) out.set(source.id, row.ja.trim());
  }
  return out;
}

/**
 * まとめて日本語訳する。1回のリクエストが大きくなりすぎないよう分割して投げる。
 * 失敗したチャンクは黙って飛ばす（部分的にでも訳が入るほうが使える）。
 */
export async function translateMessages(
  items: TranslationInput[],
  options: { chunkSize?: number } = {},
): Promise<{ translations: Map<number, string>; failedChunks: number }> {
  if (!items.length) return { translations: new Map(), failedChunks: 0 };
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY が未設定です。翻訳を使うには環境変数を設定してください。");
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
  const chunkSize = options.chunkSize ?? 25;

  const translations = new Map<number, string>();
  let failedChunks = 0;

  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    try {
      const result = await translateChunk(chunk, apiKey, model);
      for (const [id, ja] of result) translations.set(id, ja);
    } catch (error) {
      failedChunks += 1;
      console.warn("[WhatsApp] translation chunk failed:", error instanceof Error ? error.message : error);
    }
  }

  return { translations, failedChunks };
}
