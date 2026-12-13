/* DocVault — окно проводника: навигация, виды, выделение, перенос, корзина, загрузка. */
'use strict';

class Explorer {
  constructor(win, st) {
    this.win = win;
    this.cwd = st.cwd || 'root';
    this.view = st.view || 'icons';
    this.sort = st.sort || { k: 'n', d: 1 };
    this.hist = [this.cwd]; this.hi = 0;
    this.sel = new Set(); this.anchor = null; this.filter = '';
    this.expanded = new Set(['root']);
    this.last = { id: null, t: 0 };
    this.build();
    this.render();
  }

  /* ---------- каркас ---------- */
  build() {
    const top = this.win.parts.top, cl = this.win.parts.client;
    top.innerHTML = `
      <div class="ex-bar">
        <button type="button" class="nb nb-back" title="Назад (Alt+←)">${ic('u-back', 14)}</button>
        <button type="button" class="nb nb-fwd" title="Вперёд (Alt+→)">${ic('u-fwd', 14)}</button>
        <button type="button" class="nb nb-up" title="На уровень выше (Backspace)">${ic('u-up', 14)}</button>
        <div class="addr" role="navigation"></div>
        <label class="srch">${ic('u-search', 14)}<input type="search" placeholder="Поиск" spellcheck="false" autocomplete="off"></label>
      </div>`;
    cl.innerHTML = `
      <div class="exp">
        <div class="exp-cmd"></div>
        <div class="exp-split">
          <div class="exp-navp"></div>
          <div class="exp-main" tabindex="0"><div class="exp-items"></div><div class="exp-empty" hidden></div></div>
        </div>
        <div class="exp-status"><span class="st-l"></span><span class="st-r"></span></div>
      </div>`;
    const q = s => $(s, this.win.node);
    this.el = {
      back: q('.nb-back'), fwd: q('.nb-fwd'), up: q('.nb-up'), addr: q('.addr'), search: q('.srch input'),
      cmd: q('.exp-cmd'), nav: q('.exp-navp'), main: q('.exp-main'), items: q('.exp-items'), empty: q('.exp-empty'),
      stL: q('.st-l'), stR: q('.st-r')
    };
    const e = this.el;
    e.back.addEventListener('click', () => this.go(-1));
    e.fwd.addEventListener('click', () => this.go(1));
    e.up.addEventListener('click', () => this.goUp());
    e.search.addEventListener('input', () => { this.filter = e.search.value; this.sel.clear(); this.renderMain(); this.renderStatus(); });
    e.search.addEventListener('keydown', ev => { if (ev.key === 'Escape') { e.search.value = ''; this.filter = ''; this.renderMain(); this.renderStatus(); } });
    e.addr.addEventListener('click', ev => { const s = ev.target.closest('[data-nav]'); if (s) this.navigate(s.dataset.nav); });
    e.nav.addEventListener('click', ev => {
      const chev = ev.target.closest('.nv-chev');
      if (chev) { const id = chev.parentElement.dataset.nav; this.expanded.has(id) ? this.expanded.delete(id) : this.expanded.add(id); this.renderNav(); return; }
      const r = ev.target.closest('[data-nav]'); if (r) this.navigate(r.dataset.nav);
    });
    this.bindMain();
    this.bindDrop(e.nav, '.nv-row');
    this.bindDrop(e.addr, '[data-nav]');
  }

  /* ---------- данные ---------- */
  isTrash() { return this.cwd === 'trash'; }

  items() {
    const f = this.filter.trim().toLowerCase();
    let list;
    if (this.isTrash()) { list = Vault.trashed(); if (f) list = list.filter(i => i.n.toLowerCase().includes(f)); }
    else if (f) list = Vault.search(this.cwd, f);
    else list = Vault.children(this.cwd);
    const { k, d } = this.sort;
    const key = i => k === 'u' ? i.u : k === 's' ? (i.t === 'd' ? -1 : i.s) : k === 't' ? typeName(i) : i.n;
    return list.sort((a, b) => {
      if (a.t !== b.t) return a.t === 'd' ? -1 : 1;
      const x = key(a), y = key(b);
      const c = typeof x === 'number' ? x - y : collator.compare(x, y);
      return (c || collator.compare(a.n, b.n)) * d;
    });
  }

  state() { return { cwd: this.cwd, view: this.view, sort: this.sort }; }
  destroy() {}

  /* ---------- навигация ---------- */
  navigate(id, push = true) {
    if (id !== 'trash') { const it = Vault.get(id); if (!it || it.t !== 'd' || it.tr) return; }
    if (id === this.cwd && push) return;
    this.cwd = id;
    if (push) { this.hist = this.hist.slice(0, this.hi + 1); this.hist.push(id); this.hi = this.hist.length - 1; }
    this.sel.clear(); this.anchor = null; this.filter = ''; this.el.search.value = '';
    this.render(); Desk.touch();
  }
  go(delta) {
    let i = this.hi + delta;
    while (i >= 0 && i < this.hist.length) {
      const id = this.hist[i];
      if (id === 'trash' || (Vault.get(id) && !Vault.get(id).tr)) { this.hi = i; this.navigate(id, false); return; }
      i += delta;
    }
  }
  goUp() {
    if (this.isTrash()) return;
    const it = Vault.get(this.cwd);
    if (it && it.p) this.navigate(it.p);
  }

  refresh() {
    if (!this.isTrash()) { const it = Vault.get(this.cwd); if (!it || it.tr) { this.cwd = 'root'; this.hist = ['root']; this.hi = 0; } }
    for (const id of [...this.sel]) if (!Vault.get(id) || (!!Vault.get(id).tr) !== this.isTrash()) this.sel.delete(id);
    this.render();
  }

  /* ---------- отрисовка ---------- */
  render() {
    const trash = this.isTrash();
    const cur = trash ? null : Vault.get(this.cwd);
    this.win.setTitle(trash ? 'Корзина' : cur.n, trash ? ic('i-bin', 16) : ic(this.cwd === 'root' ? 'i-docs' : 'i-folder', 16));
    this.el.search.placeholder = 'Поиск: ' + (trash ? 'Корзина' : cur.n);
    this.el.back.disabled = !this.hasHist(-1); this.el.fwd.disabled = !this.hasHist(1);
    this.el.up.disabled = trash || !cur || !cur.p;
    this.renderAddr(); this.renderNav(); this.renderCmd(); this.renderMain(); this.renderStatus();
  }
  hasHist(d) {
    for (let i = this.hi + d; i >= 0 && i < this.hist.length; i += d) {
      const id = this.hist[i]; if (id === 'trash' || (Vault.get(id) && !Vault.get(id).tr)) return true;
    }
    return false;
  }

  renderAddr() {
    let segs;
    if (this.isTrash()) segs = [{ id: 'trash', n: 'Корзина' }];
    else segs = Vault.path(this.cwd).map(i => ({ id: i.id, n: i.n }));
    this.el.addr.innerHTML = `<span class="addr-ico">${this.isTrash() ? ic('i-bin', 16) : ic('i-folder', 16)}</span>` +
      segs.map((s, i) => `${i ? `<span class="addr-sep">${ic('u-chev', 10)}</span>` : '<span class="addr-sep">' + ic('u-chev', 10) + '</span>'}<span class="addr-seg" data-nav="${s.id}">${escapeHtml(s.n)}</span>`).join('');
  }

  renderNav() {
    if (!this.isTrash()) Vault.path(this.cwd).slice(0, -1).forEach(i => this.expanded.add(i.id));
    const row = (id, name, icon, depth, hasKids, open) => `
      <div class="nv-row ${this.cwd === id ? 'cur' : ''}" data-nav="${id}" style="padding-left:${6 + depth * 14}px">
        <span class="nv-chev ${hasKids ? (open ? 'open' : '') : 'none'}">${hasKids ? ic('u-chev', 10) : ''}</span>${icon}<span class="nv-t">${escapeHtml(name)}</span></div>`;
    const tree = (pid, depth) => {
      let h = '';
      Vault.children(pid).filter(i => i.t === 'd').sort((a, b) => collator.compare(a.n, b.n)).forEach(f => {
        const kids = Vault.children(f.id).some(i => i.t === 'd'), open = this.expanded.has(f.id);
        h += row(f.id, f.n, ic('i-folder', 16), depth, kids, open);
        if (kids && open) h += tree(f.id, depth + 1);
      });
      return h;
    };
    const rootKids = Vault.children('root').some(i => i.t === 'd');
    this.el.nav.innerHTML = `<div class="nv-h">Библиотеки</div>` +
      row('root', Vault.get('root').n, ic('i-docs', 16), 0, rootKids, this.expanded.has('root')) +
      (this.expanded.has('root') ? tree('root', 1) : '') +
      `<div class="nv-h">Система</div>` + row('trash', 'Корзина', ic(Vault.trashed().length ? 'i-bin-full' : 'i-bin', 16), 0, false, false);
  }

  renderCmd() {
    const c = this.el.cmd;
    const btn = (id, icon, label, drop) => `<button type="button" class="cb" data-c="${id}">${icon ? ic(icon, 16) : ''}<span>${label}</span>${drop ? ic('u-down', 10, 'cb-d') : ''}</button>`;
    if (this.isTrash()) {
      c.innerHTML = btn('restore', 'u-restore', 'Восстановить') + btn('purge', 'u-trash', 'Удалить навсегда') + btn('empty', null, 'Очистить корзину') + '<span class="cmd-sp"></span>' + btn('view', 'u-grid', 'Вид', true);
    } else {
      c.innerHTML = btn('org', null, 'Упорядочить', true) + `<span class="cmd-sep"></span>` + btn('open', 'u-open', 'Открыть') + btn('up', 'u-upload', 'Загрузить', true) +
        btn('newf', 'u-newfolder', 'Новая папка') + btn('dl', 'u-download', 'Скачать') + '<span class="cmd-sp"></span>' + btn('view', 'u-grid', 'Вид', true);
    }
    $$('.cb', c).forEach(b => b.addEventListener('click', () => this.cmd(b.dataset.c, b)));
    this.updateCmd();
  }
  updateCmd() {
    const n = this.sel.size, files = [...this.sel].filter(id => Vault.get(id) && Vault.get(id).t === 'f').length;
    const set = (id, on) => { const b = $(`[data-c="${id}"]`, this.el.cmd); if (b) b.disabled = !on; };
    set('open', n === 1); set('dl', files > 0); set('restore', n > 0); set('purge', n > 0); set('empty', Vault.trashed().length > 0);
  }

  cmd(c, btn) {
    const r = btn.getBoundingClientRect();
    switch (c) {
      case 'org': UI.menu(r.left, r.bottom, this.orgItems()); break;
      case 'open': this.openSel(); break;
      case 'up': UI.menu(r.left, r.bottom, [
        { label: 'Файлы…', icon: 'u-upload', onClick: () => Desk.pickUpload(this.cwd, false) },
        { label: 'Папку…', icon: 'u-newfolder', onClick: () => Desk.pickUpload(this.cwd, true) }]); break;
      case 'newf': this.newFolder(); break;
      case 'dl': this.downloadSel(); break;
      case 'view': UI.menu(r.left, r.bottom, this.viewItems()); break;
      case 'restore': this.restoreSel(); break;
      case 'purge': this.purgeSel(); break;
      case 'empty': this.emptyTrash(); break;
    }
  }

  viewItems() {
    const v = (k, label, icon) => ({ label, icon, checked: this.view === k, onClick: () => { this.view = k; this.renderMain(); Desk.touch(); } });
    return [v('icons', 'Крупные значки', 'u-grid'), v('list', 'Список', 'u-list'), v('details', 'Таблица', 'u-details')];
  }
  orgItems() {
    const n = this.sel.size;
    return [
      { label: 'Вырезать', icon: 'u-cut', hint: 'Ctrl+X', disabled: !n, onClick: () => this.cut() },
      { label: 'Вставить', icon: 'u-paste', hint: 'Ctrl+V', disabled: !(Desk.clip && Desk.clip.length), onClick: () => this.paste() },
      { sep: true },
      { label: 'Переименовать', icon: 'u-rename', hint: 'F2', disabled: n !== 1, onClick: () => this.renameSel() },
      { label: 'Удалить', icon: 'u-trash', hint: 'Del', disabled: !n, onClick: () => this.trashSel() },
      { sep: true },
      { label: 'Выделить все', hint: 'Ctrl+A', onClick: () => this.selectAll() }
    ];
  }

  renderMain() {
    const list = this.items();
    this.list = list;
    const it = this.el.items;
    it.className = 'exp-items view-' + this.view;
    const clip = new Set(Desk.clip || []);
    let h = '';
    if (this.view === 'details') {
      const arrow = k => this.sort.k === k ? `<i class="sa">${this.sort.d > 0 ? '▲' : '▼'}</i>` : '';
      h += `<div class="dh"><span data-s="n">Имя${arrow('n')}</span><span data-s="u">${this.isTrash() ? 'Удалён / изменён' : 'Дата изменения'}${arrow('u')}</span><span data-s="t">Тип${arrow('t')}</span><span data-s="s" class="r">Размер${arrow('s')}</span></div>`;
    }
    for (const i of list) {
      const sel = this.sel.has(i.id) ? ' sel' : '', cut = clip.has(i.id) ? ' cut' : '';
      if (this.view === 'icons') h += `<div class="it${sel}${cut}" data-id="${i.id}" data-t="${i.t}" draggable="true" title="${escapeHtml(i.n)}"><div class="it-i">${itemIcon(i, 48)}</div><div class="it-n">${escapeHtml(i.n)}</div></div>`;
      else if (this.view === 'list') h += `<div class="it${sel}${cut}" data-id="${i.id}" data-t="${i.t}" draggable="true" title="${escapeHtml(i.n)}">${itemIcon(i, 16)}<span class="it-n">${escapeHtml(i.n)}</span></div>`;
      else h += `<div class="it${sel}${cut}" data-id="${i.id}" data-t="${i.t}" draggable="true"><span class="c-n">${itemIcon(i, 16)}<span class="it-n">${escapeHtml(i.n)}</span></span><span class="c-d">${fmtDate(i.u)}</span><span class="c-t">${escapeHtml(typeName(i))}</span><span class="c-s r">${i.t === 'f' ? fmtSize(i.s) : ''}</span></div>`;
    }
    it.innerHTML = h;
    const empty = this.el.empty;
    empty.hidden = list.length > 0;
    if (!list.length) empty.textContent = this.filter.trim() ? 'Совпадений не найдено.' : (this.isTrash() ? 'Корзина пуста.' : 'Эта папка пуста. Перетащите сюда файлы или нажмите «Загрузить».');
    $$('.dh span', it).forEach(s => s.addEventListener('click', () => {
      const k = s.dataset.s; this.sort = { k, d: this.sort.k === k ? -this.sort.d : 1 }; this.renderMain(); Desk.touch();
    }));
  }

  refreshSel() {
    $$('.it', this.el.items).forEach(n => n.classList.toggle('sel', this.sel.has(n.dataset.id)));
    this.renderStatus(); this.updateCmd();
  }

  renderStatus() {
    const list = this.list || [], n = this.sel.size;
    if (n) {
      let size = 0, files = 0; this.sel.forEach(id => { const i = Vault.get(id); if (i && i.t === 'f') { size += i.s; files++; } });
      this.el.stL.textContent = `Выбрано элементов: ${n}`;
      this.el.stR.textContent = files ? `Размер: ${fmtSize(size)}` : '';
    } else {
      this.el.stL.textContent = this.filter.trim() ? `Найдено элементов: ${list.length}` : `Элементов: ${list.length}`;
      this.el.stR.textContent = Vault.mode === 'local' ? 'Локальный режим' : '';
    }
  }

  /* ---------- выделение и действия мышью ---------- */
  bindMain() {
    const m = this.el.main;
    m.addEventListener('click', ev => {
      const node = ev.target.closest('.it');
      if (!node) { if (!ev.target.closest('.dh')) { this.sel.clear(); this.refreshSel(); } return; }
      const id = node.dataset.id, multi = ev.ctrlKey || ev.metaKey;
      if (multi) { this.sel.has(id) ? this.sel.delete(id) : this.sel.add(id); this.anchor = id; }
      else if (ev.shiftKey && this.anchor) {
        const ids = this.list.map(i => i.id), a = ids.indexOf(this.anchor), b = ids.indexOf(id);
        this.sel = new Set(ids.slice(Math.min(a, b), Math.max(a, b) + 1));
      } else { this.sel = new Set([id]); this.anchor = id; }
      this.refreshSel();
      const now = Date.now();
      if (!multi && !ev.shiftKey && this.last.id === id && now - this.last.t < 450) { this.last = { id: null, t: 0 }; this.open(id); }
      else this.last = { id, t: now };
    });
    m.addEventListener('contextmenu', ev => {
      ev.preventDefault();
      const node = ev.target.closest('.it');
      if (node) { if (!this.sel.has(node.dataset.id)) { this.sel = new Set([node.dataset.id]); this.anchor = node.dataset.id; this.refreshSel(); } UI.menu(ev.clientX, ev.clientY, this.itemMenu()); }
      else { this.sel.clear(); this.refreshSel(); UI.menu(ev.clientX, ev.clientY, this.bgMenu()); }
    });
    m.addEventListener('dragstart', ev => {
      const node = ev.target.closest('.it'); if (!node) return;
      if (!this.sel.has(node.dataset.id)) { this.sel = new Set([node.dataset.id]); this.refreshSel(); }
      Explorer.dragIds = [...this.sel]; Explorer.dragTrash = this.isTrash();
      ev.dataTransfer.setData('application/x-docvault', '1'); ev.dataTransfer.effectAllowed = 'move';
    });
    m.addEventListener('dragend', () => { Explorer.dragIds = null; $$('.drop', this.win.node).forEach(n => n.classList.remove('drop')); m.classList.remove('drop-on'); });
    this.bindDrop(m, '.it[data-t="d"]', true);
  }

  /* Цели для переноса: папки в списке, дерево, адресная строка, пустое место окна (загрузка файлов). */
  bindDrop(host, selector, isMain) {
    const accepts = ev => (Explorer.dragIds && !Explorer.dragTrash) || ev.dataTransfer.types.includes('Files');
    const targetOf = ev => {
      const n = ev.target.closest(selector);
      if (n) return n.dataset.id || n.dataset.nav;
      return isMain ? this.cwd : null;
    };
    host.addEventListener('dragover', ev => {
      if (!accepts(ev)) return;
      const t = targetOf(ev); if (!t) return;
      if (t === 'trash' && ev.dataTransfer.types.includes('Files')) return;
      if (t === 'trash' && Explorer.dragTrash) return;
      if (this.isTrash() && isMain && !ev.target.closest('.it')) return;
      ev.preventDefault(); ev.dataTransfer.dropEffect = Explorer.dragIds ? 'move' : 'copy';
      $$('.drop', this.win.node).forEach(n => n.classList.remove('drop'));
      const n = ev.target.closest(selector);
      if (n) n.classList.add('drop'); else if (isMain) this.el.main.classList.add('drop-on');
    });
    host.addEventListener('dragleave', ev => { if (!host.contains(ev.relatedTarget)) { $$('.drop', this.win.node).forEach(n => n.classList.remove('drop')); this.el.main.classList.remove('drop-on'); } });
    host.addEventListener('drop', async ev => {
      const t = targetOf(ev); if (!t) return;
      $$('.drop', this.win.node).forEach(n => n.classList.remove('drop')); this.el.main.classList.remove('drop-on');
      if (Explorer.dragIds) {
        ev.preventDefault(); ev.stopPropagation();
        const ids = Explorer.dragIds; Explorer.dragIds = null;
        if (t === 'trash') { if (!Explorer.dragTrash) Vault.trash(ids); }
        else if (!Explorer.dragTrash) Vault.move(ids, t);
      } else if (ev.dataTransfer.types.includes('Files') && t !== 'trash') {
        ev.preventDefault(); ev.stopPropagation();
        Desk.ingest(await Desk.collectDrop(ev.dataTransfer), t);
      }
    });
  }

  /* ---------- меню ---------- */
  itemMenu() {
    const ids = [...this.sel], n = ids.length, files = ids.filter(id => Vault.get(id).t === 'f').length;
    if (this.isTrash()) return [
      { label: 'Восстановить', icon: 'u-restore', onClick: () => this.restoreSel() },
      { sep: true },
      { label: 'Удалить навсегда', icon: 'u-trash', onClick: () => this.purgeSel() }];
    return [
      { label: 'Открыть', icon: 'u-open', bold: true, disabled: n !== 1, onClick: () => this.openSel() },
      { label: 'Скачать', icon: 'u-download', disabled: !files, onClick: () => this.downloadSel() },
      { sep: true },
      { label: 'Вырезать', icon: 'u-cut', onClick: () => this.cut() },
      { sep: true },
      { label: 'Переименовать', icon: 'u-rename', hint: 'F2', disabled: n !== 1, onClick: () => this.renameSel() },
      { label: 'Удалить', icon: 'u-trash', hint: 'Del', onClick: () => this.trashSel() }];
  }
  bgMenu() {
    if (this.isTrash()) return [{ label: 'Очистить корзину', icon: 'u-trash', disabled: !Vault.trashed().length, onClick: () => this.emptyTrash() }, { sep: true }, ...this.viewItems()];
    return [
      { label: 'Вставить', icon: 'u-paste', disabled: !(Desk.clip && Desk.clip.length), onClick: () => this.paste() },
      { sep: true },
      { label: 'Новая папка', icon: 'u-newfolder', onClick: () => this.newFolder() },
      { label: 'Загрузить файлы…', icon: 'u-upload', onClick: () => Desk.pickUpload(this.cwd, false) },
      { label: 'Загрузить папку…', icon: 'u-upload', onClick: () => Desk.pickUpload(this.cwd, true) },
      { sep: true },
      ...this.viewItems()];
  }

  /* ---------- операции ---------- */
  open(id) {
    const it = Vault.get(id); if (!it) return;
    if (this.isTrash()) { UI.alert('Корзина', 'Элементы в корзине нельзя открыть. Сначала восстановите их.', 'info'); return; }
    if (it.t === 'd') this.navigate(id); else Desk.openFile(id);
  }
  openSel() { if (this.sel.size === 1) this.open([...this.sel][0]); }

  async newFolder() {
    const name = await UI.prompt('Новая папка', 'Введите имя папки:', 'Новая папка', false);
    if (name == null || !name.trim()) return;
    const f = Vault.mkdir(this.cwd, name.trim().replace(/[\\/:*?"<>|]/g, '_'));
    this.sel = new Set([f.id]); this.refresh();
  }
  async renameSel() {
    if (this.sel.size !== 1 || this.isTrash()) return;
    const id = [...this.sel][0], it = Vault.get(id);
    const name = await UI.prompt('Переименовать', 'Новое имя:', it.n, it.t === 'f');
    if (name == null) return;
    Vault.rename(id, name);
  }
  trashSel() { if (this.sel.size && !this.isTrash()) { Vault.trash([...this.sel]); this.sel.clear(); } }
  restoreSel() { if (this.sel.size) { Vault.restore([...this.sel]); this.sel.clear(); } }
  async purgeSel() {
    const n = this.sel.size; if (!n) return;
    const ok = await UI.confirm('Удаление', n === 1 ? `Удалить «${Vault.get([...this.sel][0]).n}» навсегда? Это действие нельзя отменить.` : `Удалить выбранные элементы (${n}) навсегда? Это действие нельзя отменить.`, 'Удалить');
    if (ok) { Vault.purge([...this.sel]); this.sel.clear(); }
  }
  async emptyTrash() {
    const n = Vault.trashed().length; if (!n) return;
    if (await UI.confirm('Очистка корзины', `Удалить навсегда все элементы корзины (${n})? Это действие нельзя отменить.`, 'Очистить')) { Vault.emptyTrash(); this.sel.clear(); }
  }
  cut() { if (this.sel.size) { Desk.clip = [...this.sel]; Desk.state.wins.forEach(w => w.api && w.api.renderMain && w.api.renderMain()); } }
  paste() {
    const ids = (Desk.clip || []).filter(id => Vault.get(id)); if (!ids.length || this.isTrash()) return;
    Vault.move(ids, this.cwd); Desk.clip = null; this.sel = new Set(ids);
    Desk.state.wins.forEach(w => w.api && w.api.renderMain && w.api.renderMain());
  }
  selectAll() { this.sel = new Set(this.list.map(i => i.id)); this.refreshSel(); }
  async downloadSel() {
    const ids = [...this.sel].filter(id => Vault.get(id) && Vault.get(id).t === 'f');
    for (const id of ids) { try { await Vault.download(id); } catch (e) { UI.balloon('Не удалось скачать файл', e.message, 'error'); } }
  }

  onKey(e) {
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'a') { e.preventDefault(); this.selectAll(); }
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'x') { e.preventDefault(); this.cut(); }
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'v') { e.preventDefault(); this.paste(); }
    else if (k === 'Enter') { e.preventDefault(); this.openSel(); }
    else if (k === 'Delete') { e.preventDefault(); this.isTrash() ? this.purgeSel() : this.trashSel(); }
    else if (k === 'F2') { e.preventDefault(); this.renameSel(); }
    else if (k === 'Backspace') { e.preventDefault(); this.goUp(); }
    else if (e.altKey && k === 'ArrowLeft') { e.preventDefault(); this.go(-1); }
    else if (e.altKey && k === 'ArrowRight') { e.preventDefault(); this.go(1); }
    else if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(k) && this.list && this.list.length) {
      e.preventDefault();
      const ids = this.list.map(i => i.id); let i = ids.indexOf(this.anchor);
      i = i < 0 ? 0 : Math.max(0, Math.min(ids.length - 1, i + ((k === 'ArrowRight' || k === 'ArrowDown') ? 1 : -1)));
      this.anchor = ids[i]; this.sel = new Set([ids[i]]); this.refreshSel();
      const n = $(`.it[data-id="${ids[i]}"]`, this.el.items); if (n) n.scrollIntoView({ block: 'nearest' });
    }
  }
}
Explorer.dragIds = null;
Explorer.dragTrash = false;
