// Gemini 3.8 Flash TTS adapter. Uses the public Gemini API REST endpoint.
import type { SynthesizeInput, SynthesizeOutput, TTSProvider } from './provider.js';

export interface GeminiTTSProviderOptions {
  apiKey?: string;
  model?: string;
  voice?: string;
}

type GeminiPart = {
  inlineData?: { data?: string; mimeType?: string };
  text?: string;
};

export class GeminiTTSProvider implements TTSProvider {
  readonly name = 'gemini-tts';
  private readonly apiKey: string;
  private readonly model: string;
  private readonly voice: string;

  constructor(opts: GeminiTTSProviderOptions = {}) {
    const apiKey = opts.apiKey ?? process.env['GEMINI_API_KEY'];
    if (!apiKey) throw new Error('GeminiTTSProvider: GEMINI_API_KEY not set.');
    this.apiKey = apiKey;
    this.model = opts.model ?? process.env['GEMINI_TTS_MODEL'] ?? 'gemini-3.8-flash-tts';
    // Charon is a lower-pitched, narrator-style prebuilt voice.
    this.voice = opts.voice ?? process.env['GEMINI_TTS_VOICE'] ?? 'Charon';
  }

  async synthesize(input: SynthesizeInput): Promise<SynthesizeOutput> {
    const styleParts = [
      'Natural Indian Hindi male narrator.',
      'Speak clearly with a warm, confident, engaging explainer-video delivery.',
      input.delivery?.emotion ? `Emotion: ${input.delivery.emotion}.` : '',
      input.delivery?.pace ? `Pace: ${input.delivery.pace}.` : '',
    ].filter(Boolean);
    const style = styleParts.join(' ');

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'x-goog-api-key': this.apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [{
              text: input.text,
              speechMetadata: { style },
            }],
          }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              languageCode: input.language === 'hi' ? 'hi-IN' : input.language,
              voiceConfig: { voice: input.voice ?? this.voice },
            },
          },
        }),
      },
    );

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`GeminiTTSProvider: HTTP ${response.status}: ${detail.slice(0, 1200)}`);
    }

    const payload = await response.json() as {
      candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
      promptFeedback?: { blockReason?: string };
    };
    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    const audio = parts.find((part) => part.inlineData?.data)?.inlineData;
    if (!audio?.data) {
      const reason = payload.promptFeedback?.blockReason;
      throw new Error(
        `GeminiTTSProvider: no audio returned${reason ? ` (blocked: ${reason})` : ''}.`,
      );
    }

    const mimeType = audio.mimeType ?? 'audio/wav';
    const format = mimeType.includes('wav') ? 'wav' : mimeType.includes('ogg') ? 'ogg' : 'mp3';
    return {
      bytes: new Uint8Array(Buffer.from(audio.data, 'base64')),
      format,
      sampleRate: 24000,
    };
  }
}
