import { CATEGORIES, CUSTOM_COLORS } from '../state.js';

export const html = (parts, ...values) => String.raw({ raw: parts }, ...values);

export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const icon = (id) => `<svg class="i"><use href="#${id}"/></svg>`;

export const categoryColor = (c) => CUSTOM_COLORS[c] || `var(--c-${CATEGORIES[c] || 'other'})`;

export const categoryIcon = (c) =>
  html`<span class="cat" style="--c:${categoryColor(c)}">${icon('c-' + (CATEGORIES[c] || 'other'))}</span>`;

export const figureLink = (text, spec) =>
  `<button class="fig" data-go='${escapeHtml(JSON.stringify(spec))}'>${text}</button>`;

export const stepsHtml = (steps) =>
  steps.length
    ? html`<div class="steps">
        ${steps.map((s) => `<span>${icon('i-check')}${escapeHtml(s)}</span>`).join('')}
      </div>`
    : '';

export const plainMarkdown = (t) =>
  escapeHtml(t.trim())
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .split(/\n{2,}/)
    .map((b) =>
      /^\s*[-*•] /m.test(b)
        ? html`<ul>
            ${b
              .split('\n')
              .filter((l) => l.trim())
              .map((l) => `<li>${l.replace(/^\s*[-*•]\s*/, '')}</li>`)
              .join('')}
          </ul>`
        : `<p>${b.replace(/\n/g, '<br>')}</p>`,
    )
    .join('');
