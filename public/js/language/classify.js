import {
  categoryCommand,
  fixCommand,
  goalCommand,
  parseBalance,
  parseMove,
  profileCommand,
} from './commands.js';
import { takeDates } from './dates.js';
import { intent } from './questions.js';
import { parseSpends } from './spends.js';

// reads one simple command and says what it is, without doing anything about it
export function classify(line) {
  const s = line
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, '');
  const question = s.match(/^ask:\s*(.*)$/)?.[1];
  if (/^(help\b(?! me)|what can you do|how does this work|what do you do)\b/.test(question ?? s))
    return { type: 'help' };
  if (question != null) return { type: 'ask', data: line.replace(/^ask:\s*/i, '') };

  const moved = takeDates(s);
  const move = parseMove(moved.s.replace(/\s+/g, ' ').trim());
  const readers = [
    ['profile', () => profileCommand(s)],
    ['goal', () => goalCommand(s)],
    ['move', () => move && { ...move, day: moved.dates[0]?.day }],
    ['category', () => categoryCommand(s)],
    ['fix', () => fixCommand(s)],
    ['balance', () => parseBalance(s)],
  ];
  for (const [type, read] of readers) {
    const data = read();
    if (data) return { type, data };
  }
  const asked = intent(s);
  if (asked) return asked === 'other' ? { type: 'ask', data: line } : { type: asked, data: s };
  const spends = parseSpends(s);
  return spends && { type: 'spends', data: spends };
}
