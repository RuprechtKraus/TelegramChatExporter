'use strict';

// Pure import logic shared by the browser and the offline tests.
const Archive = (() => {
  const kinds = ['image', 'audio', 'video'];
  const fileLabel = { image: 'Фотография', audio: 'Аудио', video: 'Видео' };
  const cleanTitle = name => name.split('/').pop().replace(/\.json$/i, '')
    .replace(/_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d(?:-\d+)?$/, '') || 'Чат';
  const dateKey = time => {
    const d = new Date(time);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  };
  const preview = m => m?.text.trim() || fileLabel[m?.media?.type] || (m ? 'Сообщение без текста' : 'Нет сообщений');

  function attachment(raw, folder, files) {
    if (!raw || !kinds.includes(raw.type)) return null;
    const type = raw.type;
    if (['failed', 'skipped'].includes(raw.status)) return { type, status: raw.status };
    // Only local, explicitly selected media are eligible. Never resolve a URL from a JSON file.
    const path = typeof raw.path === 'string' ? raw.path.replaceAll('\\', '/') : '';
    const match = /^media\/((image|audio|video)_-?\d+\.[a-z0-9]{1,8})$/i.exec(path);
    const file = match && match[2] === type ? files.get(folder + path) || files.get(match[1]) : null;
    return { type, status: file ? 'downloaded' : 'missing', file };
  }

  function build(title, items, extra = {}) {
    items.sort((a, b) => a.time - b.time || (a.id ?? 0) - (b.id ?? 0));
    const byId = new Map(), senders = new Set(), media = [];
    items.forEach((m, i) => {
      if (m.id !== null) byId.set(m.id, i);
      senders.add(m.sender);
      if (m.media) media.push(i);
    });
    return { title, items, byId, senders, media, ...extra };
  }

  function parse(name, text, files = new Map()) {
    let source;
    try { source = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch { throw new Error('Не удалось прочитать JSON. Проверьте, что файл сохранён целиком.'); }
    if (!Array.isArray(source)) throw new Error('Выберите JSON из TelegramChatExporter со списком сообщений.');
    const folder = name.slice(0, name.lastIndexOf('/') + 1);
    const items = source.map((m, i) => {
      if (typeof m?.time !== 'string' || !Number.isFinite(Date.parse(m.time)) ||
          typeof m.sender !== 'string' || typeof m.text !== 'string')
        throw new Error('Неверный формат сообщения №' + (i + 1) + '. Нужны поля time, sender и text.');
      return {
        id: Number.isSafeInteger(m.id) ? m.id : null,
        reply: Number.isSafeInteger(m.replyToMessageId) ? m.replyToMessageId : null,
        time: Date.parse(m.time), sender: m.sender.trim() || 'Неизвестный отправитель',
        text: m.text, out: m.isOutgoing === true, media: attachment(m.media, folder, files)
      };
    });
    return build(cleanTitle(name), items, { key: name.split('/').pop() });
  }

  function search(chat, input) {
    const q = input.trim().toLowerCase(), hits = [];
    if (!q) return hits;
    chat.items.forEach((m, i) => {
      if (m.text.toLowerCase().includes(q) || m.sender.toLowerCase().includes(q)) hits.push(i);
    });
    return hits;
  }

  async function importFiles(entries) {
    const files = new Map(entries);
    const json = [...files.keys()].filter(name => /\.json$/i.test(name));
    if (!json.length) throw new Error('JSON не найден. Выберите папку, в которой лежат файл чата и папка media.');
    const results = [], errors = [];
    for (const name of json) {
      try { results.push(parse(name, await files.get(name).text(), files)); }
      catch (e) { errors.push(name.split('/').pop() + ' — ' + e.message); }
    }
    if (!results.length) throw new Error(errors[0]);
    return { results, errors };
  }

  return { build, parse, search, preview, importFiles, dateKey, fileLabel };
})();

if (typeof module !== 'undefined') module.exports = Archive;
