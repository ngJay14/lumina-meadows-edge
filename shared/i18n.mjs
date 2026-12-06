/**
 * Strict bilingual i18n helpers (`LocalizedText`: { vi, en }) shared by Client and Server.
 * Every player-facing string MUST provide both Vietnamese and English values.
 */

export const SUPPORTED_LANGS = Object.freeze(['vi', 'en']);

/**
 * Checks whether a value is a valid non-empty LocalizedText object `{ vi, en }`.
 */
export function isValidLocalizedText(value, { allowEmpty = false } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (typeof value.vi !== 'string' || typeof value.en !== 'string') return false;
  if (!allowEmpty && (value.vi.trim().length === 0 || value.en.trim().length === 0)) {
    return false;
  }
  return true;
}

/**
 * Normalizes any input into a strict `{ vi, en }` LocalizedText object.
 * Does not leak raw English fallbacks into VI if a valid VI string is provided.
 */
export function normalizeLocalizedText(input, fallback = { vi: '', en: '' }) {
  const fbVi = typeof fallback?.vi === 'string' ? fallback.vi : '';
  const fbEn = typeof fallback?.en === 'string' ? fallback.en : '';
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const vi = typeof input.vi === 'string' ? input.vi.trim() : fbVi;
    const en = typeof input.en === 'string' ? input.en.trim() : fbEn;
    return {
      vi: vi || fbVi,
      en: en || fbEn,
    };
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    return {
      vi: trimmed || fbVi,
      en: trimmed || fbEn,
    };
  }
  return { vi: fbVi, en: fbEn };
}

/**
 * Resolves a LocalizedText object for the requested language (`'vi' | 'en'`).
 */
export function localizeText(text, lang = 'vi') {
  if (!text) return '';
  if (typeof text === 'string') return text;
  const normalizedLang = lang === 'en' ? 'en' : 'vi';
  if (typeof text[normalizedLang] === 'string' && text[normalizedLang].length > 0) {
    return text[normalizedLang];
  }
  const other = normalizedLang === 'vi' ? 'en' : 'vi';
  return typeof text[other] === 'string' ? text[other] : '';
}
