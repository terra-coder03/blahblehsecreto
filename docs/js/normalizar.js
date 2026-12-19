/*
 * Normalização de respostas — usada pelo site E pelo build.
 * Mantenha um único arquivo: se o build e o navegador normalizarem
 * diferente, nenhuma resposta vai abrir a próxima fase.
 *
 *   "  Maré!! " -> "mare"
 *   "A   Lua."  -> "a lua"
 */
(function (raiz) {
  'use strict';

  function normalizar(texto) {
    return String(texto == null ? '' : texto)
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '') // tira acentos
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')     // tira pontuação e símbolos
      .replace(/\s+/g, ' ')            // espaços repetidos viram um
      .trim();
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = normalizar;
  } else {
    raiz.normalizar = normalizar;
  }
})(this);
