import { attachmentHtml } from './composer.js';
import { keepChat } from './history.js';
import { $, $$, chatEl, thread } from '../lib/dom.js';
import { escapeHtml, html, stepsHtml } from '../lib/markup.js';
import { animateIn, scrollDown } from '../lib/motion.js';
import { queueSave } from '../store.js';
import { renderHome } from '../views/home.js';

export function addUserMessage(text, atts = []) {
  chatEl.classList.remove('empty');
  thread.insertAdjacentHTML(
    'beforeend',
    html`<div class="msg user">
      <div class="bubble">${atts.map(attachmentHtml).join('')}${escapeHtml(text)}</div>
    </div>`,
  );
  animateIn(thread.lastElementChild, { x: 16, y: 0, duration: 0.45 });
  scrollDown();
}

export function addAssistantMessage() {
  thread.insertAdjacentHTML(
    'beforeend',
    `<div class="msg ai"><span class="mark sm"></span><div class="body"></div></div>`,
  );
  animateIn(thread.lastElementChild, { y: 8, duration: 0.4 });
  scrollDown();
  return thread.lastElementChild;
}

export async function reply(build, el = addAssistantMessage()) {
  const mark = $('.mark', el),
    body = $('.body', el);
  mark.classList.add('busy');
  const onStep = (steps) => {
    body.innerHTML = stepsHtml(steps);
    scrollDown();
  };
  let r;
  try {
    r = await build(onStep);
  } catch (e) {
    console.error(e);
    r = { steps: [], html: `<p>Something went wrong: ${escapeHtml(e.message)}</p>` };
  }
  mark.classList.remove('busy');
  body.innerHTML = stepsHtml(r.steps) + r.html;
  animateIn(body.children, { y: 8, stagger: 0.06, duration: 0.45 });
  r.after?.(body);
  scrollDown();
  renderHome();
  keepChat();
  queueSave();
}

export function recentTurns(n = 4) {
  return $$('.msg', thread)
    .filter((m) => !m.querySelector('.mark.busy'))
    .slice(-n - 1, -1)
    .map((m) => ({
      role: m.classList.contains('user') ? 'user' : 'assistant',
      content: m.textContent.replace(/\s+/g, ' ').trim().slice(0, 400),
    }));
}
