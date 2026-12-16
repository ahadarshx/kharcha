export const state = {
  now: null,
  today: null,
  cycle: null,
  lastCycle: null,
  last30: null,
  userName: '',
  accounts: [],
  entries: [],
  nextId: 1,
  rules: [],
  goals: [],
  wishes: [],
  saveGoal: 0,
  profile: {},
  memory: [],
  choices: {},
  style: {},
  onboarded: false,
  view: 'chat',
  model: 'Quick',
  status: {},
  chats: [],
  currentChat: null,
  attachments: [],
  queue: [],
  balanceCheck: null,
  asking: null,
  wokeAt: 0,
  historyShown: 25,
  openPopover: null,
  filters: null,
  selectedId: null,
  openCategory: null,
  onboardStep: 0,
  recorder: null,
  recordTimer: null,
  saveTimer: null,
  saving: Promise.resolve(),
};

export const CATEGORIES = {
  Food: 'food',
  Groceries: 'groc',
  Transport: 'trans',
  Shopping: 'shop',
  Bills: 'bills',
  Subscriptions: 'subs',
  Rent: 'rent',
  Health: 'health',
  Fun: 'fun',
  Other: 'other',
  Savings: 'save',
  Income: 'income',
  Transfer: 'move',
};

export const CUSTOM_COLORS = {};

export const SWATCHES = ['#E8A23B', '#5EC27A', '#4FB3E8', '#B583F0', '#F07BA6', '#E8725A'];

export const LIMITS = {};

export const FIXED = new Set(['Income', 'Savings', 'Transfer']);

export const accountById = (id) => state.accounts.find((a) => a.id === id);

export const SOURCES = {
  chat: ['Chat', 'i-chat'],
  sms: ['Bank SMS', 'i-sms'],
  statement: ['Statement', 'i-file'],
  screenshot: ['Screenshot', 'i-image'],
};

export const EVERYDAY = new Set(['Food', 'Groceries', 'Transport', 'Shopping', 'Fun', 'Other', 'Health']);

export const CAT_WORDS = [
  [
    /zomato|swiggy|lunch|dinner|breakfast|chai|tea\b|coffee|food|biryani|pizza|snack|chocolate|juice|ice ?cream|momo|maggi|samosa|burger|dosa|restaurant|cafe|vada|pav\b|paneer|thali|rolls?\b|dabeli|poha|idli/,
    'Food',
  ],
  [/blinkit|zepto|kirana|grocer|milk|vegetable|sabzi/, 'Groceries'],
  [/autos?\b|uber|ola\b|rapido|cabs?\b|metro\b|bus\b|petrol|trains?\b|parking/, 'Transport'],
  [
    /amazon|flipkart|myntra|shirt|shoes|clothes|earphone|face ?(?:cream|wash)|shampoo|perfume|nykaa|sunscreen|moisturi|cable\b|charger|headphone|laptop|phones?\b|mobile\b/,
    'Shopping',
  ],
  [/rent\b/, 'Rent'],
  [/electric|wifi|airtel|recharge|bills?\b/, 'Bills'],
  [
    /netflix|spotify|prime|hotstar|jiosaavn|icloud|apple (?:i?cloud|one|music|tv)|google one|youtube/,
    'Subscriptions',
  ],
  [/movie|pvr|bowling|party|drinks/, 'Fun'],
  [/medicine|pharmacy|doctor|gym/, 'Health'],
].map(([re, c]) => [new RegExp(`\\b(?:${re.source})`), c]);
