/* i18n: the v1 strings (FR / AR / Darija) + the v2 additions.
   Lookup chain: chosen language → (Darija falls back to Arabic, its script) → French → key. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { V1 } from './v1';
import { V2 } from './v2';

export type Lang = 'fr' | 'ar' | 'darija';
export const LANGS: { code: Lang; label: string; dir: 'ltr' | 'rtl' }[] = [
  { code: 'fr', label: 'Français', dir: 'ltr' },
  { code: 'ar', label: 'العربية', dir: 'rtl' },
  { code: 'darija', label: 'الدارجة', dir: 'rtl' },
];

type Dict = Record<string, string>;
const DICTS: Record<Lang, Dict> = {
  fr: { ...(V1.fr as Dict), ...V2.fr },
  ar: { ...(V1.ar as Dict), ...V2.ar },
  darija: { ...(V1.darija as Dict), ...V2.darija },
};

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  let s = DICTS[lang][key] ?? (lang === 'darija' ? DICTS.ar[key] : undefined) ?? DICTS.fr[key] ?? key;
  if (vars) for (const k in vars) s = s.split('{' + k + '}').join(String(vars[k]));
  return s;
}

const STORE_KEY = 'daira_lang';
function initialLang(): Lang {
  const s = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
  return s === 'ar' || s === 'darija' || s === 'fr' ? s : 'fr';
}

export type T = (key: string, vars?: Record<string, string | number>) => string;
interface I18nCtx {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  rtl: boolean;
  setLang: (l: Lang) => void;
  t: T;
  /** pick the record's Arabic field when the UI is Arabic-script, else the French one */
  pick: (fr?: string | null, ar?: string | null) => string;
  /** locale for numbers and dates */
  locale: string;
}
const Ctx = createContext<I18nCtx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const meta = LANGS.find((l) => l.code === lang) ?? LANGS[0];
  useEffect(() => {
    document.documentElement.lang = lang === 'fr' ? 'fr' : 'ar';
    document.documentElement.dir = meta.dir;
  }, [lang, meta.dir]);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(STORE_KEY, l); } catch { /* private mode */ }
  }, []);
  const value = useMemo<I18nCtx>(() => ({
    lang,
    dir: meta.dir,
    rtl: meta.dir === 'rtl',
    setLang,
    t: (k, v) => translate(lang, k, v),
    pick: (fr, ar) => (lang === 'fr' ? fr || ar || '' : ar || fr || ''),
    locale: lang === 'fr' ? 'fr-FR' : 'ar-MA',
  }), [lang, meta.dir, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useI18n outside I18nProvider');
  return c;
}
