import { amountsIn } from '../language/amounts.js';

const PERCENT = /\d+(?:\.\d+)?%/g;

const knownFigures = (source) => ({
  amounts: new Set(amountsIn(source.toLowerCase())),
  percents: new Set(source.match(PERCENT) || []),
});

// small numbers are days or counts, so only larger ones need a source
const isKnown = (n, amounts) => n < 32 || amounts.has(n) || [...amounts].some((k) => Math.round(k) === n);

export const isGroundedAmount = (n, source) => knownFigures(source).amounts.has(n);

export function checkFigures(answer, source) {
  const { amounts, percents } = knownFigures(source);
  const kept = [];
  const dropped = [];
  const sentences = String(answer)
    .replace(/\$\s?(?=\d)/g, '₹')
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((s) => s.trim());
  for (const sentence of sentences) {
    const percentsOk = (sentence.match(PERCENT) || []).every((p) => percents.has(p));
    const amountsOk = amountsIn(sentence.replace(PERCENT, ' ')).every((n) => isKnown(n, amounts));
    (percentsOk && amountsOk ? kept : dropped).push(sentence);
  }
  return { text: kept.join(' ').trim(), dropped };
}
