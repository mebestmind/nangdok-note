import type {
  DialoguePreset,
  LanguageOption,
  ScriptPreset,
  StylePreset,
  VoiceProfile,
} from "../types/tts";

export const VOICES: VoiceProfile[] = [
  {
    id: "Kore",
    koreanName: "코레",
    timbre: "명료함 · 중립",
    register: "중고음역",
    bestFor: "뉴스 브리핑, 안내 멘트, 교육 콘텐츠",
    description: "군더더기 없이 또렷한 발성과 균형 잡힌 호흡으로 정보 전달에 최적화된 표준 보이스입니다.",
    samplePitchProfile: [0.35, 0.62, 0.55, 0.78, 0.48, 0.7, 0.52, 0.42, 0.68, 0.6, 0.45, 0.3],
  },
  {
    id: "Puck",
    koreanName: "퍽",
    timbre: "경쾌함 · 대화형",
    register: "중음역",
    bestFor: "팟캐스트 진행, 유튜브 쇼츠, 브랜드 광고",
    description: "리듬감 있는 억양과 활기찬 에너지로 청취자의 주의를 자연스럽게 끄는 대화형 보이스입니다.",
    samplePitchProfile: [0.5, 0.85, 0.4, 0.92, 0.65, 0.88, 0.38, 0.76, 0.9, 0.58, 0.72, 0.44],
  },
  {
    id: "Charon",
    koreanName: "카론",
    timbre: "중후함 · 깊은 울림",
    register: "저음역",
    bestFor: "다큐멘터리 내레이션, 오디오북, 예고편",
    description: "차분하게 가라앉은 저음과 묵직한 공명으로 진중한 서사에 몰입감을 더하는 보이스입니다.",
    samplePitchProfile: [0.42, 0.5, 0.64, 0.58, 0.7, 0.62, 0.55, 0.68, 0.6, 0.48, 0.4, 0.28],
  },
  {
    id: "Fenrir",
    koreanName: "펜리르",
    timbre: "선명함 · 단단함",
    register: "중저음역",
    bestFor: "키노트 발표, 제품 소개, 스포츠 하이라이트",
    description: "강약 조절이 분명하고 자신감 넘치는 톤으로 핵심 메시지에 힘을 실어주는 보이스입니다.",
    samplePitchProfile: [0.6, 0.78, 0.82, 0.66, 0.9, 0.74, 0.84, 0.58, 0.86, 0.72, 0.54, 0.36],
  },
  {
    id: "Zephyr",
    koreanName: "제피르",
    timbre: "따뜻함 · 부드러움",
    register: "중고음역",
    bestFor: "스토리텔링, 명상 가이드, 고객 응대",
    description: "친근하고 부드러운 호흡으로 장시간 청취해도 피로감이 적은 온화한 음색의 보이스입니다.",
    samplePitchProfile: [0.28, 0.46, 0.52, 0.44, 0.58, 0.5, 0.42, 0.54, 0.48, 0.36, 0.32, 0.22],
  },
];

export const LANGUAGES: LanguageOption[] = [
  { code: "ko-KR", label: "한국어", nativeLabel: "한국어 (대한민국)" },
  { code: "en-US", label: "영어 (미국)", nativeLabel: "English (US)" },
  { code: "en-GB", label: "영어 (영국)", nativeLabel: "English (UK)" },
  { code: "ja-JP", label: "일본어", nativeLabel: "日本語" },
  { code: "zh-CN", label: "중국어", nativeLabel: "中文 (简体)" },
  { code: "es-ES", label: "스페인어", nativeLabel: "Español" },
  { code: "fr-FR", label: "프랑스어", nativeLabel: "Français" },
  { code: "de-DE", label: "독일어", nativeLabel: "Deutsch" },
];

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: "news",
    label: "뉴스 앵커",
    prompt: "Clear, authoritative, and well-paced news broadcast anchor",
  },
  {
    id: "audiobook",
    label: "오디오북 낭독",
    prompt: "Warm, expressive audiobook narrator with gentle pauses and literary cadence",
  },
  {
    id: "concierge",
    label: "친절한 안내원",
    prompt: "Polite, helpful, and reassuring customer service concierge",
  },
  {
    id: "creator",
    label: "유튜브 진행",
    prompt: "Energetic, conversational, and engaging video host",
  },
  {
    id: "documentary",
    label: "다큐멘터리",
    prompt: "Calm, cinematic documentary narrator with measured gravity",
  },
  {
    id: "meditation",
    label: "명상 가이드",
    prompt: "Soft, unhurried, soothing mindfulness guide with gentle breathing",
  },
];

export const SCRIPT_PRESETS: ScriptPreset[] = [
  {
    id: "ko-news",
    title: "아침 경제 브리핑",
    category: "뉴스",
    language: "ko-KR",
    voice: "Kore",
    style: "Clear, authoritative, and well-paced news broadcast anchor",
    text: "안녕하십니까. 12월 17일 아침 경제 브리핑입니다. 오늘 국내 증시는 글로벌 반도체 수요 회복 기대감에 힘입어 상승 출발했습니다. 특히 차세대 음성 합성 및 멀티모달 인공지능 소프트웨어 분야에 대한 투자 관심이 꾸준히 이어지고 있습니다.",
  },
  {
    id: "ko-audiobook",
    title: "새벽 기차역 산문",
    category: "오디오북",
    language: "ko-KR",
    voice: "Zephyr",
    style: "Warm, expressive audiobook narrator with gentle pauses and literary cadence",
    text: "새벽 다섯 시의 기차역은 아직 밤의 온기를 품고 있었다. 플랫폼 끝자락으로 옅은 안개가 스며들고, 저 멀리서 첫차의 전조등이 천천히 어둠을 가르며 다가왔다. 나는 코트 깃을 여미며 주머니 속 작은 수첩을 꺼내 들었다.",
  },
  {
    id: "ko-product",
    title: "신제품 키노트 오프닝",
    category: "프레젠테이션",
    language: "ko-KR",
    voice: "Fenrir",
    style: "Confident, crisp keynote speaker presenting a flagship product",
    text: "오늘 우리가 소개할 것은 단순한 도구가 아닙니다. 아이디어를 글로 적는 순간, 자연스러운 목소리와 생생한 감정으로 완성되는 새로운 오디오 제작 경험입니다. 지금 바로 첫 번째 데모를 함께 들어보시죠.",
  },
  {
    id: "en-brief",
    title: "Global Tech Launch",
    category: "English",
    language: "en-US",
    voice: "Puck",
    style: "Bright, enthusiastic product announcer with clear articulation",
    text: "Welcome to our studio showcase. Today, turning written scripts into natural, expressive speech takes just seconds. Whether you are producing a podcast, localizing a film, or building accessible tools, every word carries genuine presence.",
  },
  {
    id: "ja-guide",
    title: "도쿄 미술관 오디오 가이드",
    category: "日本語",
    language: "ja-JP",
    voice: "Charon",
    style: "Calm, cultured museum audio guide narrator",
    text: "ご来館ありがとうございます。こちらの展示室では、光と影の移ろいをテーマにした現代建築の模型をご覧いただけます。どうぞご自身のペースで、静かな空間をお楽しみください。",
  },
];

export const DIALOGUE_PRESETS: DialoguePreset[] = [
  {
    id: "ko-podcast",
    title: "테크 팟캐스트 대담",
    category: "팟캐스트",
    speakers: [
      {
        id: "spk-1",
        name: "진행자 지수",
        voice: "Puck",
        style: "Bright, curious Korean podcast host",
      },
      {
        id: "spk-2",
        name: "엔지니어 민준",
        voice: "Charon",
        style: "Thoughtful, calm audio engineer guest",
      },
    ],
    lines: [
      {
        id: "line-1",
        speakerId: "spk-1",
        text: "안녕하세요, 테크 라운지 청취자 여러분! <breath> 오늘은 음성 합성 기술이 콘텐츠 제작 현장을 어떻게 바꾸고 있는지 민준 님과 이야기 나눠보겠습니다.",
        styleOverride: "",
      },
      {
        id: "line-2",
        speakerId: "spk-2",
        text: "네, 초대해 주셔서 감사합니다. |yeah| 예전에는 기계적인 억양이 가장 큰 한계였는데, 이제는 숨소리나 웃음 같은 자연스러운 뉘앙스까지 표현할 수 있게 됐어요.",
        styleOverride: "",
      },
      {
        id: "line-3",
        speakerId: "spk-1",
        text: "맞아요, 방금 들으신 것처럼 대화 흐름이 정말 매끄럽네요. <laugh> 1인 크리에이터분들도 스튜디오 없이 팟캐스트를 만들 수 있겠어요.",
        styleOverride: "",
      },
      {
        id: "line-4",
        speakerId: "spk-2",
        text: "|mhm| 실제로 오디오북이나 다국어 더빙 제작 시간이 크게 줄어들고 있습니다. 대본의 의도에 집중할 수 있다는 점이 가장 큰 변화죠.",
        styleOverride: "",
      },
    ],
  },
  {
    id: "en-interview",
    title: "Studio Fireside Chat",
    category: "English Podcast",
    speakers: [
      {
        id: "spk-a",
        name: "Alex",
        voice: "Puck",
        style: "Enthusiastic, bright podcast host",
      },
      {
        id: "spk-b",
        name: "Sam",
        voice: "Kore",
        style: "Curious, articulate sound designer",
      },
    ],
    lines: [
      {
        id: "line-a1",
        speakerId: "spk-a",
        text: "Welcome back to Soundcraft! <breath> Today we are exploring how expressive text-to-speech transforms storytelling.",
        styleOverride: "",
      },
      {
        id: "line-a2",
        speakerId: "spk-b",
        text: "Thanks for having me, Alex. |yeah| The biggest leap is pacing—natural breaths and subtle backchanneling make dialogue feel genuinely alive.",
        styleOverride: "",
      },
      {
        id: "line-a3",
        speakerId: "spk-a",
        text: "And directors can iterate on a script in real time <laugh> without re-booking an entire recording session.",
        styleOverride: "",
      },
    ],
  },
];

export const VOCAL_TAGS = [
  { tag: "<breath>", label: "숨소리" },
  { tag: "<laugh>", label: "웃음" },
  { tag: "<gasp>", label: "놀람" },
  { tag: "|mhm|", label: "맞장구(mhm)" },
  { tag: "|yeah|", label: "공감(yeah)" },
];
