/* DocVault — элементы интерфейса: диалоги, контекстные меню, всплывающие уведомления. */
'use strict';

const UI = (() => {
  const modalRoot = () => $('#modalRoot');
  const menuRoot = () => $('#menuRoot');

  /* ---------- диалог ----------
     opts: {title, text, icon:'info'|'warn', input:{value,placeholder,selectBase}, buttons:[{label,value,primary}]}
     Возвращает Promise<{value, text}> (value=null при отмене). */
  function dialog(opts) {
    return new Promise(resolve => {
      const ov = document.createElement('div');
      ov.className = 'dlg-overlay';
      const buttons = opts.buttons || [{ label: 'OK', value: 'ok', primary: true }];
      const icon = opts.icon === 'warn' ? 'u-warn' : 'u-info';
      ov.innerHTML = `
        <div class="dlg glass active" role="dialog" aria-modal="true" aria-label="${escapeHtml(opts.title || '')}">
          <div class="dlg-title"><span class="dlg-ttext">${escapeHtml(opts.title || 'DocVault')}</span>
            <button type="button" class="wb wb-close dlg-x" title="Закрыть">${ic('u-close', 12)}</button></div>
          <div class="dlg-body">
            <div class="dlg-main">
              <span class="dlg-ico ${opts.icon === 'warn' ? 'warn' : ''}">${ic(icon, 28)}</span>
              <div class="dlg-msg">${opts.html || escapeHtml(opts.text || '')}
                ${opts.input ? `<input class="dlg-input" type="text" spellcheck="false" autocomplete="off" placeholder="${escapeHtml(opts.input.placeholder || '')}">` : ''}
              </div>
            </div>
            <div class="dlg-foot">${buttons.map((b, i) => `<button type="button" class="btn ${b.primary ? 'primary' : ''}" data-i="${i}">${escapeHtml(b.label)}</button>`).join('')}</div>
          </div>
        </div>`;
      modalRoot().appendChild(ov);
      const input = $('.dlg-input', ov);
      if (input) {
        input.value = opts.input.value || '';
        setTimeout(() => {
          input.focus();
          const v = input.value, dot = opts.input.selectBase ? v.lastIndexOf('.') : -1;
          input.setSelectionRange(0, dot > 0 ? dot : v.length);
        }, 20);
      } else {
        const p = $('.btn.primary', ov) || $('.btn', ov); if (p) setTimeout(() => p.focus(), 20);
      }
      const finish = value => {
        document.removeEventListener('keydown', onKey, true);
        const text = input ? input.value : '';
        ov.remove();
        resolve({ value, text });
      };
      const primary = buttons.find(b => b.primary) || buttons[0];
      const cancel = buttons.find(b => b.cancel);
      const onKey = e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(cancel ? cancel.value : null); }
        else if (e.key === 'Enter' && document.activeElement && document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); e.stopPropagation(); finish(primary.value); }
      };
      document.addEventListener('keydown', onKey, true);
      ov.addEventListener('pointerdown', e => { if (e.target === ov) ov.classList.add('shake'), setTimeout(() => ov.classList.remove('shake'), 300); });
      $('.dlg-x', ov).addEventListener('click', () => finish(cancel ? cancel.value : null));
      $$('.dlg-foot .btn', ov).forEach(b => b.addEventListener('click', () => finish(buttons[+b.dataset.i].value)));
    });
  }

  const alertBox = (title, text, icon) => dialog({ title, text, icon: icon || 'info' });
  const confirmBox = async (title, text, okLabel = 'Да', icon = 'warn') =>
    (await dialog({ title, text, icon, buttons: [{ label: okLabel, value: true, primary: true }, { label: 'Отмена', value: false, cancel: true }] })).value === true;
  const prompt = async (title, text, value, selectBase) => {
    const r = await dialog({
      title, html: `<div>${escapeHtml(text)}</div>`, input: { value, selectBase },
      buttons: [{ label: 'OK', value: 'ok', primary: true }, { label: 'Отмена', value: null, cancel: true }]
    });
    return r.value === 'ok' ? r.text : null;
  };

  /* ---------- контекстное меню ----------
     items: {label, icon, hint, onClick, disabled, checked, sep:true} */
  let closeMenuFn = null;
  function closeMenu() { if (closeMenuFn) closeMenuFn(); }

  function menu(x, y, items) {
    closeMenu();
    const m = document.createElement('div');
    m.className = 'ctx';
    m.innerHTML = items.map((it, i) => it.sep ? '<div class="ctx-sep"></div>' :
      `<div class="ctx-i ${it.disabled ? 'dis' : ''} ${it.bold ? 'bold' : ''}" data-i="${i}">
         <span class="ctx-ic">${it.checked ? ic('u-check', 14) : (it.icon ? ic(it.icon, 16) : '')}</span>
         <span class="ctx-l">${escapeHtml(it.label)}</span><span class="ctx-h">${escapeHtml(it.hint || '')}</span></div>`).join('');
    menuRoot().appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(2, Math.min(x, window.innerWidth - r.width - 4)) + 'px';
    m.style.top = Math.max(2, Math.min(y, window.innerHeight - r.height - 4)) + 'px';
    const off = e => { if (!m.contains(e.target)) closeMenu(); };
    const onKey = e => { if (e.key === 'Escape') closeMenu(); };
    closeMenuFn = () => {
      m.remove(); closeMenuFn = null;
      document.removeEventListener('pointerdown', off, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', closeMenu);
      window.removeEventListener('resize', closeMenu);
    };
    setTimeout(() => {
      document.addEventListener('pointerdown', off, true);
      document.addEventListener('keydown', onKey, true);
      window.addEventListener('blur', closeMenu);
      window.addEventListener('resize', closeMenu);
    }, 0);
    m.addEventListener('click', e => {
      const el = e.target.closest('.ctx-i'); if (!el || el.classList.contains('dis')) return;
      const it = items[+el.dataset.i]; closeMenu();
      if (it.onClick) it.onClick();
    });
    m.addEventListener('contextmenu', e => e.preventDefault());
    return m;
  }

  /* ---------- уведомление в трее ---------- */
  let balloonTimer = null;
  function balloon(title, text, kind) {
    const root = $('#balloon');
    root.className = 'balloon show ' + (kind || 'info');
    root.innerHTML = `<div class="bl-h">${ic(kind === 'error' ? 'u-warn' : 'u-info', 16)}<b>${escapeHtml(title)}</b>
      <button type="button" class="bl-x" aria-label="Закрыть">${ic('u-close', 10)}</button></div><div class="bl-t">${escapeHtml(text)}</div>`;
    $('.bl-x', root).onclick = () => root.classList.remove('show');
    clearTimeout(balloonTimer);
    balloonTimer = setTimeout(() => root.classList.remove('show'), kind === 'error' ? 9000 : 5500);
  }

  return { dialog, alert: alertBox, confirm: confirmBox, prompt, menu, closeMenu, balloon };
})();
