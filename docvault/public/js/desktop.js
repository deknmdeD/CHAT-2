/* DocVault — рабочий стол: бесконечный холст, оконный менеджер, панель задач, меню «Пуск».
   Окна могут быть привязаны к холсту (двигаются и масштабируются вместе с ним)
   либо откреплены (остаются на экране). Любое окно можно развернуть на весь экран. */
'use strict';

const Desk = (() => {
  const S = {
    wins: new Map(), view: { x: 0, y: 0, z: 1 }, zTop: 10, activeId: null,
    pinNew: true, clip: null, saveTimer: null, hiddenBeforeShow: null, ready: false
  };
  const MIN_W = 340, MIN_H = 220, ZMIN = 0.2, ZMAX = 2.5, GRID = 48;
  let elDesk, elCanvas, elWorld, elScreen, elTasks, elStart;

  const deskSize = () => ({ w: elDesk.clientWidth, h: elDesk.clientHeight });
  const isSmall = () => deskSize().w < 760;

  /* ======================= Вид холста ======================= */
  function applyView() {
    const v = S.view;
    elWorld.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.z})`;
    const g = GRID * v.z;
    elCanvas.style.backgroundSize = `${g}px ${g}px, ${g}px ${g}px`;
    elCanvas.style.backgroundPosition = `${v.x}px ${v.y}px, ${v.x}px ${v.y}px`;
    $('#trayZoom').textContent = Math.round(v.z * 100) + '%';
  }

  function zoomAt(cx, cy, factor) {
    const v = S.view, nz = Math.max(ZMIN, Math.min(ZMAX, v.z * factor));
    if (nz === v.z) return;
    const k = nz / v.z;
    v.x = cx - (cx - v.x) * k; v.y = cy - (cy - v.y) * k; v.z = nz;
    applyView(); queueSave();
  }

  function resetView() { S.view = { x: 0, y: 0, z: 1 }; applyView(); queueSave(); }

  function fitAll() {
    const ws = [...S.wins.values()].filter(w => w.pinned && !w.min && !w.max);
    if (!ws.length) return resetView();
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    ws.forEach(w => { x1 = Math.min(x1, w.x); y1 = Math.min(y1, w.y); x2 = Math.max(x2, w.x + w.w); y2 = Math.max(y2, w.y + w.h); });
    const { w, h } = deskSize(), pad = 60;
    const z = Math.max(ZMIN, Math.min(1.2, (w - pad * 2) / (x2 - x1), (h - pad * 2) / (y2 - y1)));
    S.view = { z, x: (w - (x2 - x1) * z) / 2 - x1 * z, y: (h - (y2 - y1) * z) / 2 - y1 * z };
    applyView(); queueSave();
  }

  function initCanvasInput() {
    const pointers = new Map(); let pan = null, pinch = null;
    const startPan = (x, y) => { pan = { sx: x, sy: y, vx: S.view.x, vy: S.view.y }; };

    elCanvas.addEventListener('pointerdown', e => {
      if (e.button === 2) return;
      closeStart(); UI.closeMenu(); clearIconSel();
      elCanvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) startPan(e.clientX, e.clientY);
      else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: S.view.z, vx: S.view.x, vy: S.view.y, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
        pan = null;
      }
      elCanvas.classList.add('panning');
    });
    elCanvas.addEventListener('pointermove', e => {
      const p = pointers.get(e.pointerId); if (!p) return;
      p.x = e.clientX; p.y = e.clientY;
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const nz = Math.max(ZMIN, Math.min(ZMAX, pinch.z * d / pinch.d)), k = nz / pinch.z;
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        S.view.z = nz; S.view.x = cx - (pinch.cx - pinch.vx) * k; S.view.y = cy - (pinch.cy - pinch.vy) * k;
        applyView();
      } else if (pan) {
        S.view.x = pan.vx + (e.clientX - pan.sx); S.view.y = pan.vy + (e.clientY - pan.sy);
        applyView();
      }
    });
    const end = e => {
      if (!pointers.delete(e.pointerId)) return;
      pinch = null;
      if (pointers.size === 1) { const [r] = pointers.values(); startPan(r.x, r.y); }
      else { pan = null; elCanvas.classList.remove('panning'); queueSave(); }
    };
    elCanvas.addEventListener('pointerup', end);
    elCanvas.addEventListener('pointercancel', end);

    // панорамирование средней кнопкой мыши над любым окном
    elDesk.addEventListener('pointerdown', e => {
      if (e.button !== 1) return;
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY, vx = S.view.x, vy = S.view.y;
      const mv = ev => { S.view.x = vx + ev.clientX - sx; S.view.y = vy + ev.clientY - sy; applyView(); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); queueSave(); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });

    elDesk.addEventListener('wheel', e => {
      const inScreen = elScreen.contains(e.target) && e.target !== elScreen;
      if (e.ctrlKey) {
        e.preventDefault();
        if (inScreen) return;
        const r = elDesk.getBoundingClientRect();
        zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0105)));
      } else if (e.target === elCanvas) {
        e.preventDefault();
        S.view.x -= e.deltaX; S.view.y -= e.deltaY; applyView(); queueSave();
      }
    }, { passive: false });

    elCanvas.addEventListener('dblclick', fitAll);
    elCanvas.addEventListener('contextmenu', e => {
      e.preventDefault();
      UI.menu(e.clientX, e.clientY, [
        { label: 'Открыть «Документы»', icon: 'u-open', onClick: () => openExplorer('root') },
        { label: 'Открыть «Корзину»', icon: 'u-trash', onClick: () => openExplorer('trash') },
        { sep: true },
        { label: 'Показать все окна на холсте', icon: 'u-fit', onClick: fitAll },
        { label: 'Вернуть вид 100%', onClick: resetView },
        { label: 'Новые окна привязывать к холсту', checked: S.pinNew, onClick: togglePinNew },
        { sep: true },
        { label: 'Свернуть все окна', icon: 'u-desktop', onClick: () => minimizeAll(true) }
      ]);
    });
  }

  /* ======================= Окна ======================= */
  function defGeom(type) {
    const { w: dw, h: dh } = deskSize();
    const sw = type === 'viewer' ? 940 : 860, sh = type === 'viewer' ? 660 : 540;
    return { sw: Math.min(sw, dw - 24), sh: Math.min(sh, dh - 20) };
  }

  function createWin(def) {
    const type = def.type;
    const w = {
      id: def.id || uid(), type, ref: def.ref || null,
      pinned: def.pinned != null ? def.pinned : S.pinNew,
      x: 0, y: 0, w: 0, h: 0, max: !!def.max, min: !!def.min, z: def.z || ++S.zTop, api: null
    };
    S.zTop = Math.max(S.zTop, w.z);
    const { sw, sh } = defGeom(type);
    if (def.w) { w.x = def.x; w.y = def.y; w.w = def.w; w.h = def.h; }
    else {
      const k = w.pinned ? S.view.z : 1, off = (S.wins.size % 8) * 30, d = deskSize();
      w.w = sw / k; w.h = sh / k;
      const cx = (d.w / 2 - (w.pinned ? S.view.x : 0)) / k, cy = (d.h / 2 - (w.pinned ? S.view.y : 0)) / k;
      w.x = cx - w.w / 2 + off / k - 60 / k; w.y = cy - w.h / 2 + off / k - 30 / k;
    }
    if (!w.pinned) {
      const d = deskSize();
      w.x = Math.max(-w.w + 140, Math.min(d.w - 140, w.x)); w.y = Math.max(0, Math.min(d.h - 40, w.y));
    }
    if (isSmall()) w.max = true;

    const n = document.createElement('div');
    n.className = `win glass opening ${type === 'viewer' ? 'is-viewer' : 'is-explorer'}`;
    n.dataset.id = w.id;
    n.innerHTML = `
      <div class="win-title">
        <span class="win-ico"></span><span class="win-text"></span>
        <div class="win-btns">
          <button type="button" class="wb wb-pin" tabindex="-1"></button>
          <button type="button" class="wb wb-min" tabindex="-1" title="Свернуть">${ic('u-min', 14)}</button>
          <button type="button" class="wb wb-max" tabindex="-1"></button>
          <button type="button" class="wb wb-close" tabindex="-1" title="Закрыть">${ic('u-close', 14)}</button>
        </div>
      </div>
      <div class="win-top"></div>
      <div class="win-client"></div>
      ${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(d => `<i class="rs rs-${d}" data-d="${d}"></i>`).join('')}`;
    w.node = n;
    w.parts = { ico: $('.win-ico', n), text: $('.win-text', n), top: $('.win-top', n), client: $('.win-client', n), pin: $('.wb-pin', n), max: $('.wb-max', n) };
    w.setTitle = (text, iconHtml) => {
      w.parts.text.textContent = text;
      if (iconHtml != null) w.parts.ico.innerHTML = iconHtml;
      w.title = text; w.iconHtml = iconHtml != null ? iconHtml : w.iconHtml;
      if (w.task) { $('.task-t', w.task).textContent = text; $('.task-i', w.task).innerHTML = w.iconHtml || ''; }
    };
    S.wins.set(w.id, w);
    bindWin(w);
    syncWinChrome(w);
    placeWin(w);
    makeTask(w);
    setTimeout(() => n.classList.remove('opening'), 220);
    return w;
  }

  function bindWin(w) {
    const n = w.node;
    n.addEventListener('pointerdown', () => focusWin(w.id), true);
    ['pointerdown', 'dblclick'].forEach(t => $('.win-btns', n).addEventListener(t, e => e.stopPropagation()));
    $('.wb-min', n).addEventListener('click', () => setMin(w, true));
    w.parts.max.addEventListener('click', () => toggleMax(w));
    $('.wb-close', n).addEventListener('click', () => closeWin(w.id));
    w.parts.pin.addEventListener('click', () => togglePin(w));
    const tb = $('.win-title', n);
    tb.addEventListener('dblclick', () => toggleMax(w));
    tb.addEventListener('pointerdown', e => {
      if (e.button !== 0 || w.max) return;
      e.preventDefault();
      const sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y, k = w.pinned ? S.view.z : 1, d = deskSize();
      document.body.classList.add('dragging');
      const mv = ev => {
        w.x = ox + (ev.clientX - sx) / k; w.y = oy + (ev.clientY - sy) / k;
        if (!w.pinned) { w.x = Math.max(-w.w + 140, Math.min(d.w - 140, w.x)); w.y = Math.max(0, Math.min(d.h - 40, w.y)); }
        applyGeom(w);
      };
      const up = () => { document.body.classList.remove('dragging'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); queueSave(); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    });
    $$('.rs', n).forEach(h => h.addEventListener('pointerdown', e => {
      if (e.button !== 0 || w.max) return;
      e.preventDefault(); e.stopPropagation();
      const dir = h.dataset.d, sx = e.clientX, sy = e.clientY, g = { x: w.x, y: w.y, w: w.w, h: w.h }, k = w.pinned ? S.view.z : 1;
      const minW = MIN_W / k, minH = MIN_H / k;
      document.body.classList.add('dragging');
      const mv = ev => {
        const dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k;
        let { x, y, w: ww, h: hh } = g;
        if (dir.includes('e')) ww = Math.max(minW, g.w + dx);
        if (dir.includes('s')) hh = Math.max(minH, g.h + dy);
        if (dir.includes('w')) { ww = Math.max(minW, g.w - dx); x = g.x + (g.w - ww); }
        if (dir.includes('n')) { hh = Math.max(minH, g.h - dy); y = g.y + (g.h - hh); }
        Object.assign(w, { x, y, w: ww, h: hh }); applyGeom(w);
      };
      const up = () => { document.body.classList.remove('dragging'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); queueSave(); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
    }));
  }

  function applyGeom(w) {
    const s = w.node.style;
    if (w.max) { s.left = '0'; s.top = '0'; s.width = '100%'; s.height = '100%'; }
    else { s.left = w.x + 'px'; s.top = w.y + 'px'; s.width = w.w + 'px'; s.height = w.h + 'px'; }
    s.zIndex = w.z;
  }

  function placeWin(w) {
    const host = (w.max || !w.pinned) ? elScreen : elWorld;
    if (w.node.parentElement !== host) {
      const media = $$('video,audio', w.node).filter(m => !m.paused);
      host.appendChild(w.node);
      media.forEach(m => m.play().catch(() => {}));
    }
    applyGeom(w);
    w.node.classList.toggle('min', w.min);
    w.node.classList.toggle('max', w.max);
    w.node.classList.toggle('pinned', w.pinned);
  }

  function syncWinChrome(w) {
    w.parts.pin.innerHTML = ic(w.pinned ? 'u-pin' : 'u-unpin', 13);
    w.parts.pin.title = w.pinned ? 'Открепить от холста (окно останется на экране)' : 'Привязать к холсту (окно будет двигаться вместе с ним)';
    w.parts.pin.classList.toggle('on', w.pinned);
    w.parts.max.innerHTML = ic(w.max ? 'u-rest' : 'u-max', 14);
    w.parts.max.title = w.max ? 'Свернуть в окно' : 'Развернуть';
  }

  function focusWin(id) {
    const w = S.wins.get(id); if (!w) return;
    {
      S.wins.forEach(o => { o.node.classList.toggle('active', o === w); if (o.task) o.task.classList.toggle('active', o === w); });
      if (S.activeId !== id || w.z < S.zTop) { w.z = ++S.zTop; w.node.style.zIndex = w.z; }
      S.activeId = id;
      closeStart();
    }
  }

  function setMin(w, min) {
    w.min = min;
    w.node.classList.toggle('min', min);
    if (min) {
      if (S.activeId === w.id) {
        S.activeId = null; w.task && w.task.classList.remove('active'); w.node.classList.remove('active');
        const next = [...S.wins.values()].filter(o => !o.min).sort((a, b) => b.z - a.z)[0];
        if (next) focusWin(next.id);
      }
    } else focusWin(w.id);
    w.task && w.task.classList.toggle('minimized', min);
    queueSave();
  }

  function toggleMax(w) {
    w.max = !w.max; syncWinChrome(w); placeWin(w); focusWin(w.id); queueSave();
  }

  function togglePin(w) {
    const z = S.view.z;
    if (w.pinned) { w.x = w.x * z + S.view.x; w.y = w.y * z + S.view.y; w.w *= z; w.h *= z; w.pinned = false; }
    else { w.x = (w.x - S.view.x) / z; w.y = (w.y - S.view.y) / z; w.w /= z; w.h /= z; w.pinned = true; }
    syncWinChrome(w); placeWin(w); focusWin(w.id); queueSave();
  }

  function closeWin(id) {
    const w = S.wins.get(id); if (!w) return;
    try { w.api && w.api.destroy && w.api.destroy(); } catch (e) { console.error(e); }
    w.node.remove(); w.task && w.task.remove();
    S.wins.delete(id);
    if (S.activeId === id) {
      S.activeId = null;
      const next = [...S.wins.values()].filter(o => !o.min).sort((a, b) => b.z - a.z)[0];
      if (next) focusWin(next.id);
    }
    queueSave();
  }

  function minimizeAll(min) {
    if (min) { S.hiddenBeforeShow = [...S.wins.values()].filter(w => !w.min).map(w => w.id); S.wins.forEach(w => { w.min = true; w.node.classList.add('min'); w.task && w.task.classList.add('minimized'); }); S.activeId = null; $$('.win.active').forEach(n => n.classList.remove('active')); $$('.task.active').forEach(n => n.classList.remove('active')); }
    else { (S.hiddenBeforeShow || []).forEach(id => { const w = S.wins.get(id); if (w) { w.min = false; w.node.classList.remove('min'); w.task && w.task.classList.remove('minimized'); } }); S.hiddenBeforeShow = null; const top = [...S.wins.values()].filter(o => !o.min).sort((a, b) => b.z - a.z)[0]; if (top) focusWin(top.id); }
    queueSave();
  }

  function togglePinNew() { S.pinNew = !S.pinNew; syncPinNew(); queueSave(); }
  function syncPinNew() {
    const b = $('#trayPin');
    b.classList.toggle('on', S.pinNew);
    b.innerHTML = ic(S.pinNew ? 'u-pin' : 'u-unpin', 14);
    b.title = S.pinNew ? 'Новые окна привязываются к холсту (нажмите, чтобы открывать поверх холста)' : 'Новые окна открываются поверх холста (нажмите, чтобы привязывать к холсту)';
  }

  /* ======================= Панель задач ======================= */
  function makeTask(w) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'task'; b.dataset.id = w.id;
    b.innerHTML = `<span class="task-i"></span><span class="task-t"></span>`;
    b.addEventListener('click', () => {
      if (w.min) setMin(w, false);
      else if (S.activeId === w.id) setMin(w, true);
      else focusWin(w.id);
    });
    b.addEventListener('auxclick', e => { if (e.button === 1) closeWin(w.id); });
    elTasks.appendChild(b);
    w.task = b;
  }

  function updateClock() {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    $('#clockT').textContent = `${p(d.getHours())}:${p(d.getMinutes())}`;
    $('#clockD').textContent = `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
  }

  function updateSync() {
    const b = $('#traySync'), st = Vault.syncState;
    const map = {
      idle: [Vault.mode === 'local' ? 'u-disk' : 'u-cloud', Vault.mode === 'local' ? 'Локальный режим: сервер недоступен, данные хранятся только в этом браузере' : 'Сеанс синхронизирован. Данные зашифрованы на устройстве'],
      saving: ['u-sync', 'Сохранение сеанса…'], error: ['u-warn', 'Ошибка синхронизации: ' + (Vault.syncError || '')]
    };
    const [icn, tip] = map[st] || map.idle;
    b.innerHTML = ic(icn, 16); b.title = tip; b.dataset.state = st;
  }

  function renderTransfers() {
    const box = $('#transfers'), list = Vault.transfers;
    if (!list.length) { box.classList.remove('show'); box.innerHTML = ''; return; }
    box.classList.add('show');
    const active = list.filter(t => t.state === 'run').length;
    box.innerHTML = `<div class="tr-h">${active ? `Передача данных: ${active}` : 'Передача завершена'}</div>` + list.map(t => {
      const pct = t.size ? Math.min(100, Math.round(t.done / t.size * 100)) : (t.state === 'done' ? 100 : 0);
      return `<div class="tr-i ${t.state}"><div class="tr-n"><span>${t.down ? 'Загрузка' : 'Отправка'}: ${escapeHtml(t.name)}</span><span>${t.state === 'error' ? 'ошибка' : pct + '%'}</span></div>
        <div class="tr-bar"><i style="width:${t.state === 'error' ? 100 : pct}%"></i></div>${t.state === 'error' ? `<div class="tr-e">${escapeHtml(t.error)}</div>` : ''}</div>`;
    }).join('');
  }

  /* ======================= Меню «Пуск» ======================= */
  function openStart() {
    if (elStart.classList.contains('open')) return closeStart();
    UI.closeMenu();
    elStart.classList.add('open'); $('#startOrb').classList.add('on');
    $('#startSearch').value = ''; renderStartLeft('');
    $('#startUser').textContent = Vault.login;
    setTimeout(() => $('#startSearch').focus(), 30);
  }
  function closeStart() { elStart.classList.remove('open'); $('#startOrb').classList.remove('on'); }

  function renderStartLeft(q) {
    const box = $('#startLeft');
    let list, head;
    if (q.trim()) { list = Vault.search('root', q).filter(i => i.t === 'f').slice(0, 9); head = list.length ? 'Результаты поиска' : ''; }
    else { list = (Vault.man.session.recent || []).map(id => Vault.get(id)).filter(i => i && !i.tr).slice(0, 8); head = list.length ? 'Недавно открытые' : ''; }
    box.innerHTML = (head ? `<div class="sm-h">${head}</div>` : '') +
      (list.length ? list.map(i => `<button type="button" class="sm-i" data-id="${i.id}">${fileIcon(i.x, 28)}<span>${escapeHtml(i.n)}</span></button>`).join('')
        : `<div class="sm-empty">${q.trim() ? 'Ничего не найдено' : 'Недавних файлов нет'}</div>`);
    $$('.sm-i', box).forEach(b => b.addEventListener('click', () => { closeStart(); openFile(b.dataset.id); }));
  }

  function initStart() {
    $('#startOrb').addEventListener('click', e => { e.stopPropagation(); openStart(); });
    $('#startSearch').addEventListener('input', e => renderStartLeft(e.target.value));
    document.addEventListener('pointerdown', e => {
      if (elStart.classList.contains('open') && !elStart.contains(e.target) && !$('#startOrb').contains(e.target)) closeStart();
    }, true);
    $('#startRight').addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      closeStart();
      const a = b.dataset.act;
      if (a === 'docs') openExplorer('root');
      else if (a === 'trash') openExplorer('trash');
      else if (a === 'upload') pickUpload('root', false);
      else if (a === 'fit') fitAll();
      else if (a === 'pin') togglePinNew();
      else if (a === 'min') minimizeAll(true);
    });
    $('#btnLogoff').addEventListener('click', () => { closeStart(); Desk.onLogoff && Desk.onLogoff(); });
  }

  /* ======================= Рабочий стол: значки ======================= */
  function clearIconSel() { $$('.dicon.sel').forEach(i => i.classList.remove('sel')); }
  function initIcons() {
    let last = { id: null, t: 0 };
    $$('.dicon').forEach(ic_ => {
      ic_.addEventListener('click', e => {
        clearIconSel(); ic_.classList.add('sel'); closeStart();
        const now = Date.now();
        if (last.id === ic_.dataset.open && now - last.t < 500) { openExplorer(ic_.dataset.open); last = { id: null, t: 0 }; }
        else last = { id: ic_.dataset.open, t: now };
      });
      ic_.addEventListener('keydown', e => { if (e.key === 'Enter') openExplorer(ic_.dataset.open); });
    });
    updateBinIcon();
  }
  function updateBinIcon() {
    const full = Vault.man && Vault.trashed().length > 0;
    const el = $('#iconBin .dicon-img'); if (el) el.innerHTML = ic(full ? 'i-bin-full' : 'i-bin', 48);
  }

  /* ======================= Открытие объектов ======================= */
  function openExplorer(cwd, st, def) {
    cwd = cwd || 'root';
    if (!st) {
      const ex = [...S.wins.values()].find(w => w.type === 'explorer' && w.api && w.api.cwd === cwd);
      if (ex) { if (ex.min) setMin(ex, false); else focusWin(ex.id); return ex; }
    }
    const w = createWin({ type: 'explorer', ...(def || {}) });
    w.api = new Explorer(w, st || { cwd });
    focusWin(w.id); queueSave();
    return w;
  }

  async function openFile(id) {
    const it = Vault.get(id);
    if (!it) return;
    if (it.t === 'd') { openExplorer(id); return; }
    if (!TYPES[it.x]) {
      const ok = await UI.confirm('Открытие файла', `Для формата «.${it.x || 'без расширения'}» нет средства просмотра. Скачать файл «${it.n}» на устройство?`, 'Скачать', 'info');
      if (ok) Vault.download(id).catch(err => UI.balloon('Ошибка загрузки', err.message, 'error'));
      return;
    }
    const ex = [...S.wins.values()].find(w => w.type === 'viewer' && w.ref === id);
    if (ex) { if (ex.min) setMin(ex, false); else focusWin(ex.id); return; }
    Vault.noteRecent(id);
    openViewer(id);
  }

  function openViewer(id, st, def) {
    const it = Vault.get(id); if (!it) return null;
    const w = createWin({ type: 'viewer', ref: id, ...(def || {}) });
    const rec = createViewerRec(it);
    applyViewerState(rec, st);
    rec.onRender = () => queueSave();
    w.api = {
      state: () => viewerState(rec),
      destroy: () => { rec.dead = true; destroyViewer(rec); },
      rec
    };
    w.setTitle(it.n, fileIcon(it.x, 16));
    mountViewer(rec, w.parts.client);
    focusWin(w.id);
    (async () => {
      try {
        rec.stage = 'Загрузка и расшифровка…'; renderViewer(rec);
        const bytes = await Vault.readFile(id, p => { rec.progress = p; if (!rec.dead) renderViewer(rec); });
        if (rec.dead) return;
        rec.stage = 'Обработка файла…'; rec.progress = 0; renderViewer(rec);
        await parseFile(new File([bytes], it.n), rec);
      } catch (e) {
        if (rec.dead) return;
        rec.status = 'error'; rec.error = e.message || String(e); renderViewer(rec);
      }
    })();
    queueSave();
    return w;
  }

  /* ======================= Загрузка файлов ======================= */
  async function runPool(tasks, n) {
    let i = 0; const errs = [];
    await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => {
      while (i < tasks.length) { const t = tasks[i++]; try { await t(); } catch (e) { errs.push(e); } }
    }));
    return errs;
  }

  async function ingest(entries, parentId) {
    if (!entries.length) return;
    const dirCache = new Map();
    const tasks = entries.map(({ file, dirs }) => {
      let pid = parentId, key = '';
      for (const d of dirs) {
        key += '/' + d;
        if (!dirCache.has(key)) {
          const ex = Vault.children(pid).find(i => i.t === 'd' && i.n.toLowerCase() === d.toLowerCase());
          dirCache.set(key, ex ? ex.id : Vault.mkdir(pid, d).id);
        }
        pid = dirCache.get(key);
      }
      return () => Vault.upload(file, pid);
    });
    const errs = await runPool(tasks, 3);
    if (errs.length) UI.balloon('Часть файлов не передана', `${errs.length} из ${entries.length}: ${errs[0].message}`, 'error');
  }

  function uploadFiles(fileList, parentId) {
    const entries = Array.from(fileList).map(f => ({
      file: f, dirs: f.webkitRelativePath ? f.webkitRelativePath.split('/').slice(0, -1) : []
    }));
    return ingest(entries, parentId);
  }

  function collectDrop(dt) {
    const roots = [];
    if (dt.items && dt.items.length && dt.items[0].webkitGetAsEntry) {
      for (const it of dt.items) { if (it.kind === 'file') { const en = it.webkitGetAsEntry(); if (en) roots.push(en); } }
      const walk = async (ens, dirs) => {
        const out = [];
        for (const en of ens) {
          if (en.isFile) out.push({ file: await new Promise((res, rej) => en.file(res, rej)), dirs });
          else if (en.isDirectory) {
            const rd = en.createReader(); let all = [];
            while (true) { const b = await new Promise((res, rej) => rd.readEntries(res, rej)); if (!b.length) break; all = all.concat(b); }
            out.push(...await walk(all, [...dirs, en.name]));
          }
        }
        return out;
      };
      return walk(roots, []);
    }
    return Promise.resolve(Array.from(dt.files).map(f => ({ file: f, dirs: [] })));
  }

  function pickUpload(parentId, dir) {
    const inp = $(dir ? '#dirPicker' : '#filePicker');
    inp.value = '';
    inp.onchange = () => { if (inp.files.length) uploadFiles(inp.files, parentId); inp.value = ''; };
    inp.click();
  }

  /* ======================= Сеанс: сохранение и восстановление ======================= */
  function serialize() {
    return {
      windows: [...S.wins.values()].map(w => ({
        id: w.id, type: w.type, ref: w.ref, pinned: w.pinned, x: w.x, y: w.y, w: w.w, h: w.h,
        max: w.max, min: w.min, z: w.z, st: w.api && w.api.state ? w.api.state() : null
      })),
      view: { ...S.view }, pinNew: S.pinNew, active: S.activeId,
      recent: (Vault.man.session && Vault.man.session.recent) || []
    };
  }

  function queueSave() {
    if (!S.ready) return;
    clearTimeout(S.saveTimer);
    S.saveTimer = setTimeout(commitSession, 1500);
  }
  function commitSession() { if (S.ready && Vault.man) Vault.setSession(serialize()); }

  function restore(session) {
    const s = session || {};
    S.view = s.view && isFinite(s.view.z) ? { x: +s.view.x || 0, y: +s.view.y || 0, z: Math.max(ZMIN, Math.min(ZMAX, +s.view.z || 1)) } : { x: 0, y: 0, z: 1 };
    S.pinNew = s.pinNew !== false;
    applyView(); syncPinNew();
    const list = (s.windows || []).slice().sort((a, b) => (a.z || 0) - (b.z || 0));
    for (const d of list) {
      const def = { id: d.id, pinned: d.pinned, x: d.x, y: d.y, w: d.w, h: d.h, max: d.max, min: d.min, z: d.z };
      if (d.type === 'explorer') {
        const cwd = d.st && d.st.cwd;
        const ok = cwd === 'trash' || (Vault.get(cwd) && Vault.get(cwd).t === 'd' && !Vault.get(cwd).tr);
        const w = createWin({ type: 'explorer', ...def });
        w.api = new Explorer(w, { ...(d.st || {}), cwd: ok ? cwd : 'root' });
      } else if (d.type === 'viewer') {
        const it = Vault.get(d.ref);
        if (it && !it.tr && TYPES[it.x]) openViewer(d.ref, d.st, def);
      }
    }
    if (s.active && S.wins.has(s.active) && !S.wins.get(s.active).min) focusWin(s.active);
    else { const top = [...S.wins.values()].filter(o => !o.min).sort((a, b) => b.z - a.z)[0]; if (top) focusWin(top.id); }
  }

  /* ======================= Реакция на изменения данных ======================= */
  function onItems() {
    updateBinIcon();
    for (const w of [...S.wins.values()]) {
      if (w.type === 'viewer') {
        const it = Vault.get(w.ref);
        if (!it || it.tr) closeWin(w.id);
        else if (it.n !== w.title) w.setTitle(it.n, fileIcon(it.x, 16));
      } else if (w.api && w.api.refresh) w.api.refresh();
    }
    if (elStart.classList.contains('open')) renderStartLeft($('#startSearch').value);
  }

  /* ======================= Жизненный цикл ======================= */
  let clockTimer = null, unsub = [];

  function init() {
    elDesk = $('#desktop'); elCanvas = $('#canvas'); elWorld = $('#world'); elScreen = $('#screen');
    elTasks = $('#tasks'); elStart = $('#startMenu');
    if (!S.bound) {
      S.bound = true;
      initCanvasInput(); initStart();
      $('#trayZoom').addEventListener('click', resetView);
      $('#trayPin').addEventListener('click', togglePinNew);
      $('#showDesk').addEventListener('click', () => { const any = [...S.wins.values()].some(w => !w.min); minimizeAll(any); if (!any) { /* restore */ } });
      $('#traySync').addEventListener('click', () => { Vault.dirty = true; Vault.save(); });
      document.addEventListener('keydown', onKey);
      // перетаскивание файлов с устройства на пустое место рабочего стола — в «Документы»
      elCanvas.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
      elCanvas.addEventListener('drop', async e => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        ingest(await collectDrop(e.dataTransfer), 'root');
      });
      window.addEventListener('resize', () => { if (S.ready) S.wins.forEach(w => { if (!w.pinned && !w.max) { const d = deskSize(); w.x = Math.max(-w.w + 140, Math.min(d.w - 140, w.x)); w.y = Math.max(0, Math.min(d.h - 40, w.y)); applyGeom(w); } }); });
    }
    initIcons();
    updateClock(); clockTimer = setInterval(updateClock, 15000);
    unsub = [Vault.on('items', onItems), Vault.on('sync', updateSync), Vault.on('transfers', renderTransfers)];
    updateSync(); renderTransfers();
    restore(Vault.man.session);
    S.ready = true;
    if (!S.wins.size) openExplorer('root');
  }

  function onKey(e) {
    if (!S.ready) return;
    if (e.key === 'Escape') { closeStart(); return; }
    const w = S.wins.get(S.activeId);
    if (!w || !w.api || !w.api.onKey) {
      if (w && w.type === 'viewer') viewerKey(w, e);
      return;
    }
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    w.api.onKey(e);
  }

  function viewerKey(w, e) {
    const rec = w.api && w.api.rec; if (!rec || rec.status !== 'ready') return;
    const tag = (e.target.tagName || '').toLowerCase();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && !MEDIA_EXTS.has(rec.ext)) {
      e.preventDefault(); rec.ui.search.hidden = false; rec.ui.searchInput.focus(); rec.ui.searchInput.select(); return;
    }
    if (tag === 'input' || tag === 'textarea') return;
    if (rec.ext === 'pdf') {
      if (e.key === 'ArrowRight' && rec.page < rec.pages) { rec.page++; renderViewer(rec); }
      if (e.key === 'ArrowLeft' && rec.page > 1) { rec.page--; renderViewer(rec); }
    }
    if (rec.ext === 'pptx') {
      if (e.key === 'ArrowRight' && rec.slide < rec.slides.length - 1) { rec.slide++; renderViewer(rec); }
      if (e.key === 'ArrowLeft' && rec.slide > 0) { rec.slide--; renderViewer(rec); }
    }
  }

  /* Завершение сеанса: сохранить раскладку, дождаться передач, закрыть окна, стереть ключи из памяти. */
  async function teardown(save) {
    clearTimeout(S.saveTimer);
    if (save) { commitSession(); await Vault.flush(); }
    S.ready = false;
    [...S.wins.keys()].forEach(id => {
      const w = S.wins.get(id);
      try { w.api && w.api.destroy && w.api.destroy(); } catch (_) {}
      w.node.remove(); w.task && w.task.remove();
    });
    S.wins.clear(); S.activeId = null; S.clip = null;
    clearInterval(clockTimer); unsub.forEach(f => f && f());
    closeStart(); UI.closeMenu();
  }

  function flushNow() { if (S.ready && Vault.man) { commitSession(); Vault.save(true); } }

  return {
    init, teardown, flushNow, openExplorer, openFile, uploadFiles, collectDrop, ingest, pickUpload,
    get clip() { return S.clip; }, set clip(v) { S.clip = v; },
    fitAll, resetView, touch: queueSave, onLogoff: null, focusWin, state: S
  };
})();
