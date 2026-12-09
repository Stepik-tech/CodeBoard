'use strict';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u;
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} ._'’\-]{1,39}$/u;
const VALID_MODES = new Set(['quick','exam','admission','single','retry','section']);

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function validateRegistration(input) {
  const displayName = String(input && input.displayName || '').trim();
  const email = normalizeEmail(input && input.email);
  const password = String(input && input.password || '');
  const errors = {};
  if (displayName.length < 2 || displayName.length > 40 || !NAME_RE.test(displayName)) {
    errors.displayName = 'Укажи имя длиной 2–40 символов: буквы, цифры, пробел, точка, дефис или подчёркивание.';
  }
  if (email.length > 254 || !EMAIL_RE.test(email)) errors.email = 'Введи корректный адрес электронной почты.';
  if (password.length < 10 || password.length > 128 ||
      !/\p{Ll}/u.test(password) || !/\p{Lu}/u.test(password) ||
      !/\p{N}/u.test(password) || !/[^\p{L}\p{N}]/u.test(password)) {
    errors.password = 'Пароль должен содержать 10–128 символов, верхний и нижний регистр, цифру и спецсимвол.';
  }
  return { valid: Object.keys(errors).length === 0, errors, values: { displayName, email, password } };
}

function validQuestionId(value) {
  return typeof value === 'string' && (/^Д-(?:0[1-9]|1[0-9]|2[0-4])$/u.test(value) || /^Э-(?:0[1-9]|[1-6][0-9]|7[0-2])$/u.test(value));
}

function sanitizeProgress(input) {
  const source = input && typeof input === 'object' ? input : {};
  const uniqueIds = values => Array.isArray(values) ? [...new Set(values.filter(validQuestionId))].slice(0, 96) : [];
  const learned = uniqueIds(source.learned);
  const lastWrongIds = uniqueIds(source.lastWrongIds);
  const attempts = (Array.isArray(source.attempts) ? source.attempts : []).slice(0, 30).filter(item => item && typeof item === 'object').map(item => {
    const total = Math.max(0, Math.min(96, Number.isFinite(Number(item.total)) ? Math.trunc(Number(item.total)) : 0));
    const correct = Math.max(0, Math.min(total, Number.isFinite(Number(item.correct)) ? Math.trunc(Number(item.correct)) : 0));
    const percent = Math.max(0, Math.min(100, Number.isFinite(Number(item.percent)) ? Math.round(Number(item.percent)) : 0));
    const date = typeof item.date === 'string' && !Number.isNaN(Date.parse(item.date)) ? item.date.slice(0, 40) : new Date().toISOString();
    const wrongIds = uniqueIds(item.wrongIds);
    const answers = Array.isArray(item.answers) ? item.answers.slice(0, 96).filter(answer => answer && validQuestionId(answer.id)).map(answer => ({
      id: answer.id,
      selected: validQuestionId(answer.selected) ? answer.selected : null,
      correct: answer.selected === answer.id
    })) : [];
    return {
      id: String(item.id || '').slice(0, 80),
      title: String(item.title || 'Тестирование').slice(0, 120),
      mode: VALID_MODES.has(item.mode) ? item.mode : 'quick',
      date,
      correct,
      total,
      percent,
      wrongIds,
      answers
    };
  });
  return { learned, attempts, lastWrongIds };
}

module.exports = { normalizeEmail, validateRegistration, validQuestionId, sanitizeProgress };
