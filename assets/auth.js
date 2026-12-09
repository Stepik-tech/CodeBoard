(() => {
  'use strict';
  const gate = document.getElementById('authGate');
  const appShell = document.getElementById('appShell');
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const authNotice = document.getElementById('authNotice');
  const authSuccess = document.getElementById('authSuccess');
  const authFeedback = {
    login: document.getElementById('loginFeedback'),
    register: document.getElementById('registerFeedback')
  };
  let authEnabled = false;
  let pending = false;
  let successTimer = null;

  function setFeedback(mode, message) {
    authFeedback[mode].textContent = message || '';
    authFeedback[mode].classList.toggle('is-error', Boolean(message));
  }

  function clearFieldErrors(form) {
    form.querySelectorAll('.field-error').forEach(node => { node.textContent = ''; });
    form.querySelectorAll('input').forEach(input => input.removeAttribute('aria-invalid'));
  }

  function setFieldError(id, message) {
    const input = document.getElementById(id);
    const node = document.querySelector('[data-error-for="' + id + '"]');
    if (input) input.setAttribute('aria-invalid', 'true');
    if (node) node.textContent = message;
  }

  function showMode(mode) {
    const register = mode === 'register';
    clearTimeout(successTimer);
    authSuccess.hidden = true;
    loginForm.hidden = register;
    registerForm.hidden = !register;
    document.getElementById('authTitle').textContent = register ? 'Создание учётной записи' : 'Вход в систему';
    document.getElementById('authSubtitle').textContent = register ? 'Заполни данные, чтобы получить доступ к учебному порталу.' : 'Используй свою учётную запись Forge Engine.';
    document.querySelectorAll('[data-auth-mode]').forEach(button => {
      const active = button.dataset.authMode === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    setFeedback('login', '');
    setFeedback('register', '');
    clearFieldErrors(loginForm);
    clearFieldErrors(registerForm);
  }

  function setBusy(form, busy, label) {
    const button = form.querySelector('[type="submit"]');
    if (!button) return;
    button.disabled = busy;
    if (!button.dataset.originalLabel) button.dataset.originalLabel = button.textContent.trim();
    button.textContent = busy ? label : button.dataset.originalLabel;
  }

  async function api(path, body) {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body || {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.message || data.error || 'Не удалось выполнить запрос.');
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  function serverError(error) {
    if (error.status === 409) return 'Учётная запись с такой почтой уже существует.';
    if (error.status === 401) return 'Почта или пароль указаны неверно.';
    if (error.status === 429) return 'Слишком много попыток. Подожди немного и попробуй снова.';
    if (error.status === 503) return 'Сервис учётных записей пока не подключён. Добавь PostgreSQL и переменную DATABASE_URL на сервере.';
    if (error.data && error.data.errors) {
      Object.entries(error.data.errors).forEach(([field, message]) => {
        const ids = { displayName: 'registerName', email: 'registerEmail', password: 'registerPassword' };
        if (ids[field]) setFieldError(ids[field], message);
      });
      return 'Проверь поля, отмеченные ниже.';
    }
    return error.message || 'Произошла ошибка. Попробуй ещё раз.';
  }

  async function loadScript(src, globalName) {
    if (window[globalName]) return;
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Не удалось загрузить ' + src));
      document.head.appendChild(script);
    });
    if (!window[globalName]) throw new Error('Скрипт загружен, но модуль не инициализировался.');
  }

  async function launchPortal(user) {
    try {
      await loadScript('/data/questions.js', 'FORGE_STUDY_DATA');
      await loadScript('/assets/app.js', 'ForgeBoard');
      gate.hidden = true;
      appShell.hidden = false;
      document.body.classList.add('portal-entering');
      await window.ForgeBoard.enterPortal(user);
    } catch (_) {
      authSuccess.hidden = true;
      document.querySelector('.auth-tabs').hidden = false;
      showMode('login');
      authNotice.hidden = false;
      authNotice.textContent = 'Не удалось открыть учебную базу. Проверь сервер и подключение к базе данных, затем обнови страницу.';
      gate.hidden = false;
      appShell.hidden = true;
    }
  }

  function validateLogin() {
    clearFieldErrors(loginForm);
    let valid = true;
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(email)) {
      setFieldError('loginEmail', 'Введи корректный адрес электронной почты.');
      valid = false;
    }
    if (!password) {
      setFieldError('loginPassword', 'Введи пароль.');
      valid = false;
    }
    return valid;
  }

  function validateRegister() {
    clearFieldErrors(registerForm);
    let valid = true;
    const name = document.getElementById('registerName').value.trim();
    const email = document.getElementById('registerEmail').value.trim();
    const password = document.getElementById('registerPassword').value;
    const confirm = document.getElementById('registerConfirm').value;
    if (name.length < 2 || name.length > 40 || !/^[\p{L}\p{N}][\p{L}\p{N} ._'’\-]{1,39}$/u.test(name)) {
      setFieldError('registerName', 'Имя должно содержать 2–40 допустимых символов.');
      valid = false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(email) || email.length > 254) {
      setFieldError('registerEmail', 'Введи корректный адрес электронной почты.');
      valid = false;
    }
    const strong = password.length >= 10 && password.length <= 128 && /\p{Ll}/u.test(password) &&
      /\p{Lu}/u.test(password) && /\p{N}/u.test(password) && /[^\p{L}\p{N}]/u.test(password);
    if (!strong) {
      setFieldError('registerPassword', 'Нужны 10+ символов, верхний и нижний регистр, цифра и спецсимвол.');
      valid = false;
    }
    if (confirm !== password || !confirm) {
      setFieldError('registerConfirm', 'Пароли не совпадают.');
      valid = false;
    }
    return valid;
  }

  function showSuccess(user, mode) {
    loginForm.hidden = true;
    registerForm.hidden = true;
    document.querySelector('.auth-tabs').hidden = true;
    authNotice.hidden = true;
    authSuccess.hidden = false;
    document.getElementById('successTitle').textContent = mode === 'register' ? 'Учётная запись создана' : 'Доступ подтверждён';
    document.getElementById('successText').textContent = 'Привет, ' + user.displayName + '. Подготавливаем твоё рабочее пространство…';
    successTimer = setTimeout(() => launchPortal(user), 900);
  }

  async function submitForm(form, mode) {
    if (pending) return;
    const valid = mode === 'login' ? validateLogin() : validateRegister();
    if (!valid) {
      setFeedback(mode, 'Исправь ошибки в форме и попробуй ещё раз.');
      return;
    }
    if (!authEnabled) {
      setFeedback(mode, 'Сервер авторизации ещё не настроен. Подключи PostgreSQL и DATABASE_URL.');
      return;
    }
    pending = true;
    setBusy(form, true, mode === 'login' ? 'Проверяем данные…' : 'Создаём учётную запись…');
    setFeedback(mode, '');
    const body = mode === 'login'
      ? { email: document.getElementById('loginEmail').value.trim(), password: document.getElementById('loginPassword').value }
      : {
          displayName: document.getElementById('registerName').value.trim(),
          email: document.getElementById('registerEmail').value.trim(),
          password: document.getElementById('registerPassword').value
        };
    try {
      const data = await api(mode === 'login' ? '/api/login' : '/api/register', body);
      showSuccess(data.user, mode);
    } catch (error) {
      setFeedback(mode, serverError(error));
    } finally {
      pending = false;
      setBusy(form, false, '');
    }
  }

  document.querySelectorAll('[data-auth-mode]').forEach(button => {
    button.addEventListener('click', () => showMode(button.dataset.authMode));
  });
  loginForm.addEventListener('submit', event => {
    event.preventDefault();
    submitForm(loginForm, 'login');
  });
  registerForm.addEventListener('submit', event => {
    event.preventDefault();
    submitForm(registerForm, 'register');
  });
  document.getElementById('registerPassword').addEventListener('input', event => {
    const value = event.target.value;
    let score = 0;
    if (value.length >= 10) score++;
    if (/\p{Ll}/u.test(value) && /\p{Lu}/u.test(value)) score++;
    if (/\p{N}/u.test(value)) score++;
    if (/[^\p{L}\p{N}]/u.test(value)) score++;
    document.getElementById('passwordMeter').dataset.level = String(score);
  });
  document.addEventListener('click', async event => {
    const logout = event.target.closest('[data-auth-logout]');
    if (!logout || pending) return;
    pending = true;
    logout.disabled = true;
    try { await api('/api/logout', {}); } catch (_) {}
    pending = false;
    logout.disabled = false;
    document.body.classList.remove('portal-entering');
    if (window.ForgeBoard) window.ForgeBoard.leavePortal();
    else {
      appShell.hidden = true;
      gate.hidden = false;
    }
    document.querySelector('.auth-tabs').hidden = false;
    showMode('login');
  });

  async function start() {
    try {
      const response = await fetch('/api/me', { credentials: 'same-origin', headers: { 'Accept': 'application/json' } });
      const data = await response.json();
      authEnabled = Boolean(data.authEnabled && data.databaseReady);
      if (data.user) {
        await launchPortal(data.user);
        return;
      }
      gate.hidden = false;
      appShell.hidden = true;
      if (!authEnabled) {
        authNotice.hidden = false;
        authNotice.textContent = 'Для регистрации и входа требуется подключённая база PostgreSQL. После добавления DATABASE_URL на сервере формы станут активны.';
      } else {
        authNotice.hidden = true;
      }
    } catch (_) {
      authEnabled = false;
      gate.hidden = false;
      appShell.hidden = true;
      authNotice.hidden = false;
      authNotice.textContent = 'Не удалось связаться с сервером авторизации. Проверь подключение и попробуй обновить страницу.';
    }
  }

  window.ForgeAuth = { showMode };
  start();
})();