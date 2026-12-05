// In-page stand-in for window.claude: an in-memory db with the contract's semantics (set/update/delete, merge, snapshots,
// update-requires-existing, 256 KiB cap), plus optional sample/downloads. Seeded from window.__SEED.
(function () {
  const docs = new Map();
  const subs = new Set();
  const writes = [];
  const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const parent = (p) => p.split('/').slice(0, -1).join('/');
  const meta = { fromCache: false, hasPendingWrites: false };
  const snapDoc = (path) => { const v = docs.get(path); return { id: path.split('/').pop(), exists: v !== undefined, data: () => clone(v), metadata: meta }; };
  const snapCol = (cp) => {
    const out = [];
    for (const p of docs.keys()) if (parent(p) === cp) out.push(snapDoc(p));
    out.sort((a, b) => a.id.localeCompare(b.id));
    return { docs: out, size: out.length, empty: !out.length, docChanges: () => [], metadata: meta };
  };
  const notify = (path) => { for (const s of subs) { if (s.kind === 'doc' && s.path === path) setTimeout(() => s.next(snapDoc(path)), 5); if (s.kind === 'col' && parent(path) === s.path) setTimeout(() => s.next(snapCol(s.path)), 5); } };
  const merge = (base, patch) => {
    const out = Object.assign({}, base);
    for (const k of Object.keys(patch)) {
      const v = patch[k];
      out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) ? merge(out[k], v) : v;
    }
    return out;
  };
  const checkPath = (p, even) => { const n = p.split('/').length; if ((n % 2 === 0) !== even) throw new TypeError('bad parity: ' + p); };
  const tooBig = (o) => new Blob([JSON.stringify(o)]).size > 256 * 1024;
  const fail = (code, message) => { const e = { code, message }; return Promise.reject(e); };
  const docRef = (path) => {
    checkPath(path, true);
    return {
      id: path.split('/').pop(), path,
      get: async () => snapDoc(path),
      set: async (d) => { if (!d || typeof d !== 'object' || Array.isArray(d)) return fail('invalid_argument', 'body'); if (tooBig(d)) return fail('invalid_argument', 'too big'); writes.push({ op: 'set', path, d: clone(d) }); docs.set(path, clone(d)); notify(path); },
      update: async (d) => { if (!docs.has(path)) return fail('invalid_argument', 'update of missing doc'); const next = merge(docs.get(path), clone(d)); if (tooBig(next)) return fail('invalid_argument', 'too big'); writes.push({ op: 'update', path, d: clone(d) }); docs.set(path, next); notify(path); },
      delete: async () => { writes.push({ op: 'delete', path }); docs.delete(path); notify(path); },
      onSnapshot: (next, err) => { const s = { kind: 'doc', path, next }; subs.add(s); setTimeout(() => next(snapDoc(path)), 20); return () => subs.delete(s); },
      collection: (sub) => colRef(path + '/' + sub),
    };
  };
  const colRef = (path) => {
    checkPath(path, false);
    return {
      path,
      doc: (id) => docRef(path + '/' + (id || Math.random().toString(36).slice(2))),
      get: async () => snapCol(path),
      onSnapshot: (next) => { const s = { kind: 'col', path, next }; subs.add(s); setTimeout(() => next(snapCol(path)), 20); return () => subs.delete(s); },
    };
  };
  const DB = Object.freeze({ doc: docRef, collection: colRef });
  const seed = window.__SEED;
  if (seed) {
    docs.set('ledger/profile', clone(seed.profile));
    for (const [ym, m] of Object.entries(seed.months || {})) docs.set('months/' + ym, clone(m));
    docs.set('ledger/debts', { items: clone(seed.debts || {}) });
  }
  const saved = [];
  const DL = Object.freeze({ save: async (r) => { saved.push({ filename: r.filename, size: typeof r.data === 'string' ? r.data.length : (r.data.size || 0), head: typeof r.data === 'string' ? r.data.slice(0, 200) : '' }); return { status: 'saved' }; } });
  window.__mock = { docs, writes, saved };
  window.claude = { use: async (name) => { await new Promise((r) => setTimeout(r, 40)); if (name === 'db') return window.__NODB ? null : DB; if (name === 'downloads') return DL; if (name === 'sample') return window.__SAMPLE || null; return null; } };
})();
