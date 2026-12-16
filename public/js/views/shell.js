import { renderHistory } from '../chat/history.js';
import { tick } from '../finance/engine.js';
import { matchesSearch } from '../finance/ledger.js';
import { $, $$, app, chatEl } from '../lib/dom.js';
import { dayLabel, rupees } from '../lib/format.js';
import { categoryIcon, escapeHtml, html, icon } from '../lib/markup.js';
import { MOTION, animateIn, countUp, growBars } from '../lib/motion.js';
import { state } from '../state.js';
import { renderAccounts } from './accounts.js';
import { renderCategories } from './categories.js';
import { renderDashboard } from './dashboard.js';
import { renderGoals } from './goals.js';
import { renderHome } from './home.js';
import { renderInsights } from './insights.js';
import { renderStatus } from './status.js';
import {
  buildAccountFilter,
  buildCategoryFilter,
  buildSourceFilter,
  renderSpends,
  resetFilters,
  syncInputs,
} from './spends.js';

export function showView(v) {
  state.view = v;
  tick();
  $$('.view').forEach((s) => s.classList.toggle('on', s.id === 'v-' + v));
  app.classList.remove('drawer');
  renderHistory();
  ({
    chat: renderHome,
    dash: renderDashboard,
    spends: renderSpends,
    cats: renderCategories,
    insights: renderInsights,
    goals: renderGoals,
    accounts: renderAccounts,
  })[v]();
  animateView(v);
}

function animateView(v) {
  if (!MOTION) return;
  const root = $('#v-' + v);
  if (v === 'chat') {
    if (!chatEl.classList.contains('empty')) return;
    gsap.from('.hello .mark', {
      autoAlpha: 0,
      y: 8,
      duration: 0.6,
      ease: 'power3.out',
      clearProps: 'transform,opacity,visibility',
    });
    animateIn([$('.hello h1'), $('.composer'), $('.under'), ...$$('#pills .pill')], {
      delay: 0.06,
      stagger: 0.06,
    });
    return growBars(root);
  }
  animateIn($$('.page > *', root));
  if (v === 'spends') animateIn($$('#txs > li').slice(0, 14), { y: 8, stagger: 0.018, delay: 0.12 });
  if (v === 'cats') animateIn($$('.crow', root), { y: 10, stagger: 0.03, delay: 0.1 });
  countUp(root);
  growBars(root);
  if (v === 'insights')
    gsap.from($$('.hbar', root), {
      scaleY: 0,
      transformOrigin: '50% 100%',
      duration: 0.7,
      ease: 'power3.out',
      stagger: 0.012,
      delay: 0.15,
    });
  const line = $('.now-line', root);
  if (line) {
    const L = line.getTotalLength();
    gsap.fromTo(
      line,
      { strokeDasharray: L, strokeDashoffset: L },
      {
        strokeDashoffset: 0,
        duration: 1.2,
        delay: 0.15,
        ease: 'power2.inOut',
        onComplete: () => gsap.set(line, { clearProps: 'strokeDasharray,strokeDashoffset' }),
      },
    );
    gsap.from($$('.now-dot', root), {
      autoAlpha: 0,
      scale: 0.4,
      transformOrigin: '50% 50%',
      duration: 0.45,
      delay: 1.25,
      ease: 'back.out(2)',
    });
  }
}

export function moveNavHighlight() {
  if (!MOTION) return;
  const ind = $('.nav-ind'),
    cur = $('.nav [aria-current="page"]');
  if (!cur) return gsap.to(ind, { autoAlpha: 0, duration: 0.2 });
  if (+gsap.getProperty(ind, 'opacity') === 0) gsap.set(ind, { y: cur.offsetTop });
  gsap.to(ind, { y: cur.offsetTop, autoAlpha: 1, duration: 0.4, ease: 'power3.out' });
}

export function goTo(spec) {
  if (spec.view === 'spends') {
    resetFilters();
    Object.assign(state.filters, spec.f, { cats: new Set(spec.f?.cats), accs: new Set(spec.f?.accs) });
    syncInputs();
  }
  showView(spec.view);
}

export function togglePopover(id, btn) {
  const p = document.getElementById(id),
    was = p === state.openPopover;
  closePopover();
  if (was) return;
  btn.setAttribute('aria-expanded', 'true');
  ({
    catPop: buildCategoryFilter,
    accPop: buildAccountFilter,
    morePop: buildSourceFilter,
    mePop: renderStatus,
  })[id]?.();
  p.classList.add('on');
  state.openPopover = p;
  const r = btn.getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8)) + 'px';
  const up = r.bottom + p.offsetHeight + 8 > innerHeight;
  p.style.top = (up ? Math.max(8, r.top - p.offsetHeight - 6) : r.bottom + 6) + 'px';
  if (MOTION)
    gsap.fromTo(
      p,
      { autoAlpha: 0, y: up ? 6 : -6, scale: 0.98 },
      {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        duration: 0.22,
        ease: 'power2.out',
        clearProps: 'transform,opacity,visibility',
      },
    );
}

export function closePopover() {
  state.openPopover?.classList.remove('on');
  state.openPopover = null;
  $$('[data-pop]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

export function openPalette() {
  app.classList.remove('drawer');
  $('#palette').hidden = false;
  $('#palQ').value = '';
  renderPalette();
  $('#palQ').focus();
  if (MOTION) {
    gsap.fromTo(
      '#palette',
      { autoAlpha: 0 },
      { autoAlpha: 1, duration: 0.2, clearProps: 'opacity,visibility' },
    );
    gsap.fromTo(
      '.pal',
      { y: -14, scale: 0.98 },
      { y: 0, scale: 1, duration: 0.35, ease: 'power3.out', clearProps: 'transform' },
    );
  }
}

export function closePalette() {
  $('#palette').hidden = true;
}

export function renderPalette() {
  const q = $('#palQ').value.trim(),
    out = $('#palRes');
  if (!q) {
    out.innerHTML = `<p>Try “zomato”, “340”, “kotak dec” or a chat name.</p>`;
    return;
  }
  const tx = state.entries.filter((t) => matchesSearch(t, q)).sort((a, b) => b.at - a.at);
  const ch = state.chats.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()));
  out.innerHTML =
    (tx.length
      ? html`<h3>Transactions<span>${tx.length}</span></h3>
          ${tx
            .slice(0, 6)
            .map(
              (t) =>
                html`<button class="res" data-res="${t.id}">
                  ${categoryIcon(t.cat)}<span
                    ><b>${escapeHtml(t.merchant)}</b
                    ><small
                      >${dayLabel(t.at)} ·
                      ${t.dir === 'move' ? `${escapeHtml(t.acc)} → ${escapeHtml(t.to)}` : escapeHtml(t.acc)}</small
                    ></span
                  ><span class="v ${t.dir}">${t.dir === 'in' ? '+' : ''}${rupees(t.amt)}</span>
                </button>`,
            )
            .join('')}
          ${tx.length > 6 ? `<button class="res more" data-res="all">See all ${tx.length} in Spends</button>` : ''}`
      : '') +
      (ch.length
        ? html`<h3>Chats</h3>
            ${ch
              .slice(0, 5)
              .map(
                (c) =>
                  html`<button class="res" data-chat="${c.id}">
                    ${icon('i-chat')}<span><b>${escapeHtml(c.title)}</b></span>
                  </button>`,
              )
              .join('')}`
        : '') || `<p>Nothing matches “${escapeHtml(q)}”.</p>`;
}

const phone = matchMedia('(max-width: 760px)');

export function setRail(on) {
  app.classList.toggle('collapsed', on);
  const b = $('.brand .sqr');
  b.setAttribute('aria-expanded', !on);
  b.setAttribute('aria-label', on ? 'Open sidebar' : 'Close sidebar');
  b.title = `${on ? 'Open' : 'Close'} sidebar (Ctrl .)`;
  $$('.side .nav button, .side .find, .side .me').forEach((x) =>
    on ? (x.title = $('.lb b', x)?.textContent || $('.lb', x).textContent) : x.removeAttribute('title'),
  );
}

export function toggleSide() {
  if (phone.matches) return app.classList.toggle('drawer');
  const on = !app.classList.contains('collapsed');
  setRail(on);
  localStorage.setItem('kharcha-side', on ? 'off' : 'on');
}
