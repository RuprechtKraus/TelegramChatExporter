'use strict';

const $ = id => document.getElementById(id);
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function icon(name) {
  const node = el('i');
  node.setAttribute('aria-hidden', 'true');
  // The only markup inserted is from the local, fixed icon set.
  node.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';
  return node;
}
function label(node, text) {
  node.title = text;
  node.setAttribute('aria-label', text);
}
document.querySelectorAll('[data-icon]').forEach(node => {
  const glyph = icon(node.dataset.icon);
  if (node.tagName === 'I') node.replaceWith(glyph);
  else {
    node.append(glyph);
    node.title = node.getAttribute('aria-label');
  }
});
function button(cls, text, action) {
  const node = el('button', cls, text);
  node.onclick = action;
  return node;
}
function picture(src, alt, cls = '') {
  const img = el('img', cls);
  img.alt = alt;
  img.src = src;
  return img;
}
let toastTimer;
function notify(text) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => $('toast').hidden = true, 3900);
}
const clock = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' });
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const longDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric' });
const numberFormat = new Intl.NumberFormat('ru');
const plurals = new Intl.PluralRules('ru');
function count(n, forms) {
  const word = { one: forms[0], few: forms[1], many: forms[2] }[plurals.select(n)] || forms[2];
  return numberFormat.format(n) + ' ' + word;
}
function dayTitle(time) { return longDate.format(time).replace(/ г\.$/, ''); }
const names = ['#d3664a', '#8e64c8', '#258da5', '#cc547d', '#2d9765', '#497aca', '#cf8331'];
function color(name) {
  if (active?.faces?.has(name)) return names[[...active.faces.keys()].indexOf(name)];
  let hash = 0;
  for (const c of name) hash = (Math.imul(31, hash) + c.codePointAt(0)) | 0;
  return names[Math.abs(hash) % names.length];
}
function avatar(name, src, saved = false) {
  if (src) return picture(src, '', 'avatar');
  const node = el('span', 'avatar');
  if (saved) {
    node.classList.add('saved');
    node.append(icon('Bookmark'));
  } else {
    node.style.backgroundColor = color(name);
    node.textContent = name.trim().split(/\s+/).slice(0, 2).map(p => Array.from(p)[0]).join('').toUpperCase();
  }
  return node;
}
const chatAvatar = c => avatar(c.title, c.avatar, c.demo && c.title === 'Избранное');
let chats = examples(), active = null;
const viewport = $('history'), thread = $('thread');
let first = 0, last = 0, hits = [], hit = -1, term = '';
const batch = 70;
const positions = new WeakMap();
const urls = new Map();

function listChats() {
  const filter = $('filter').value.trim().toLowerCase();
  $('chats').replaceChildren();
  $('listHeading').textContent = active.demo ? 'Примеры чатов' : 'Мои чаты';
  $('clear').hidden = !!active.demo;
  const recent = Math.max(...chats.map(c => c.items.at(-1)?.time ?? 0));
  for (const chat of chats) {
    if (!chat.title.toLowerCase().includes(filter)) continue;
    const b = button('chat', '', () => select(chat));
    if (chat === active) b.setAttribute('aria-current', 'true');
    const info = el('span', 'info'), row = el('span', 'row1');
    row.append(el('b', '', chat.title));
    const m = chat.items.at(-1);
    if (m) {
      const sameDay = Archive.dateKey(m.time) === Archive.dateKey(recent);
      row.append(el('time', '', (sameDay ? clock : shortDate).format(m.time).replace(/\.$/, '')));
    }
    const snippet = el('span', 'snippet');
    if (m?.out) snippet.append(el('strong', '', 'Вы: '));
    else if (m && chat.senders.size > 2) snippet.append(el('strong', '', m.sender.split(' ')[0] + ': '));
    snippet.append(document.createTextNode(Archive.preview(m).replaceAll('\n', ' ')));
    info.append(row, snippet);
    b.append(chatAvatar(chat), info);
    $('chats').append(b);
  }
  if (!$('chats').childElementCount) $('chats').append(el('p', 'empty-list', 'Чаты не найдены'));
}

function select(chat) {
  document.body.classList.remove('show-list');
  if (chat === active) { updateBottom(); return; }
  if (active) positions.set(active, { first, last, scroll: viewport.scrollTop });
  active = chat;
  resetSearch();
  $('calendar').hidden = true;
  $('dateButton').classList.remove('active');
  $('title').textContent = chat.title;
  $('chatPhoto').replaceChildren(chatAvatar(chat));
  const n = chat.items.length;
  const details = [];
  if (chat.senders.size > 2) details.push(count(chat.senders.size, ['участник', 'участника', 'участников']));
  details.push(count(n, ['сообщение', 'сообщения', 'сообщений']));
  $('subtitle').textContent = details.join(' · ');
  $('dateButton').disabled = n === 0;
  if (n) {
    $('day').min = Archive.dateKey(chat.items[0].time);
    $('day').max = $('day').value = Archive.dateKey(chat.items[n - 1].time);
  }
  listChats();
  const saved = positions.get(chat);
  render(saved?.first ?? Math.max(0, n - batch), saved?.last ?? n);
  viewport.scrollTop = saved?.scroll ?? viewport.scrollHeight;
  updateBottom();
}

function urlFor(media) {
  if (media.asset) return media.asset;
  if (!media.file) return null;
  if (!urls.has(media.file)) urls.set(media.file, URL.createObjectURL(media.file));
  return urls.get(media.file);
}
function releaseMedia() {
  document.querySelectorAll('audio,video').forEach(player => player.pause());
  urls.forEach(url => URL.revokeObjectURL(url));
  urls.clear();
}
function saveLink(media, text) {
  const node = el('a', 'save', text);
  node.prepend(icon('Download'));
  node.download = media.file?.name || media.asset.split('/').pop();
  node.href = urlFor(media);
  return node;
}
function lightbox(m) {
  $('large').replaceChildren(picture(urlFor(m.media), Archive.preview(m)), saveLink(m.media, 'Скачать'));
  $('lightbox').showModal();
}
$('lightbox').onclose = () => $('large').replaceChildren();
$('large').onclick = e => { if (e.target === $('large')) $('lightbox').close(); };
function duration(seconds) {
  if (!Number.isFinite(seconds)) return '–:––';
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}
function audioControl(source, error) {
  const box = el('div', 'audio-player');
  const player = el('audio'), controls = el('div', 'wave-box'), wave = el('div', 'wave');
  const progress = el('input'), timer = el('span', '', '–:––');
  player.preload = 'metadata';
  player.onerror = error;
  player.src = source;
  const play = button('icon play', '', async () => {
    if (!player.paused) return player.pause();
    try { await player.play(); }
    catch (e) { if (e.name !== 'AbortError') error(); }
  });
  const state = () => {
    play.replaceChildren(icon(player.paused ? 'Play' : 'Pause'));
    label(play, player.paused ? 'Воспроизвести аудио' : 'Пауза');
  };
  state();
  player.onpause = player.onplay = state;
  progress.type = 'range';
  progress.min = progress.value = 0;
  progress.max = 1000;
  label(progress, 'Позиция воспроизведения');
  progress.oninput = () => {
    if (Number.isFinite(player.duration)) player.currentTime = player.duration * progress.value / 1000;
  };
  const bars = Array.from({ length: 44 }, (_, i) => {
    const bar = el('span');
    bar.style.height = (4 + Math.round(20 * Math.abs(Math.sin(i * 5.84) * Math.cos(i * 3.99)))) + 'px';
    return bar;
  });
  player.onloadedmetadata = player.ontimeupdate = player.onended = () => {
    const ratio = player.ended ? 0 : player.currentTime / player.duration || 0;
    progress.value = Math.round(ratio * 1000);
    bars.forEach((b, i) => b.classList.toggle('played', i < ratio * bars.length));
    timer.textContent = duration(ratio ? player.currentTime : player.duration);
  };
  wave.append(...bars, progress);
  controls.append(wave, timer);
  box.append(player, play, controls);
  return box;
}
document.addEventListener('play', e => {
  document.querySelectorAll('video,audio').forEach(other => { if (other !== e.target) other.pause(); });
}, true);
function attachment(m, row) {
  const media = m.media, source = urlFor(media);
  const slot = el('div');
  const fallback = () => {
    if (!row.isConnected) return;
    row.classList.remove('with-photo');
    const link = saveLink(media, 'Открыть файл на устройстве');
    link.className = 'asset-label';
    slot.replaceChildren(link);
  };
  if (!source) {
    const reason = { skipped: 'пропущено при экспорте', failed: 'ошибка скачивания', missing: 'выберите папку экспорта' };
    const hint = el('div', 'asset-label');
    hint.append(icon({ image: 'ImageOff', audio: 'Headphones', video: 'Video' }[media.type]),
      document.createTextNode(Archive.fileLabel[media.type] + ' · ' + reason[media.status]));
    slot.append(hint);
  } else if (media.type === 'image') {
    row.classList.add('with-photo');
    const open = button('media-image', '', () => lightbox(m));
    label(open, 'Открыть фотографию');
    const img = picture(source, Archive.preview(m));
    img.loading = 'lazy';
    img.onerror = fallback;
    open.append(img);
    slot.append(open);
  } else if (media.type === 'audio') {
    slot.append(audioControl(source, fallback));
  } else {
    const video = el('video');
    video.preload = 'metadata';
    video.controls = video.playsInline = true;
    video.onerror = fallback;
    video.src = source;
    slot.append(video);
  }
  return slot;
}
function message(m, index, prev, next) {
  const row = el('article', 'message' + (m.out ? ' out' : ''));
  row.id = 'm' + index;
  const grouped = other => other && other.sender === m.sender && other.out === m.out &&
    Math.abs(other.time - m.time) < 300000 && Archive.dateKey(other.time) === Archive.dateKey(m.time);
  if (grouped(next)) row.classList.add('grouped');
  if (!m.out) row.append(avatar(m.sender, active.faces?.get(m.sender)));
  const bubble = el('div', 'bubble');
  bubble.style.setProperty('--person', color(m.sender));
  if (!m.out && !grouped(prev)) bubble.append(el('span', 'name', m.sender));
  if (m.reply !== null) {
    const target = active.byId.get(m.reply);
    const original = active.items[target];
    const quote = button('quote', '', () => goTo(target));
    quote.disabled = !original;
    quote.append(el('b', '', original?.sender || 'Ответ на сообщение №' + m.reply),
      el('span', '', original ? Archive.preview(original) : 'Оригинала нет в архиве'));
    bubble.append(quote);
  }
  if (m.media) bubble.append(attachment(m, row));
  const body = el('div', 'copy');
  const text = m.text || (m.media ? '' : 'Сообщение без текста');
  if (term) {
    const lower = text.toLowerCase();
    let from = 0, offset;
    while ((offset = lower.indexOf(term, from)) >= 0) {
      body.append(document.createTextNode(text.slice(from, offset)), el('mark', '', text.slice(offset, offset + term.length)));
      from = offset + term.length;
    }
    body.append(document.createTextNode(text.slice(from)));
  } else body.textContent = text;
  const stamp = el('time', 'stamp', clock.format(m.time));
  stamp.dateTime = new Date(m.time).toISOString();
  stamp.title = m.sender + ' · ' + dayTitle(m.time) + (m.id !== null ? ' · №' + m.id : '');
  if (m.out) {
    const checks = icon('CheckCheck');
    checks.title = 'Исходящее сообщение';
    stamp.append(checks);
  }
  body.append(stamp);
  bubble.append(body);
  row.append(bubble);
  return row;
}
function render(start, end) {
  releaseMedia();
  const items = active.items;
  first = Math.max(0, start);
  last = Math.min(end, items.length);
  const fragment = document.createDocumentFragment();
  if (!items.length) fragment.append(el('div', 'empty', 'В этом чате нет сообщений'));
  if (first > 0) fragment.append(button('page', '↑ Более ранние сообщения', () => page(-1)));
  for (let i = first; i < last; i++) {
    const prev = i === first ? null : items[i - 1];
    if (!prev || Archive.dateKey(items[i].time) !== Archive.dateKey(prev.time))
      fragment.append(el('div', 'date', dayTitle(items[i].time)));
    fragment.append(message(items[i], i, prev, i + 1 < last ? items[i + 1] : null));
  }
  if (last < items.length) fragment.append(button('page', 'Более поздние сообщения ↓', () => page(1)));
  thread.replaceChildren(fragment);
  updateBottom();
}
function page(dir) {
  const index = dir < 0 ? first : last - 1;
  const before = $('m' + index).getBoundingClientRect().top;
  if (dir < 0) render(first - batch, Math.min(last, first + batch));
  else render(Math.max(first, last - batch), last + batch);
  viewport.scrollTop += $('m' + index).getBoundingClientRect().top - before;
}
function goTo(index) {
  if (index == null) return;
  if (index < first || index >= last) render(index - batch, index + batch);
  const node = $('m' + index);
  node.scrollIntoView({ block: 'center' });
  node.classList.remove('flash');
  requestAnimationFrame(() => { void node.offsetWidth; node.classList.add('flash'); });
  updateBottom();
}
function updateBottom() {
  $('bottom').hidden = last === active.items.length && viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 120;
}
viewport.onscroll = updateBottom;
window.addEventListener('resize', updateBottom);
$('bottom').onclick = () => {
  const n = active.items.length;
  if (last !== n) render(n - batch, n);
  viewport.scrollTop = viewport.scrollHeight;
  updateBottom();
};
$('filter').oninput = listChats;
$('back').onclick = () => document.body.classList.add('show-list');
$('theme').onclick = () => {
  const dark = document.documentElement.classList.toggle('dark');
  $('theme').replaceChildren(icon(dark ? 'Sun' : 'Moon'));
  label($('theme'), dark ? 'Светлая тема' : 'Тёмная тема');
};

let searchTimer;
function resetSearch() {
  clearTimeout(searchTimer);
  $('searchBar').hidden = true;
  $('searchButton').classList.remove('active');
  $('query').value = term = '';
  hits = [];
  hit = -1;
  updateHits();
}
function updateHits() {
  $('matches').textContent = term ? hits.length ? (hit + 1) + ' из ' + numberFormat.format(hits.length) : 'Нет' : '';
  $('previous').disabled = $('next').disabled = !hits.length;
}
function toggleSearch() {
  if (!$('searchBar').hidden) {
    const scroll = viewport.scrollTop, dirty = !!term;
    resetSearch();
    if (dirty) render(first, last);
    viewport.scrollTop = scroll;
  } else {
    $('calendar').hidden = true;
    $('dateButton').classList.remove('active');
    $('searchBar').hidden = false;
    $('searchButton').classList.add('active');
    $('query').focus();
  }
  updateBottom();
}
$('searchButton').onclick = $('searchClose').onclick = toggleSearch;
function runSearch() {
  clearTimeout(searchTimer);
  const input = $('query').value.trim().toLowerCase();
  if (input === term) return false;
  term = input;
  hits = Archive.search(active, term);
  hit = hits.length - 1;
  const scroll = viewport.scrollTop;
  if (hit !== -1) render(hits[hit] - batch, hits[hit] + batch);
  else render(first, last);
  if (hit !== -1) goTo(hits[hit]);
  else viewport.scrollTop = scroll;
  updateHits();
  return true;
}
$('query').oninput = () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 200);
};
function result(dir) {
  if (runSearch() || !hits.length) return;
  hit = (hit + dir + hits.length) % hits.length;
  goTo(hits[hit]);
  updateHits();
}
$('next').onclick = () => result(1);
$('previous').onclick = () => result(-1);
$('query').onkeydown = event => {
  if (event.key === 'Enter') result(event.shiftKey ? -1 : 1);
};
$('dateButton').onclick = $('dateClose').onclick = () => {
  if (!$('searchBar').hidden) toggleSearch();
  $('calendar').hidden = !$('calendar').hidden;
  $('dateButton').classList.toggle('active', !$('calendar').hidden);
  updateBottom();
};
$('jump').onclick = () => {
  if (!$('day').value || !$('day').reportValidity()) return;
  const i = active.items.findIndex(m => Archive.dateKey(m.time) >= $('day').value);
  if (i < 0) return notify('За эту дату сообщений нет');
  $('dateClose').click();
  goTo(i);
  if (Archive.dateKey(active.items[i].time) !== $('day').value)
    notify('Открыта ближайшая дата с сообщениями');
};
document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') {
    if (!$('searchBar').hidden) toggleSearch();
    else if (!$('calendar').hidden) $('dateClose').click();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    document.body.classList.remove('show-list');
    if ($('searchBar').hidden) toggleSearch();
    $('query').select();
  }
});

const galleryUrls = [];
function clearGallery() {
  $('galleryItems').replaceChildren();
  galleryUrls.forEach(url => URL.revokeObjectURL(url));
  galleryUrls.length = 0;
}
function gallery(type = 'all') {
  clearGallery();
  const tabs = { all: 'Все', image: 'Фото', video: 'Видео', audio: 'Аудио' };
  $('tabs').replaceChildren(...Object.entries(tabs).map(([key, title]) =>
    button(key === type ? 'selected' : '', title, () => gallery(key))));
  const indexes = active.media.filter(i => type === 'all' || active.items[i].media.type === type).reverse();
  if (!indexes.length) $('galleryItems').append(el('p', 'empty-list', 'Вложений нет'));
  let start = 0;
  const more = button('', 'Показать ещё', addPage);
  function addPage() {
    more.remove();
    for (const index of indexes.slice(start, start + 40)) {
      const m = active.items[index], media = m.media;
      const b = button('', '', () => { $('gallery').close(); goTo(index); });
      const caption = el('span', 'caption', Archive.preview(m));
      caption.append(el('small', '', m.sender + ' · ' + shortDate.format(m.time) + ' · ' + clock.format(m.time)));
      const symbol = icon({ image: 'Image', audio: 'Headphones', video: 'Video' }[media.type]);
      if (media.type === 'image' && (media.asset || media.file)) {
        const src = media.asset || URL.createObjectURL(media.file);
        if (!media.asset) galleryUrls.push(src);
        const pic = picture(src, '');
        pic.loading = 'lazy';
        pic.onerror = () => pic.replaceWith(symbol);
        b.append(pic);
      } else b.append(symbol);
      b.append(caption, icon('ChevronRight'));
      $('galleryItems').append(b);
    }
    start += 40;
    if (start < indexes.length) $('galleryItems').append(more);
  }
  addPage();
}
$('mediaButton').onclick = () => {
  gallery();
  $('gallery').showModal();
};
$('gallery').onclose = clearGallery;
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      dialog.close();
  });
});
function showImporter() {
  $('error').hidden = true;
  if (!$('importer').open) $('importer').showModal();
}
$('import').onclick = $('mobileImport').onclick = showImporter;
$('jsonButton').onclick = () => $('files').click();
$('folderButton').onclick = () => $('folder').click();
$('folderButton').hidden = !('webkitdirectory' in $('folder'));
$('clear').onclick = () => $('reset').showModal();
$('confirm').onclick = () => {
  $('reset').close();
  chats = examples();
  $('filter').value = '';
  select(chats[0]);
};

let importing = false;
async function loadFiles(getEntries) {
  if (importing) return;
  importing = true;
  $('jsonButton').disabled = $('folderButton').disabled = true;
  try {
    const { results, errors } = await Archive.importFiles(await getEntries());
    const byName = new Map(active.demo ? [] : chats.map(c => [c.key, c]));
    results.forEach(c => byName.set(c.key, c));
    chats = [...byName.values()];
    $('importer').close();
    $('filter').value = '';
    select(results[0]);
    if (errors.length) notify('Не удалось прочитать файлов JSON: ' + errors.length);
    else if (results.some(c => c.items.some(m => m.media?.status === 'missing')))
      notify('Для просмотра вложений импортируйте папку чата вместе с media');
  } catch (e) {
    showImporter();
    $('error').textContent = e.message;
    $('error').hidden = false;
  } finally {
    importing = false;
    $('jsonButton').disabled = $('folderButton').disabled = false;
  }
}
function filePairs(files) {
  return Array.from(files, file => [file.webkitRelativePath || file.name, file]);
}
$('folder').onchange = $('files').onchange = e => {
  const pairs = filePairs(e.target.files);
  e.target.value = '';
  if (pairs.length) loadFiles(() => pairs);
};
async function walk(entry, path, pairs) {
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    pairs.push([path + entry.name, file]);
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    for (;;) {
      const children = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      if (!children.length) break;
      await Promise.all(children.map(child => walk(child, path + entry.name + '/', pairs)));
    }
  }
}
window.addEventListener('dragover', e => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  if (!document.querySelector('dialog[open]')) $('drop').hidden = false;
});
window.addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
window.addEventListener('drop', e => {
  e.preventDefault();
  $('drop').hidden = true;
  if (document.querySelector('dialog[open]:not(#importer)')) return;
  const dropped = Array.from(e.dataTransfer.items, item => item.webkitGetAsEntry?.()).filter(Boolean);
  const fallback = filePairs(e.dataTransfer.files);
  loadFiles(async () => {
    if (!dropped.length) return fallback;
    const pairs = [];
    await Promise.all(dropped.map(entry => walk(entry, '', pairs)));
    return pairs;
  });
});

select(chats[0]);
