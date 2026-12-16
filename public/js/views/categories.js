import { spentInCategory } from '../finance/engine.js';
import { $ } from '../lib/dom.js';
import { rupees, titleCase } from '../lib/format.js';
import { categoryColor, categoryIcon, escapeHtml, html, icon } from '../lib/markup.js';
import { MOTION } from '../lib/motion.js';
import { CATEGORIES, CUSTOM_COLORS, FIXED, LIMITS, SWATCHES, state } from '../state.js';

export function renderCategories() {
  const spending = Object.keys(CATEGORIES)
    .filter((c) => !FIXED.has(c))
    .sort((a, b) => spentInCategory(b) - spentInCategory(a));
  const row = (c) => {
    const v = spentInCategory(c),
      lim = LIMITS[c],
      rules = state.rules.filter((r) => r.cat === c),
      open = state.openCategory === c,
      fixed = FIXED.has(c);
    const verb = { Income: 'in', Transfer: 'moved', Savings: 'saved' }[c] || 'spent';
    const meta = [
      `${rupees(v)} ${verb} this month`,
      rules.length && `${rules.length} ${rules.length === 1 ? 'rule' : 'rules'}`,
    ]
      .filter(Boolean)
      .join(' · ');
    return html`<div class="crow" data-cat="${escapeHtml(c)}">
      <button class="crow-h" data-act="cattoggle" aria-expanded="${open}">
        ${categoryIcon(c)}<span><b>${escapeHtml(c)}</b><small>${meta}</small></span>
        <span class="lim"
          >${lim ? html`<span>${rupees(v)} of ${rupees(lim)}</span><span class="bar"><i class="${v > lim * 0.8 ? 'warn' : ''}" style="width:${Math.min(100, (v / lim) * 100)}%;--c:${categoryColor(c)}"></i></span>` : fixed ? '' : 'No limit'}</span
        >${icon('i-chev')}
      </button>
      <div class="crow-b" ${open ? '' : ' hidden'}>
        <div>
          <div>
            <h4>Always file here</h4>
            <div class="rules">
              ${rules.map((r) => html`<span class="rule">${escapeHtml(titleCase(r.match))}<button data-act="unrule" data-match="${escapeHtml(r.match)}" aria-label="Remove ${escapeHtml(r.match)}">${icon('i-x')}</button></span>`).join('') || '<small class="note">No rules yet.</small>'}
            </div>
          </div>
          <form class="inline" data-form="rule">
            <input
              class="input"
              name="shop"
              placeholder="A shop or word, e.g. Blinkit"
              aria-label="Shop or word"
            /><button class="btn">Add rule</button>
          </form>
          ${
            fixed
              ? ''
              : html`<div>
                  <h4>Monthly limit</h4>
                  <form class="inline" data-form="limit">
                    <input
                      class="input"
                      name="amt"
                      type="number"
                      min="0"
                      inputmode="numeric"
                      placeholder="No limit"
                      value="${lim || ''}"
                      aria-label="Monthly limit in rupees"
                    /><button class="btn">Save</button>
                  </form>
                </div>`
          }
          <div class="inline">
            <button
              class="btn ghost"
              data-go="${escapeHtml(JSON.stringify({ view: 'spends', f: { cats: [c] } }))}"
            >
              ${icon('i-list')}See spends</button
            >${fixed ? '' : html`<button class="btn ghost" data-prefill="Rename ${escapeHtml(c.toLowerCase())} to ">${icon('i-pen')}Rename</button>`}${CUSTOM_COLORS[c] ? `<button class="btn ghost danger" data-act="delcat">${icon('i-trash')}Delete</button>` : ''}
          </div>
        </div>
      </div>
    </div>`;
  };
  $('#catPage').innerHTML = html`<div class="head">
      <h1>Categories</h1>
      <button class="btn primary" data-act="newcat">${icon('i-plus')}New category</button>
      <p>Or tell the chat: “file Blinkit as groceries”.</p>
    </div>
    <form class="newcat panel glass" id="newcat" hidden>
      <label class="field">Name<input class="input" name="name" required placeholder="e.g. Gifts" /></label>
      <div class="field">
        Colour
        <div class="swatches">
          ${SWATCHES.map((c, i) => html`<input type="radio" name="colour" value="${c}" style="--c:${c}" aria-label="Colour ${i + 1}" ${i === Object.keys(CUSTOM_COLORS).length % SWATCHES.length ? ' checked' : ''} />`).join('')}
        </div>
      </div>
      <label class="field"
        >Monthly limit, optional<input
          class="input"
          name="limit"
          type="number"
          min="0"
          inputmode="numeric"
          placeholder="No limit"
      /></label>
      <div class="inline">
        <button class="btn primary">Add</button
        ><button class="btn ghost" type="button" data-act="newcat">Cancel</button>
      </div>
    </form>
    <section class="panel glass">${spending.map(row).join('')}</section>
    <p class="cat-group">Not counted as spending</p>
    <section class="panel glass">${[...FIXED].map(row).join('')}</section>`;
}

export function setRowOpen(row, open) {
  const b = $('.crow-b', row);
  $('.crow-h', row).setAttribute('aria-expanded', open);
  if (!MOTION) return (b.hidden = !open);
  if (open) {
    b.hidden = false;
    gsap.fromTo(
      b,
      { height: 0, autoAlpha: 0 },
      {
        height: 'auto',
        autoAlpha: 1,
        duration: 0.4,
        ease: 'power3.out',
        clearProps: 'height,opacity,visibility',
      },
    );
  } else
    gsap.to(b, {
      height: 0,
      autoAlpha: 0,
      duration: 0.28,
      ease: 'power2.inOut',
      onComplete: () => {
        b.hidden = true;
        gsap.set(b, { clearProps: 'all' });
      },
    });
}
