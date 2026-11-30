import React, { createContext, useContext, useState } from 'react';
import { Language, translations } from './translations';

interface I18nContextValue {
  lang: Language;
  setLang: (l: Language) => void;
  toggleLang: () => void;
  t: (typeof translations)['en'] | (typeof translations)['zh'];
  bi: (obj: { en: string; zh: string }) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLang] = useState<Language>('en');

  const toggleLang = () => setLang((prev) => (prev === 'en' ? 'zh' : 'en'));
  const bi = (obj: { en: string; zh: string }) => (lang === 'zh' ? obj.zh : obj.en);

  return (
    <I18nContext.Provider
      value={{
        lang,
        setLang,
        toggleLang,
        t: translations[lang],
        bi,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export const useI18n = (): I18nContextValue => {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
};
