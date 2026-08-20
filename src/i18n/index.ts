import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

import en from "../../locales/en.json";
import ru from "../../locales/ru.json";
import zh from "../../locales/zh.json";
import hi from "../../locales/hi.json";
import es from "../../locales/es.json";
import ar from "../../locales/ar.json";
import fr from "../../locales/fr.json";
import pt from "../../locales/pt.json";
import de from "../../locales/de.json";
import ja from "../../locales/ja.json";

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      ru: { translation: ru },
      zh: { translation: zh },
      hi: { translation: hi },
      es: { translation: es },
      ar: { translation: ar },
      fr: { translation: fr },
      pt: { translation: pt },
      de: { translation: de },
      ja: { translation: ja },
    },
    fallbackLng: "en",
    interpolation: { escapeValue: false },
    detection: {
      order: ["localStorage", "navigator", "htmlTag"],
      caches: ["localStorage"],
      lookupLocalStorage: "mahadex_i18n_lng",
    },
  });

export default i18n;
