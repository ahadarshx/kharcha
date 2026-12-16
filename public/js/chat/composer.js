import { api } from '../lib/api.js';
import { $, input, sendBtn, toast } from '../lib/dom.js';
import { escapeHtml, html, icon } from '../lib/markup.js';
import { state } from '../state.js';
import { showView } from '../views/shell.js';

export const attachmentHtml = (a) =>
  a.url
    ? `<img class="thumb" src="${a.url}" alt="${escapeHtml(a.name)}">`
    : `<span class="att">${icon(a.ic)}${escapeHtml(a.name)}</span>`;

export function renderAttachments() {
  $('#atts').innerHTML = state.attachments
    .map(
      (a, i) =>
        html`<span class="att"
          >${icon(a.ic)}${escapeHtml(a.name)}<button data-rm="${i}" aria-label="Remove">
            ${icon('i-x')}
          </button></span
        >`,
    )
    .join('');
  sendBtn.disabled = !input.value.trim() && !state.attachments.length;
}

export function autosize() {
  input.style.height = 'auto';
  input.style.height = Math.min(200, input.scrollHeight) + 'px';
  sendBtn.disabled = !input.value.trim() && !state.attachments.length;
}

$('#micBtn').addEventListener('click', async () => {
  const c = $('#composer');
  if (state.recorder) return state.recorder.stop();
  if (!state.status.voice) return toast(`Voice needs Whisper, and it isn't installed.`);
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return toast('I need the microphone for that.');
  }
  const chunks = [];
  state.recorder = new MediaRecorder(stream);
  state.recorder.ondataavailable = (e) => chunks.push(e.data);
  state.recorder.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    clearInterval(state.recordTimer);
    state.recorder = null;
    $('#recTime').textContent = 'Writing it down…';
    try {
      const { text } = await api('/api/voice', new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' }));
      input.value = `${input.value} ${text}`.trim();
    } catch (e) {
      toast(`Couldn't make that out: ${e.message}`);
    }
    c.classList.remove('recording');
    autosize();
    input.focus();
  };
  state.recorder.start();
  c.classList.add('recording');
  let n = 0;
  $('#recTime').textContent = 'Listening… tap the mic again to stop';
  state.recordTimer = setInterval(
    () =>
      ($('#recTime').textContent = `Listening… ${Math.floor(++n / 60)}:${String(n % 60).padStart(2, '0')}`),
    1000,
  );
});

export function prefill(text) {
  showView('chat');
  input.value = text;
  autosize();
  input.focus();
}
