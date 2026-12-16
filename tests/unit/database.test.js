import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDatabase } from '../../server/database.js';

test('saves everything or nothing', () => {
  const db = openDatabase(':memory:');
  db.save({
    meta: { v: 1 },
    put: [{ id: 1, amt: 40 }],
    chats: [{ id: 'a', title: 'Chai', at: '2026', html: '<p>' }],
  });
  assert.throws(() => db.save({ put: [{ id: 2, amt: 5 }, { id: 'bad' }], del: [1] }));
  assert.deepEqual(db.load().tx, [{ id: 1, amt: 40 }]);
  assert.equal(db.chatHtml('a'), '<p>');
  db.save({ del: [1], delChats: ['a'] });
  assert.deepEqual([db.load().tx, db.load().chats], [[], []]);
});
