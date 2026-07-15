import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';

/**
 * The production console is English-only. Browser preferences and previously
 * persisted language choices must not change either the UI or API messages.
 * ─────────────────────────────────────────────────────────────────────────
 */
void i18next
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en } },
    lng: 'en',
    fallbackLng: 'en',
    supportedLngs: ['en'],
    interpolation: { escapeValue: false }, // React가 이미 이스케이프한다
  });

/** html lang 속성을 맞춰 준다 — 스크린리더·브라우저 번역기가 이걸 본다. */
export function applyDocumentLanguage(lang: string) {
  document.documentElement.lang = lang;
}

applyDocumentLanguage('en');

/** api.ts가 요청 헤더에 실을 현재 언어. */
export const currentLanguage = (): string => 'en';

export default i18next;
