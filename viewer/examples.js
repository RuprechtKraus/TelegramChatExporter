'use strict';

// Fictional examples. Only these bundled records may refer to built-in assets.
function examples() {
  const anna = 'Анна Соколова', dima = 'Дима Волков', lera = 'Лера Ким', ilya = 'Илья Орлов';
  const faces = new Map([anna, dima, lera, ilya].map((name, i) => [name, 'assets/avatar' + i + '.webp']));
  const me = 'Вы';
  const photo = { type: 'image', asset: 'assets/lake.webp' };
  const audio = { type: 'audio', asset: 'assets/lake.mp3' };
  function sample(title, day, lines, avatar = faces.get(title)) {
    const items = lines.map(([hhmm, sender, text, reply = null, media = null, diff = 0], i) => ({
      id: i + 1, sender, text, reply, media, out: sender === me,
      time: new Date(2026, 6, day + diff, ...hhmm.split(':').map(Number)).getTime()
    }));
    return Archive.build(title, items, { avatar, faces, demo: true });
  }
  return [
    sample('Поход на Алтай', 18, [
      ['19:56', ilya, 'Как доберётесь до озера, напишите 👋', null, null, -1],
      ['20:02', me, 'Договорились! Выйдем с рассветом.', null, null, -1],
      ['09:12', anna, 'Мы на месте! Тут невероятно красиво 😍'],
      ['09:13', anna, 'Озеро Кучерлинское на рассвете', null, photo],
      ['09:15', me, 'Вау, какое отражение! 🔥', 4],
      ['09:16', dima, 'А вот как здесь звучит утро 🎧'],
      ['09:16', dima, '', null, audio],
      ['09:18', me, 'Хочу туда прямо сейчас! 😍']
    ], photo.asset),
    sample(anna, 18, [
      ['08:17', anna, 'Доброе утро! Как твои планы на выходные?'],
      ['08:20', me, 'Свободен в субботу. Прогуляемся?'],
      ['08:21', anna, 'Да! Заглянем за кофе у парка?'],
      ['08:24', me, 'В десять у фонтана?', 3],
      ['08:25', anna, 'Договорились, до субботы! 🙌']
    ]),
    sample(dima, 17, [
      ['17:46', me, 'Дим, скинешь запись с озера? Хочу послушать в наушниках.'],
      ['18:00', dima, 'Конечно, вот оригинал.', 1],
      ['18:01', dima, '', null, audio],
      ['18:03', me, 'Спасибо за запись!']
    ]),
    sample(lera, 16, [
      ['12:10', lera, 'Я взяла акварель и бумагу 🎨'],
      ['12:15', me, 'А я нашёл отличное место на берегу.'],
      ['12:16', me, '', null, photo],
      ['12:18', lera, 'Вот это вид! Сохранила для этюда.', 3]
    ]),
    sample(ilya, 14, [
      ['19:00', ilya, 'У тебя есть карта тропы?'],
      ['19:02', me, 'Да, уже сохранил офлайн. Давай сверимся вечером.'],
      ['19:03', ilya, 'Хорошо, я на связи 👍']
    ]),
    sample('Избранное', 12, [
      ['12:31', me, 'Купить билеты на автобус до Тюнгура.'],
      ['16:37', me, 'Список вещей в поход\n\n• Дождевик\n• Фонарик и батарейки\n• Термос\n• Карта\n• Зарядка для камеры']
    ])
  ];
}
