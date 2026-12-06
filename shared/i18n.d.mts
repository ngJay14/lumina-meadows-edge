export type SupportedLang = 'vi' | 'en';

export interface LocalizedText {
  vi: string;
  en: string;
}

export const SUPPORTED_LANGS: readonly SupportedLang[];

export function isValidLocalizedText(
  value: unknown,
  options?: { allowEmpty?: boolean }
): value is LocalizedText;

export function normalizeLocalizedText(
  input: unknown,
  fallback?: LocalizedText
): LocalizedText;

export function localizeText(
  text: LocalizedText | string | null | undefined,
  lang?: SupportedLang
): string;
