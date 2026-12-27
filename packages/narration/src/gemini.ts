// Gemini 3.8 Flash TTS adapter using the public Gemini Interactions API.
import type { SynthesizeInput, SynthesizeOutput, TTSProvider } from './provider.js';

export interface GeminiTTSProviderOptions {
  apiKey?: string;
  model?: string;
  voice?: string;
}

type AudioBlock = { type?: string; data?: string; mime_type?: string };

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
    const style = [
      'Natural Indian Hindi male narrator with a clear Indian accent.',
      'Warm, confident, engaging explainer-video delivery. Speak clearly.',
      input.delivery?.emotion ? `Emotion: ${input.delivery.emotion}.` : '',
      input.delivery?.pace ? `Pace: ${input.delivery.pace}.` : '',
    ].filter(Boolean).join(' ');

    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'x-goog-api-key': this.apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        input: [{
          type: 'user_input',
          content: [{
            type: 'text',
            text: input.text,
            annotations: [{ type: 'speech_metadata', style }],
          }],
        }],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice: input.voice ?? this.voice }],
        },
      }),
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`GeminiTTSProvider: HTTP ${response.status}: ${detail.slice(0, 1200)}`);
    }

    const payload = await response.json() as {
      output_audio?: { data?: string };
      steps?: Array<{ content?: AudioBlock[] }>;
    };
    // SDKs expose output_audio; raw REST responses expose audio in steps[].content[].
    const audioData = payload.output_audio?.data
      ?? payload.steps?.flatMap((step) => step.content ?? [])
        .find((block) => block.type === 'audio' && block.data)?.data;
    if (!audioData) {
      throw new Error('GeminiTTSProvider: response did not contain an audio block.');
    }

    return {
      bytes: new Uint8Array(Buffer.from(audioData, 'base64')),
      format: 'wav',
      sampleRate: 24000,
    };
  }
}
