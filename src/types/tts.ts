export type VoiceId = "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";

export type LanguageCode =
  | "ko-KR"
  | "en-US"
  | "en-GB"
  | "ja-JP"
  | "zh-CN"
  | "es-ES"
  | "fr-FR"
  | "de-DE";

export type WorkspaceView = "single" | "dialogue" | "voices" | "library";

export type SynthesisDelivery = "standard" | "stream";

export interface VoiceProfile {
  id: VoiceId;
  koreanName: string;
  timbre: string;
  register: string;
  bestFor: string;
  description: string;
  samplePitchProfile: number[];
}

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
}

export interface StylePreset {
  id: string;
  label: string;
  prompt: string;
}

export interface ScriptPreset {
  id: string;
  title: string;
  category: string;
  language: LanguageCode;
  voice: VoiceId;
  style: string;
  text: string;
}

export interface DialogueSpeaker {
  id: string;
  name: string;
  voice: VoiceId;
  style: string;
}

export interface DialogueLine {
  id: string;
  speakerId: string;
  text: string;
  styleOverride: string;
}

export interface DialoguePreset {
  id: string;
  title: string;
  category: string;
  speakers: DialogueSpeaker[];
  lines: DialogueLine[];
}

export interface StoredAudioClip {
  id: string;
  title: string;
  mode: "single" | "dialogue";
  model: string;
  voiceSummary: string;
  language: string;
  styleSummary: string;
  textPreview: string;
  fullText: string;
  dialogueSnapshot?: {
    speakers: DialogueSpeaker[];
    lines: DialogueLine[];
  };
  durationSec: number;
  byteSize: number;
  createdAt: number;
  audioBlob: Blob;
}
