'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Archive = require('../viewer/archive.js');

const message = { sender: 'Лена', text: 'Привет 👋', time: '2026-07-14T09:30:12+00:00' };
const json = rows => new File([JSON.stringify(rows)], 'history.json');
const media = (type, path, status = 'downloaded') => ({ type, path, status });

test('Old exports, BOM, Unicode and empty chats', () => {
  const name = 'Лето_2026-07-15_20-51-00-1234567.json';
  const chat = Archive.parse(name, '\uFEFF' + JSON.stringify([message]));
  assert.equal(chat.title, 'Лето');
  assert.equal(chat.items[0].text, message.text);
  assert.equal(chat.items[0].media, null);
  assert.equal(chat.byId.size, 0);
  assert.deepEqual(Archive.parse('chat.json', '[]').items, []);
});

test('Time ordering, simultaneous replies, missing originals, sender and text search', () => {
  const rows = [
    { ...message, id: 8, time: '2026-07-15T10:00:00Z', replyToMessageId: 99 },
    { ...message, id: 7, text: 'Ответ', replyToMessageId: 6, isOutgoing: true },
    { ...message, id: 6 }
  ];
  const chat = Archive.parse('chat.json', JSON.stringify(rows));
  assert.deepEqual(chat.items.map(m => m.id), [6, 7, 8]);
  assert.equal(chat.items[1].out, true);
  assert.equal(chat.byId.get(chat.items[1].reply), 0);
  assert.equal(chat.byId.has(chat.items[2].reply), false);
  assert.deepEqual(Archive.search(chat, ' привЕТ '), [0, 2]);
  assert.deepEqual(Archive.search(chat, 'лЕНа'), [0, 1, 2]);
});

test('Folders resolve same-named image, audio and video only next to their own JSON', async () => {
  const entries = [], files = [];
  for (const dir of ['A', 'B']) {
    const rows = [];
    for (const [type, ext] of [['image', 'jpg'], ['audio', 'ogg'], ['video', 'mp4']]) {
      const file = new File([dir], type + '_' + (rows.length + 1) + '.' + ext);
      files.push(file);
      entries.push([dir + '/media/' + file.name, file]);
      rows.push({ ...message, id: rows.length + 1, media: media(type, 'media/' + file.name) });
    }
    entries.push([dir + '/' + dir + '.json', json(rows)]);
  }
  const { results, errors } = await Archive.importFiles(entries);
  assert.equal(results.length, 2);
  assert.deepEqual(errors, []);
  results.flatMap(c => c.items).forEach((m, i) => assert.equal(m.media.file, files[i]));
});

test('Picking JSON with loose media works and disabled or failed attachments stay unavailable', async () => {
  const file = new File(['x'], 'image_1.png');
  const rows = [media('image', 'media\\image_1.png'), media('video', null, 'skipped'),
    media('audio', null, 'failed'), media('image', 'media/image_2.png')].map(m => ({ ...message, media: m }));
  const { results: [chat] } = await Archive.importFiles([['a.json', json(rows)], [file.name, file]]);
  assert.equal(chat.items[0].media.file, file);
  assert.deepEqual(chat.items.map(m => m.media.status), ['downloaded', 'skipped', 'failed', 'missing']);
});

test('JSON cannot supply a remote URL, asset, parent path or arbitrary local file', () => {
  for (const path of ['https://example.org/a.jpg', '../media/image_1.jpg', 'media/../private.txt', 'file:///a', 'media/other.txt']) {
    const raw = { ...message, media: { ...media('image', path), asset: 'https://example.org/' } };
    const chat = Archive.parse('x.json', JSON.stringify([raw]), new Map([[path, new File(['a'], 'a')]]));
    assert.equal(chat.items[0].media.status, 'missing');
    assert.equal(chat.items[0].media.asset, undefined);
  }
});

test('Invalid JSON gives an actionable error without discarding other chats', async () => {
  await assert.rejects(Archive.importFiles([]), /JSON не найден/);
  assert.throws(() => Archive.parse('a.json', '{'), /прочитать JSON/);
  const { results, errors } = await Archive.importFiles([['bad.json', json([{}])], ['valid.json', json([message])]]);
  assert.equal(results[0].title, 'valid');
  assert.equal(errors.length, 1);
});

test('Replies and search span multiple windows of history', () => {
  const rows = Array.from({ length: 205 }, (_, i) => ({ ...message, id: 205 - i, text: String(205 - i) }));
  rows[0].replyToMessageId = 1;
  const chat = Archive.parse('many.json', JSON.stringify(rows));
  assert.equal(chat.byId.get(chat.items.at(-1).reply), 0);
  assert.deepEqual(Archive.search(chat, '205'), [204]);
});
