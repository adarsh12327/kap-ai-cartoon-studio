// Gemini Flash adapter. Generates the typed SceneScript JSON used by the renderer.
import type { SceneScript } from '@chalkboard/shared';
import { parseSceneScript } from './parse.js';
import { systemPromptFor, userPromptFor } from './prompt.js';
import type { LLMProvider, ScriptGenerationInput } from './provider.js';

export interface GeminiProviderOptions {
  apiKey?: string;
  model?: string;
}

export class GeminiProvider implements LLMProvider {
  readonly name = 'gemini';
  private readonly apiKey: string;
  private readonly model: string;

  constructor(opts: GeminiProviderOptions = {}) {
    const apiKey = opts.apiKey ?? process.env['GEMINI_API_KEY'];
    if (!apiKey) throw new Error('GeminiProvider: GEMINI_API_KEY not set.');
    this.apiKey = apiKey;
    this.model = opts.model ?? process.env['GEMINI_MODEL'] ?? 'gemini-3.8-flash';
  }

  async generateScript(input: ScriptGenerationInput): Promise<SceneScript> {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'x-goog-api-key': this.apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPromptFor(input.format) }] },
          contents: [{ role: 'user', parts: [{ text: userPromptFor(input) }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.7,
          },
        }),
      },
    );

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`GeminiProvider: HTTP ${response.status}: ${detail.slice(0, 1200)}`);
    }

    const payload = await response.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      promptFeedback?: { blockReason?: string };
    };
    const text = payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('')
      .trim();
    if (!text) {
      const reason = payload.promptFeedback?.blockReason;
      throw new Error(`GeminiProvider: empty response${reason ? ` (blocked: ${reason})` : ''}.`);
    }
    return parseSceneScript(text);
  }
}
