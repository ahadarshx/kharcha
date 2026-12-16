// made-up spending for the demo and the evals. the same date always gives the same data
const DAY = 864e5;

const HABITS = [
  { merchant: 'Swiggy', cat: 'Food', amounts: [180, 420], chance: 0.45, hours: [20, 23] },
  { merchant: 'Canteen', cat: 'Food', amounts: [60, 120], chance: 0.6, hours: [13, 14] },
  { merchant: 'Chai', cat: 'Food', amounts: [15, 40], chance: 0.5, hours: [16, 18] },
  { merchant: 'Zepto', cat: 'Groceries', amounts: [150, 600], chance: 0.25, hours: [19, 21] },
  { merchant: 'Metro', cat: 'Transport', amounts: [40, 60], chance: 0.55, hours: [9, 10] },
  { merchant: 'Uber', cat: 'Transport', amounts: [120, 340], chance: 0.2, hours: [18, 22] },
  { merchant: 'Myntra', cat: 'Shopping', amounts: [500, 1800], chance: 0.06, hours: [21, 23] },
  { merchant: 'PVR', cat: 'Fun', amounts: [300, 700], chance: 0.07, hours: [18, 21] },
  { merchant: 'Pharmacy', cat: 'Health', amounts: [90, 400], chance: 0.05, hours: [11, 19] },
];

const MONTHLY = [
  { day: 2, merchant: 'Rent', cat: 'Rent', amt: 9000 },
  { day: 5, merchant: 'Airtel Wifi', cat: 'Bills', amt: 599 },
  { day: 12, merchant: 'Netflix', cat: 'Subscriptions', amt: 199 },
  { day: 15, merchant: 'Spotify', cat: 'Subscriptions', amt: 119 },
  { day: 18, merchant: 'Gym', cat: 'Health', amt: 1200 },
];

function randomFrom(seed) {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

export function sampleData(now = new Date(), days = 75) {
  const random = randomFrom(2026);
  const between = ([low, high]) => low + random() * (high - low);
  const tx = [];
  const add = (at, entry) => {
    if (at <= now)
      tx.push({
        id: tx.length + 1,
        at,
        dir: 'out',
        acc: 'HDFC',
        src: 'chat',
        worth: null,
        note: '',
        ...entry,
      });
  };
  for (let ago = days; ago >= 0; ago--) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
    const time = (hour) => new Date(+day + Math.floor(hour * 60) * 6e4);
    if (day.getDate() === 1) add(time(10), { merchant: 'Salary', cat: 'Income', amt: 42000, dir: 'in' });
    for (const { day: due, ...bill } of MONTHLY) if (day.getDate() === due) add(time(11), bill);
    for (const { merchant, cat, amounts, chance, hours } of HABITS) {
      if (random() > chance) continue;
      const amt = Math.round(between(amounts));
      const acc = amt < 100 && random() < 0.5 ? 'Cash' : random() < 0.25 ? 'SBI' : 'HDFC';
      const worth = cat === 'Shopping' && random() < 0.5 ? 'no' : null;
      add(time(between(hours)), { merchant, cat, amt, acc, worth });
    }
  }
  const account = (id, bal) => ({ id, bal, how: 'You told me', when: new Date(+now - DAY / 2) });
  return {
    meta: {
      v: 1,
      onboarded: true,
      me: 'Riya',
      accts: [account('HDFC', 18450), account('SBI', 6200), account('Cash', 850)],
      saveGoal: 6000,
      limits: { Food: 7000 },
      goals: [
        {
          name: 'Goa Trip',
          target: 30000,
          saved: 12000,
          from: new Date(+now - 60 * DAY),
          by: new Date(+now + 120 * DAY),
        },
      ],
      wishes: [['Headphones', 4999, new Date(+now - 3 * DAY)]],
      profile: { salary: 42000, fixed: 11117 },
      memory: [],
    },
    put: tx,
  };
}
