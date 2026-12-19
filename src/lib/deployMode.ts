// GitHub Pages(화면만 있는 배포판)로 빌드할 때 true.
// Wayline 자동 배포(.github/workflows/deploy.yml)가 VITE_STATIC_DEPLOY=true로 빌드합니다.
// 배포판에는 서버가 없으므로 Gemini AI 목소리와 구글 로그인·클라우드 동기화를 숨깁니다.
// 맥에서 npm run dev로 실행할 때는 모든 기능이 그대로 동작합니다.
export const IS_STATIC_DEPLOY = import.meta.env.VITE_STATIC_DEPLOY === 'true';
