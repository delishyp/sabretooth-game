/**
 * Tiny string lookup: t(id, vars). Strings come from menu-copy.json `strings` (Saga, copy doc §5).
 * PLACEHOLDER_STRINGS are Flint's clearly-marked stand-ins for ids Saga hasn't written yet; Saga's map always wins,
 * and a test fails if a placeholder id also exists in Saga's map (so placeholders get removed once covered).
 * Missing ids render as ⟦id⟧ so they're obvious on screen. UMD: used by renderer (window.I18n) and main (require).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.I18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Placeholders for ids Saga hasn't written yet go here (none outstanding; slice 1 copy is in docs/slice-ui-copy.md + docs/map-copy.md).
  const PLACEHOLDER_STRINGS = {};
  function create(strings = {}) {
    const map = { ...PLACEHOLDER_STRINGS, ...strings };
    const t = (id, vars = {}) => {
      const s = map[id];
      if (s === undefined) return `⟦${id}⟧`;
      return s.replace(/\{(\w+)\}/g, (m, k, offset) => {
        if (!(k in vars)) return m;
        let value = String(vars[k]);
        if (k === 'region' || k === 'zoneName' || k === 'regionName' || k === 'place') {
          const prev = s.slice(0, offset).replace(/\s+$/, '');
          const lower = prev && /[A-Za-z,]/.test(prev.charAt(prev.length - 1));
          if (lower) value = value.replace(/^The /, 'the ');
        }
        return value;
      });
    };
    t.has = (id) => id in map;
    /**
     * Day counts etc.: `<id>.one` when n === 1 (if Saga wrote it), else `<id>` (the plural form). n is also passed as vars[countVar].
     * English-only rule for now; a locale plural table can replace `n === 1` later without touching call sites.
     */
    t.plural = (id, n, vars = {}, countVar = 'days') => t(n === 1 && `${id}.one` in map ? `${id}.one` : id, { ...vars, [countVar]: n });
    return t;
  }
  return { create, PLACEHOLDER_STRINGS };
});
