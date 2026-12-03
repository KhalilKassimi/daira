import { LANGS, useI18n } from '../i18n';

/** FR / العربية / الدارجة pill switch */
export function LangSwitch({ className = '' }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div className={`inline-flex rounded-full bg-sage p-[3px] ${className}`} role="group" aria-label={t('lang_toggle')}>
      {LANGS.map((l) => (
        <button key={l.code} type="button" lang={l.code === 'fr' ? 'fr' : 'ar'} aria-pressed={lang === l.code} onClick={() => setLang(l.code)}
          className={`min-h-9 rounded-full px-3 text-[13px] font-semibold transition-colors ${lang === l.code ? 'bg-white text-ink shadow-[var(--shadow-card)]' : 'text-muted hover:text-ink'} ${l.code === 'fr' ? '' : 'font-[Cairo]'}`}>
          {l.code === 'fr' ? 'FR' : l.label}
        </button>
      ))}
    </div>
  );
}
