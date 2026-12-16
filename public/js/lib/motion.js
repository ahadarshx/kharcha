import { $, $$ } from './dom.js';
import { rupees } from './format.js';

export const MOTION = !!window.gsap && !matchMedia('(prefers-reduced-motion: reduce)').matches;

if (MOTION) document.documentElement.classList.add('motion');

const toArray = (els) => (els?.nodeType ? [els] : [...(els || [])]).filter(Boolean);

export const animateIn = (els, o = {}) => {
  els = toArray(els);
  if (MOTION && els.length)
    gsap.from(els, {
      y: 14,
      autoAlpha: 0,
      duration: 0.55,
      ease: 'power3.out',
      stagger: 0.045,
      clearProps: 'transform,opacity,visibility',
      ...o,
    });
};

export const countingFigure = (v) => `<span data-n="${Math.round(v)}">${rupees(v)}</span>`;

export function countUp(root) {
  if (MOTION)
    $$('[data-n]', root).forEach((el) => {
      const o = { v: 0 };
      gsap.to(o, {
        v: +el.dataset.n,
        duration: 1,
        ease: 'power3.out',
        onUpdate: () => (el.textContent = rupees(o.v)),
      });
    });
}

export function growBars(root) {
  const bars = $$('.bar i, .stack i, .budget .track i', root);
  if (MOTION && bars.length)
    gsap.from(bars, {
      scaleX: 0,
      transformOrigin: 'left center',
      duration: 0.9,
      ease: 'power3.out',
      stagger: 0.03,
      clearProps: 'transform',
    });
}

const smoothScrollers = new Map();

if (MOTION && window.Lenis) {
  [...$$('.scroll'), $('#histWrap')].forEach((el) =>
    smoothScrollers.set(el, new Lenis({ wrapper: el, content: el.firstElementChild, lerp: 0.11 })),
  );
  gsap.ticker.add((t) => smoothScrollers.forEach((l) => l.raf(t * 1000)));
  gsap.ticker.lagSmoothing(0);
}

export const scrollDown = () => {
  const s = $('#chatScroll'),
    l = smoothScrollers.get(s);
  if (!l) return (s.scrollTop = s.scrollHeight);
  l.resize();
  l.scrollTo(s.scrollHeight, { duration: 0.9, easing: (t) => 1 - (1 - t) ** 3 });
};
