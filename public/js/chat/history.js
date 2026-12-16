import { api } from '../lib/api.js';
import { $, $$, chatEl, input, thread } from '../lib/dom.js';
import { escapeHtml, html } from '../lib/markup.js';
import { scrollDown } from '../lib/motion.js';
import { DAY, startOfDay } from '../lib/time.js';
import { state } from '../state.js';
import { lastSaved } from '../store.js';
import { moveNavHighlight, showView } from '../views/shell.js';

const historyGroup = (d) => {
  const k = Math.round((state.today - startOfDay(d)) / DAY);
  if (k <= 0) return 'Today';
  if (k === 1) return 'Yesterday';
  if (k < 7) return 'Previous 7 days';
  if (d.getMonth() === state.today.getMonth()) return 'Earlier this month';
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};

export function renderHistory() {
  const groups = {},
    all = state.chats;
  for (const c of all.slice(0, state.historyShown)) (groups[historyGroup(c.at)] ||= []).push(c);

  const here = state.view === 'chat' && state.currentChat ? null : state.view;
  $$('.nav [data-view]').forEach((b) =>
    b.dataset.view === here ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'),
  );
  $('#hist').innerHTML =
    Object.entries(groups)
      .map(
        ([g, l]) =>
          html`<h2>${g}</h2>
            ${l.map((c) => html`<button data-chat="${c.id}" aria-current="${state.view === 'chat' && c.id === state.currentChat}"><span>${escapeHtml(c.title)}</span></button>`).join('')}`,
      )
      .join('') +
    (all.length > state.historyShown
      ? html`<button class="older" data-act="older">
          Show ${Math.min(25, all.length - state.historyShown)} older chats
        </button>`
      : '');
  moveNavHighlight();
  updateHistoryFade();
}

function updateHistoryFade() {
  const w = $('#histWrap');
  w.classList.toggle('at-end', w.scrollTop + w.clientHeight >= w.scrollHeight - 2);
  w.classList.toggle('at-top', w.scrollTop < 2);
}

$('#histWrap').addEventListener('scroll', updateHistoryFade, { passive: true });

export const keepChat = () => {
  const c = state.chats.find((x) => x.id === state.currentChat);
  if (c) c.html = thread.innerHTML;
};

export function newChat() {
  keepChat();
  state.currentChat = null;
  state.queue = [];
  state.balanceCheck = null;
  state.asking = null;
  thread.innerHTML = '';
  chatEl.classList.add('empty');
  showView('chat');
  input.focus();
}

export async function openChat(id) {
  const c = state.chats.find((x) => x.id === id);
  if (!c) return;
  newChat();
  state.currentChat = id;
  renderHistory();
  if (c.html === undefined) {
    c.html = (await api('/api/chat?id=' + encodeURIComponent(id))).html;
    lastSaved.chats.set(id, c.title + '\0' + c.html);
  }

  // chats saved before the logo changed still use its old name
  thread.innerHTML = c.html.replaceAll('class="orb', 'class="mark');
  $$('.msg', thread).forEach((m) => m.classList.add('old'));
  chatEl.classList.remove('empty');
  scrollDown();
}
