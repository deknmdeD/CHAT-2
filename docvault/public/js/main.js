/* DocVault — вход в сеанс, запуск рабочего стола, завершение сеанса. */
'use strict';

(function () {
  const $login = $('#login'), $shell = $('#shell'), $off = $('#shutdown');
  const $form = $('#loginForm'), $name = $('#lgName'), $code = $('#lgCode'), $msg = $('#lgMsg'), $go = $('#lgGo');
  let busy = false;

  installSprite();

  /* Статические иконки */
  $('#lgAvatar').innerHTML = ic('i-user', 96);
  $('#lgBrandIc').innerHTML = ic('i-vault', 30);
  $('#startOrb').innerHTML = ic('i-vault', 30);
  $('#startAvatar').innerHTML = ic('i-user', 44);
  $('#lgEye').innerHTML = ic('u-eye', 16);
  $('#lgLock').innerHTML = ic('u-lock', 14);
  $('#iconDocs .dicon-img').innerHTML = ic('i-docs', 48);
  $('#iconBin .dicon-img').innerHTML = ic('i-bin', 48);
  $('#startSearchIc').innerHTML = ic('u-search', 14);
  $('#btnLogoff').insertAdjacentHTML('afterbegin', ic('u-power', 14));
  $$('#startRight [data-ic]').forEach(b => b.insertAdjacentHTML('afterbegin', ic(b.dataset.ic, 16)));
  $('#showDesk').innerHTML = '';

  const saved = localStorage.getItem('dv.login');
  if (saved) $name.value = saved;

  function show(which) {
    $login.hidden = which !== 'login'; $shell.hidden = which !== 'shell'; $off.hidden = which !== 'off';
    if (which === 'login') setTimeout(() => ($name.value ? $code : $name).focus(), 30);
  }
  function setMsg(text, kind) { $msg.textContent = text || ''; $msg.className = 'lg-msg ' + (kind || ''); }

  /* Индикатор надёжности кода */
  function strength(s) {
    let sc = 0;
    if (s.length >= 8) sc++; if (s.length >= 12) sc++; if (s.length >= 16) sc++;
    if (/[a-zа-я]/.test(s) && /[A-ZА-Я]/.test(s)) sc++;
    if (/\d/.test(s)) sc++; if (/[^\w\sа-яА-Я]/.test(s)) sc++;
    return Math.min(4, Math.max(s.length ? 1 : 0, Math.round(sc * 4 / 6)));
  }
  $code.addEventListener('input', () => {
    const v = strength($code.value);
    $('#lgMeter').dataset.v = v;
    $('#lgMeterT').textContent = ['', 'Низкая надёжность кода', 'Удовлетворительная надёжность', 'Хорошая надёжность', 'Высокая надёжность'][v];
    setMsg('');
  });
  $('#lgEye').addEventListener('click', () => { $code.type = $code.type === 'password' ? 'text' : 'password'; });

  /* ---------- вход ---------- */
  $form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    const login = $name.value.trim(), code = $code.value;
    if (!login) { setMsg('Введите логин.', 'err'); $name.focus(); return; }
    if (code.length < 8) { setMsg('Код сеанса должен содержать не менее 8 символов.', 'err'); $code.focus(); return; }
    busy = true; $go.disabled = true; $form.classList.add('busy');
    try {
      setMsg('Подготовка защищённого сеанса…', 'info');
      const { sid, key } = await DVCrypto.derive(code);
      setMsg('Подключение к хранилищу…', 'info');
      const remote = await RemoteStore.probe();
      const store = remote ? new RemoteStore(sid) : new LocalStore(sid);
      const r = await store.getManifest();
      let man, rev = 0, fresh = false;
      if (r.state === 'none') {
        const res = await UI.dialog({
          title: 'Новый сеанс', icon: 'info',
          text: 'Сеанс с таким кодом не найден. Если вы создаёте новый сеанс — продолжайте. Если вы возвращаетесь к существующему, проверьте код: при ошибке в коде будет создано пустое хранилище.' +
            (remote ? '' : '\n\nСервер синхронизации недоступен: данные нового сеанса будут храниться только в этом браузере.'),
          buttons: [{ label: 'Создать сеанс', value: true, primary: true }, { label: 'Отмена', value: false, cancel: true }]
        });
        if (res.value !== true) { setMsg(''); return; }
        man = emptyManifest(); fresh = true;
      } else {
        setMsg('Расшифровка данных сеанса…', 'info');
        try { man = JSON.parse(td.decode(await DVCrypto.open(key, r.data, 'manifest'))); rev = r.rev; }
        catch (_) { throw new Error('Не удалось расшифровать данные сеанса. Проверьте код сеанса.'); }
      }
      Vault.attach({ sid, key, login, store, man, rev });
      if (fresh) { Vault.dirty = true; await Vault.save(); if (Vault.syncState === 'error') throw new Error(Vault.syncError || 'Не удалось создать сеанс на сервере.'); }
      localStorage.setItem('dv.login', login);
      $code.value = ''; $('#lgMeter').dataset.v = 0; $('#lgMeterT').textContent = '';
      setMsg('');
      enterDesktop(remote);
    } catch (err) {
      console.error(err);
      if (Vault.sid) await Vault.detach();
      setMsg(err.message || 'Не удалось войти в сеанс.', 'err');
    } finally {
      busy = false; $go.disabled = false; $form.classList.remove('busy');
    }
  });

  function enterDesktop(remote) {
    show('shell');
    Desk.onLogoff = logoff;
    Desk.init();
    if (!remote) UI.balloon('Локальный режим', 'Сервер синхронизации недоступен. Данные хранятся в этом браузере и не будут доступны на других устройствах.', 'error');
  }

  /* ---------- завершение сеанса ---------- */
  async function logoff() {
    show('off');
    $('#offText').textContent = 'Сохранение сеанса';
    while (true) {
      try { await Desk.teardown(true); break; }
      catch (err) {
        const r = await UI.dialog({
          title: 'Завершение сеанса', icon: 'warn',
          text: 'Не удалось сохранить сеанс на сервере: ' + (err.message || err) + '\nОткрытые документы не будут восстановлены на других устройствах.',
          buttons: [{ label: 'Повторить', value: 'retry', primary: true }, { label: 'Завершить без сохранения', value: 'drop' }]
        });
        if (r.value === 'drop') { await Desk.teardown(false); break; }
      }
    }
    await Vault.detach();
    await sleep(500);
    show('login'); setMsg('Сеанс завершён. Данные зашифрованы и сохранены.', 'ok');
  }

  /* ---------- защита от потери данных ---------- */
  window.addEventListener('beforeunload', e => {
    if (Vault.man && (Vault.dirty || Vault.transfers.some(t => t.state === 'run'))) { e.preventDefault(); e.returnValue = ''; }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') Desk.flushNow(); });
  window.addEventListener('pagehide', () => Desk.flushNow());

  // запрет стандартного поведения при перетаскивании файлов мимо зон загрузки
  ['dragover', 'drop'].forEach(t => window.addEventListener(t, e => { if (e.dataTransfer && e.dataTransfer.types.includes('Files')) e.preventDefault(); }));
  document.addEventListener('contextmenu', e => { if (!e.target.closest('input,textarea')) e.preventDefault(); });

  show('login');
})();
