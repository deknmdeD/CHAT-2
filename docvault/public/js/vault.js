/* DocVault — шифрование, хранилища (Netlify Blobs / локальный IndexedDB) и модель данных.
   Всё шифруется на устройстве (AES-256-GCM). Сервер видит только непрозрачные блоки. */
'use strict';

/* ======================= Криптография ======================= */
const DVCrypto = (() => {
  const te = new TextEncoder();
  const hex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');

  // Из кода сеанса выводятся два независимых значения: ключ шифрования и публичный идентификатор сеанса.
  async function derive(code) {
    const base = await crypto.subtle.importKey('raw', te.encode(code.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('docvault.v1.session'), iterations: 310000 }, base, 512));
    const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    const sidHash = new Uint8Array(await crypto.subtle.digest('SHA-256', bits.slice(32)));
    return { sid: hex(sidHash).slice(0, 40), key };
  }

  async function seal(key, bytes, aad) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, key, bytes));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv, 0); out.set(ct, 12);
    return out;
  }

  async function open(key, data, aad) {
    const u = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (u.length < 29) throw new Error('Данные повреждены.');
    return new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: u.subarray(0, 12), additionalData: te.encode(aad) }, key, u.subarray(12)));
  }

  return { derive, seal, open };
})();

/* ======================= Серверное хранилище ======================= */
const API = '/api';

class RemoteStore {
  constructor(sid) { this.sid = sid; this.kind = 'remote'; }

  static async probe() {
    try {
      const r = await fetch(API + '/ping', { cache: 'no-store' });
      return r.ok && r.headers.get('x-docvault') === '1';
    } catch (_) { return false; }
  }

  _f(path, opt = {}) {
    return fetch(API + path, { cache: 'no-store', ...opt, headers: { 'x-sid': this.sid, ...(opt.headers || {}) } });
  }

  async getManifest(have) {
    const r = await this._f('/m' + (have != null ? `?have=${have}` : ''));
    if (r.status === 404) return { state: 'none' };
    if (r.status === 204) return { state: 'same' };
    if (!r.ok) throw new Error('Сервер вернул ошибку ' + r.status);
    return { state: 'ok', rev: +r.headers.get('x-rev'), data: new Uint8Array(await r.arrayBuffer()) };
  }

  async putManifest(data, baseRev, keepalive) {
    const r = await this._f('/m', {
      method: 'PUT', body: data, keepalive: !!keepalive && data.length < 60000,
      headers: { 'x-base-rev': String(baseRev), 'content-type': 'application/octet-stream' }
    });
    if (r.status === 409) return { conflict: true, rev: +r.headers.get('x-rev'), data: new Uint8Array(await r.arrayBuffer()) };
    if (!r.ok) throw new Error('Сервер вернул ошибку ' + r.status);
    return { rev: +r.headers.get('x-rev') };
  }

  async putChunk(fid, n, data) {
    const r = await this._f(`/b/${fid}/${n}`, { method: 'PUT', body: data, headers: { 'content-type': 'application/octet-stream' } });
    if (!r.ok) throw new Error('Не удалось передать блок данных (' + r.status + ')');
  }

  async getChunk(fid, n) {
    const r = await this._f(`/b/${fid}/${n}`);
    if (!r.ok) throw new Error('Не удалось получить блок данных (' + r.status + ')');
    return new Uint8Array(await r.arrayBuffer());
  }

  async deleteFile(fid) { await this._f(`/b/${fid}`, { method: 'DELETE' }); }
}

/* ======================= Локальное хранилище (резерв) ======================= */
class LocalStore {
  constructor(sid) {
    this.sid = sid; this.kind = 'local';
    this.dbp = new Promise((res, rej) => {
      const q = indexedDB.open('docvault-local', 1);
      q.onupgradeneeded = () => { q.result.createObjectStore('m'); q.result.createObjectStore('b'); };
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  }
  async _run(stores, mode, fn) {
    const db = await this.dbp;
    return new Promise((res, rej) => {
      const t = db.transaction(stores, mode);
      let out;
      Promise.resolve(fn(t)).then(v => { out = v; }, rej);
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  _req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

  async getManifest(have) {
    const rec = await this._run('m', 'readonly', t => this._req(t.objectStore('m').get(this.sid)));
    if (!rec) return { state: 'none' };
    if (have != null && have === rec.rev) return { state: 'same' };
    return { state: 'ok', rev: rec.rev, data: rec.data };
  }
  async putManifest(data, baseRev) {
    return this._run('m', 'readwrite', async t => {
      const s = t.objectStore('m');
      const cur = await this._req(s.get(this.sid));
      const curRev = cur ? cur.rev : 0;
      if (cur && curRev !== baseRev) return { conflict: true, rev: curRev, data: cur.data };
      s.put({ rev: curRev + 1, data }, this.sid);
      return { rev: curRev + 1 };
    });
  }
  async putChunk(fid, n, data) {
    await this._run('b', 'readwrite', t => this._req(t.objectStore('b').put(data, `${this.sid}/${fid}/${n}`)));
  }
  async getChunk(fid, n) {
    const v = await this._run('b', 'readonly', t => this._req(t.objectStore('b').get(`${this.sid}/${fid}/${n}`)));
    if (!v) throw new Error('Блок данных не найден.');
    return v;
  }
  async deleteFile(fid) {
    const p = `${this.sid}/${fid}/`;
    await this._run('b', 'readwrite', t => this._req(t.objectStore('b').delete(IDBKeyRange.bound(p, p + '\uffff'))));
  }
}

/* ======================= Модель данных и синхронизация ======================= */
const CHUNK = 4 * 1024 * 1024;
const te = new TextEncoder();
const td = new TextDecoder();

function emptyManifest() {
  return {
    v: 1,
    items: { root: { id: 'root', t: 'd', p: null, n: 'Документы', u: 1, c: Date.now() } },
    gone: {},
    session: { u: 0, windows: [], view: { x: 0, y: 0, z: 1 }, pinNew: true, active: null, recent: [] }
  };
}

function mergeMan(local, remote, keepLocalSession) {
  const items = { ...remote.items };
  for (const [id, it] of Object.entries(local.items)) {
    const r = items[id];
    if (!r || it.u >= r.u) items[id] = it;
  }
  const gone = { ...remote.gone };
  for (const [id, u] of Object.entries(local.gone || {})) gone[id] = Math.max(gone[id] || 0, u);
  for (const id of Object.keys(items)) {
    if (id !== 'root' && gone[id] && gone[id] >= items[id].u) delete items[id];
  }
  const session = keepLocalSession || (local.session.u >= (remote.session && remote.session.u || 0)) ? local.session : remote.session;
  return { v: 1, items, gone, session };
}

const Vault = {
  sid: null, key: null, login: '', store: null, mode: '', man: null, rev: 0,
  dirty: false, syncState: 'idle', transfers: [], cache: new Map(), _lastU: 0,
  _saveTimer: null, _poll: null, _saving: null, _again: false, handlers: {},

  /* --- события --- */
  on(evt, fn) { (this.handlers[evt] = this.handlers[evt] || new Set()).add(fn); return () => this.handlers[evt].delete(fn); },
  emit(evt, arg) { (this.handlers[evt] || []).forEach(fn => { try { fn(arg); } catch (e) { console.error(e); } }); },

  attach({ sid, key, login, store, man, rev }) {
    this.sid = sid; this.key = key; this.login = login; this.store = store;
    this.mode = store.kind; this.man = man; this.rev = rev; this.dirty = false;
    this.transfers = []; this.cache.clear();
    if (!this.man.items.root) this.man.items.root = emptyManifest().items.root;
    this.setSync('idle');
    this.startPolling();
  },

  async detach() {
    this.stopPolling();
    clearTimeout(this._saveTimer);
    this.key = null; this.sid = null; this.store = null; this.man = null; this.cache.clear();
    this.handlers = {};
  },

  now() { this._lastU = Math.max(Date.now(), this._lastU + 1); return this._lastU; },

  setSync(state, err) {
    this.syncState = state; this.syncError = err ? (err.message || String(err)) : '';
    this.emit('sync', state);
  },

  /* --- чтение дерева --- */
  get(id) { return this.man.items[id]; },
  children(pid) {
    const out = [];
    for (const it of Object.values(this.man.items)) if (it.p === pid && !it.tr) out.push(it);
    return out;
  },
  trashed() {
    // верхний уровень корзины: удалённые элементы, чей родитель не удалён
    return Object.values(this.man.items).filter(it => it.tr && !(this.man.items[it.p] && this.man.items[it.p].tr));
  },
  path(id) {
    const out = []; let cur = this.get(id); let guard = 0;
    while (cur && guard++ < 100) { out.unshift(cur); cur = cur.p ? this.get(cur.p) : null; }
    return out;
  },
  isInside(id, ancestor) {
    let cur = this.get(id); let guard = 0;
    while (cur && guard++ < 100) { if (cur.id === ancestor) return true; cur = cur.p ? this.get(cur.p) : null; }
    return false;
  },
  descendants(id) {
    const out = []; const stack = [id];
    while (stack.length) {
      const cur = stack.pop();
      for (const it of Object.values(this.man.items)) if (it.p === cur) { out.push(it); if (it.t === 'd') stack.push(it.id); }
    }
    return out;
  },
  search(rootId, q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    const out = []; const stack = [rootId];
    while (stack.length) {
      const cur = stack.pop();
      for (const it of this.children(cur)) {
        if (it.n.toLowerCase().includes(q)) out.push(it);
        if (it.t === 'd') stack.push(it.id);
      }
    }
    return out;
  },
  totalFiles() { return Object.values(this.man.items).filter(i => i.t === 'f' && !i.tr).length; },

  uniqueName(pid, name, exceptId) {
    const names = new Set(Object.values(this.man.items).filter(i => i.p === pid && !i.tr && i.id !== exceptId).map(i => i.n.toLowerCase()));
    if (!names.has(name.toLowerCase())) return name;
    const m = /^(.*?)(\.[^.]+)?$/.exec(name);
    const base = m[1], ext = m[2] || '';
    for (let i = 2; i < 10000; i++) {
      const cand = `${base} (${i})${ext}`;
      if (!names.has(cand.toLowerCase())) return cand;
    }
    return name;
  },

  /* --- изменения --- */
  mkdir(pid, name) {
    const it = { id: uid(), t: 'd', p: pid, n: this.uniqueName(pid, name), u: this.now(), c: Date.now() };
    this.man.items[it.id] = it; this.changed();
    return it;
  },
  rename(id, name) {
    const it = this.get(id); if (!it || id === 'root') return;
    name = name.trim().replace(/[\\/:*?"<>|]/g, '_');
    if (!name || name === it.n) return;
    it.n = this.uniqueName(it.p, name, id);
    if (it.t === 'f') { const m = /\.([a-z0-9]+)$/i.exec(it.n); it.x = m ? m[1].toLowerCase() : ''; }
    it.u = this.now(); this.changed();
  },
  move(ids, pid) {
    let moved = 0;
    for (const id of ids) {
      const it = this.get(id);
      if (!it || id === 'root' || it.p === pid) continue;
      if (it.t === 'd' && this.isInside(pid, id)) continue;
      it.p = pid; it.n = this.uniqueName(pid, it.n, id); it.u = this.now(); moved++;
    }
    if (moved) this.changed();
    return moved;
  },
  trash(ids) {
    for (const id of ids) {
      const it = this.get(id); if (!it || id === 'root') continue;
      it.tr = 1; it.u = this.now();
    }
    this.changed();
  },
  restore(ids) {
    for (const id of ids) {
      const it = this.get(id); if (!it) continue;
      const parent = this.get(it.p);
      if (!parent || parent.tr) it.p = 'root';
      it.tr = 0; it.n = this.uniqueName(it.p, it.n, id); it.u = this.now();
    }
    this.changed();
  },
  purge(ids) {
    const kill = [];
    for (const id of ids) {
      const it = this.get(id); if (!it || id === 'root') continue;
      kill.push(it, ...this.descendants(id));
    }
    const t = this.now();
    for (const it of kill) {
      delete this.man.items[it.id]; this.man.gone[it.id] = t;
      this.cache.delete(it.id);
    }
    this.changed();
    // блоки удаляются после фиксации манифеста; сбой не критичен
    kill.filter(i => i.t === 'f').forEach(i => this.store.deleteFile(i.id).catch(() => {}));
  },
  emptyTrash() { this.purge(this.trashed().map(i => i.id)); },

  setSession(s) { s.u = this.now(); this.man.session = s; this.markDirty(); },
  noteRecent(id) {
    const r = (this.man.session.recent || []).filter(x => x !== id);
    r.unshift(id); this.man.session.recent = r.slice(0, 8);
  },

  changed() { this.markDirty(); this.emit('items'); },
  markDirty() { this.dirty = true; this.scheduleSave(1200); },
  scheduleSave(ms) { clearTimeout(this._saveTimer); this._saveTimer = setTimeout(() => this.save(), ms); },

  /* --- сохранение манифеста с разрешением конфликтов --- */
  save(keepalive) {
    clearTimeout(this._saveTimer);
    if (!this.store) return Promise.resolve();
    if (this._saving) { this._again = true; return this._saving; }
    this._saving = (async () => {
      do {
        this._again = false;
        if (!this.dirty) break;
        this.setSync('saving');
        try { await this._pushOnce(keepalive); this.setSync('idle'); }
        catch (e) { this.setSync('error', e); this.scheduleSave(8000); break; }
      } while (this._again);
    })().finally(() => { this._saving = null; });
    return this._saving;
  },

  async _pushOnce(keepalive) {
    for (let i = 0; i < 5; i++) {
      const sealed = await DVCrypto.seal(this.key, te.encode(JSON.stringify(this.man)), 'manifest');
      this.dirty = false;
      const r = await this.store.putManifest(sealed, this.rev, keepalive);
      if (r.conflict) {
        this.dirty = true;
        const remote = JSON.parse(td.decode(await DVCrypto.open(this.key, r.data, 'manifest')));
        this.man = mergeMan(this.man, remote, true);
        this.rev = r.rev; this.emit('items');
        continue;
      }
      this.rev = r.rev; return;
    }
    this.dirty = true;
    throw new Error('Не удалось синхронизировать: конфликт версий.');
  },

  /* Дождаться завершения всех передач и сохранить манифест (завершение сеанса). */
  async flush() {
    for (let i = 0; i < 600 && this.transfers.some(t => t.state === 'run'); i++) await sleep(100);
    this.dirty = true;
    await this.save();
    if (this.syncState === 'error') throw new Error(this.syncError || 'Ошибка синхронизации');
  },

  /* --- получение изменений с других устройств --- */
  startPolling() {
    this.stopPolling();
    this._poll = setInterval(() => this.pull().catch(() => {}), 20000);
  },
  stopPolling() { clearInterval(this._poll); this._poll = null; },
  async pull() {
    if (!this.store || this._saving) return;
    const r = await this.store.getManifest(this.rev);
    if (r.state !== 'ok') return;
    const remote = JSON.parse(td.decode(await DVCrypto.open(this.key, r.data, 'manifest')));
    const merged = mergeMan(this.man, remote, true);
    this.rev = r.rev;
    const before = JSON.stringify(this.man.items);
    this.man = merged;
    if (JSON.stringify(merged.items) !== before) this.emit('items');
    if (JSON.stringify(merged.items) !== JSON.stringify(remote.items)) this.markDirty();
  },

  /* --- файлы --- */
  _track(t) { this.transfers.push(t); this.emit('transfers'); return t; },
  _untrack(t, ms) { setTimeout(() => { this.transfers = this.transfers.filter(x => x !== t); this.emit('transfers'); }, ms); },

  async _retry(fn, tries = 4) {
    let last;
    for (let i = 0; i < tries; i++) {
      try { return await fn(); } catch (e) { last = e; await sleep(400 * (i + 1)); }
    }
    throw last;
  },

  async upload(file, pid) {
    const fid = uid();
    const k = Math.max(1, Math.ceil(file.size / CHUNK));
    const t = this._track({ id: fid, name: file.name, size: file.size, done: 0, state: 'run', error: '' });
    try {
      let next = 0;
      const worker = async () => {
        while (true) {
          const n = next++; if (n >= k) return;
          const plain = new Uint8Array(await file.slice(n * CHUNK, (n + 1) * CHUNK).arrayBuffer());
          const sealed = await DVCrypto.seal(this.key, plain, `${fid}:${n}`);
          await this._retry(() => this.store.putChunk(fid, n, sealed));
          t.done += plain.length; this.emit('transfers');
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, k) }, worker));
      const m = /\.([a-z0-9]+)$/i.exec(file.name);
      const it = { id: fid, t: 'f', p: pid, n: this.uniqueName(pid, file.name), x: m ? m[1].toLowerCase() : '', s: file.size, k, u: this.now(), c: Date.now() };
      this.man.items[fid] = it;
      t.state = 'done'; t.done = t.size;
      this.changed(); this._untrack(t, 3500);
      return it;
    } catch (e) {
      t.state = 'error'; t.error = e.message || String(e);
      this.store.deleteFile(fid).catch(() => {});
      this.emit('transfers'); this._untrack(t, 12000);
      throw e;
    }
  },

  async readFile(id, onProgress) {
    const it = this.get(id);
    if (!it) throw new Error('Файл не найден.');
    const ck = id + ':' + it.u;
    if (this.cache.has(ck)) { const v = this.cache.get(ck); this.cache.delete(ck); this.cache.set(ck, v); return v; }
    const parts = new Array(it.k); let next = 0, done = 0;
    const worker = async () => {
      while (true) {
        const n = next++; if (n >= it.k) return;
        const ct = await this._retry(() => this.store.getChunk(id, n));
        parts[n] = await DVCrypto.open(this.key, ct, `${id}:${n}`);
        done++; if (onProgress) onProgress(done / it.k);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, it.k) }, worker));
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let off = 0; for (const p of parts) { out.set(p, off); off += p.length; }
    // небольшой кэш расшифрованных файлов (до ~120 МБ)
    this.cache.set(ck, out);
    let total = 0; for (const v of this.cache.values()) total += v.length;
    for (const key of this.cache.keys()) { if (total <= 120 * 1048576 || this.cache.size <= 1) break; total -= this.cache.get(key).length; this.cache.delete(key); }
    return out;
  },

  async download(id) {
    const it = this.get(id);
    const t = this._track({ id: 'd' + id, name: it.n, size: it.s, done: 0, state: 'run', error: '', down: true });
    try {
      const bytes = await this.readFile(id, p => { t.done = Math.round(it.s * p); this.emit('transfers'); });
      const url = URL.createObjectURL(new Blob([bytes]));
      const a = document.createElement('a'); a.href = url; a.download = it.n; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      t.state = 'done'; t.done = t.size; this.emit('transfers'); this._untrack(t, 2500);
    } catch (e) {
      t.state = 'error'; t.error = e.message; this.emit('transfers'); this._untrack(t, 12000);
      throw e;
    }
  }
};
