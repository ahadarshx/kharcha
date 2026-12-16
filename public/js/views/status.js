import { warmUpModel } from '../ai/extract.js';
import { trackRecord } from '../ai/learner.js';
import { habits } from '../ai/learning.js';
import { api } from '../lib/api.js';
import { $ } from '../lib/dom.js';
import { escapeHtml, html, icon } from '../lib/markup.js';
import { state } from '../state.js';

const statusRow = (name, detail, ready, problem) =>
  html`<div class="status">
    <span>${name}<small>${detail}</small></span
    ><span class="${ready ? 'ok' : 'off'}">${ready ? 'Ready' : problem}</span>
  </div>`;

const memoryRow = (note, i) =>
  html`<div class="status">
    <span>${escapeHtml(note)}</span
    ><button class="sqr" data-act="forget" data-i="${i}" aria-label="Forget this">${icon('i-x')}</button>
  </div>`;

function learnedRows() {
  const choices = Object.entries(state.choices).map(([key, { yes, no }]) =>
    yes >= no ? `You like ${key}` : `You'd rather not hear about ${key}`,
  );
  const scores = ['category', 'account', 'shop']
    .map((target) => [target, trackRecord(target)])
    .filter(([, { right, wrong }]) => right + wrong)
    .map(([target, { right, wrong }]) => `Guessing the ${target}: right ${right} of ${right + wrong} times`);
  const rows = [...habits(), ...choices, ...scores];
  if (!rows.length) return [];
  return [
    '<hr><p class="ph">What I\'ve noticed</p>',
    ...rows.map((row) => `<div class="status"><span>${escapeHtml(row)}</span></div>`),
    choices.length || state.style.count
      ? '<button class="btn ghost" data-act="relearn">Forget my choices</button>'
      : '',
  ];
}

export function renderStatus() {
  const { models = {}, ollama, quick, deep, vision, voice } = state.status;
  const problem = ollama ? 'Not installed' : 'Ollama is off';
  $('#statusList').innerHTML = [
    statusRow('Quick model', models.quick, quick, problem),
    statusRow('Deep model', models.deep, deep, problem),
    statusRow('Screenshots', models.vision, vision, problem),
    statusRow('Voice', 'Whisper, offline', voice, 'Not installed'),
    state.memory.length ? '<hr><p class="ph">What I remember</p>' : '',
    ...state.memory.map(memoryRow),
    ...learnedRows(),
  ].join('');
}

export function forget(i) {
  state.memory = state.memory.filter((_, n) => n !== i);
  renderStatus();
}

export async function refreshStatus() {
  state.status = await api('/api/status').catch(() => ({}));
  renderStatus();
  warmUpModel();
  $('.me small').innerHTML = state.status.quick ? '<i></i>On this laptop' : '<i class="off"></i>AI is off';
}

export const renderProfile = () => {
  $('#meName').textContent = state.userName || 'You';
  $('#meAv').textContent = (state.userName || '?')[0].toUpperCase();
};
