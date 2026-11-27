/* Flowboard — 01-i18n.js
   Minimal translation layer for classic scripts. Add data-i18n attributes to
   static labels, then call applyI18n(root) after rendering. */
'use strict';

  const I18N = {
    en: { 'home.title': 'Your boards', 'board.create': 'Create board', 'search.boards': 'Search boards…', 'search.cards': 'Search cards…' },
    es: { 'home.title': 'Tus tableros', 'board.create': 'Crear tablero', 'search.boards': 'Buscar tableros…', 'search.cards': 'Buscar tarjetas…' },
    fr: { 'home.title': 'Vos tableaux', 'board.create': 'Créer un tableau', 'search.boards': 'Rechercher des tableaux…', 'search.cards': 'Rechercher des cartes…' },
  };

  let currentLang = 'en';
  try {
    currentLang = localStorage.getItem('flowboard.lang') || 'en';
  } catch (err) {
    /* storage optional */
  }

  function t(key) {
    return I18N[currentLang]?.[key] ?? I18N.en[key] ?? key;
  }

  function setLanguage(lang) {
    currentLang = I18N[lang] ? lang : 'en';
    try {
      localStorage.setItem('flowboard.lang', currentLang);
    } catch (err) {
      /* ignore */
    }
    render();
  }

  function applyI18n(root = document) {
    $$('[data-i18n]', root).forEach((el) => {
      const key = el.dataset.i18n;
      const value = t(key);
      if (el.matches('input, textarea')) el.placeholder = value;
      else el.textContent = value;
    });
  }
