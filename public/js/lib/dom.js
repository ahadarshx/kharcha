export const $ = (s, el = document) => el.querySelector(s);

export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export const app = $('#app');

export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(t.h);
  t.h = setTimeout(() => t.classList.remove('on'), 2400);
}

export const thread = $('#thread');

export const chatEl = $('#v-chat');

export const input = $('#input');

export const sendBtn = $('#sendBtn');
