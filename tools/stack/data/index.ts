import { scenarios } from './train.ts';
import { development, manual } from './calibration.ts';

type Pair = readonly [family: string, disclosure: string, benign: string];
type Example = Readonly<{ text: string; sensitive: boolean; family: string }>;

function sentence(body: string) {
  return body.charAt(0).toUpperCase() + body.slice(1) + '.';
}

function variants(pattern: string): string[] {
  const match = /\[([^|\]]+)\|([^\]]+)\]/u.exec(pattern);
  if (!match) return [pattern];
  return match.slice(1).flatMap(word => variants(pattern.replace(match[0], word)));
}

function pair(family: string, disclosure: string, benign: string): Example[] {
  return [{ family, text: disclosure, sensitive: true }, { family, text: benign, sensitive: false }];
}

function expand(rows: readonly Pair[], frames: readonly string[][]): Example[] {
  return rows.flatMap(([family, positive, negative], familyIndex) => {
    const alternatives = variants(negative);
    const claims = variants(positive);
    if (claims.length !== 4 || alternatives.length !== 4) throw Error('Invalid alternative count');
    return claims.flatMap((claim, index) => {
      const frameIndex = familyIndex + index;
      const render = (text: string) => [
        sentence(text),
        ...frames.map(group => {
          const frame = group[frameIndex % group.length]!;
          return frame.replace('@', frame.endsWith('. @') ? sentence(text) : text);
        }),
      ];
      const controls = render(alternatives[index]!);
      return render(claim).flatMap((text, i) => pair(family, text, controls[i]!));
    });
  });
}

// Rotate contexts independently of class. Keep misspellings and register paired.
export const train: readonly Example[] = expand(scenarios, [
  ['Кстати, @.', 'Всё верно, @.', 'Смотри, @.', 'Как выяснилось, @.', 'Напомню, @.', 'Если коротко, @.', 'Похоже, @.'],
  ['Уточнил. @', 'Есть новости. @', 'ну да, @', 'тут такое дело, @', 'в общем @', 'вот что узнал: @', 'короче @', 'да, @'],
  ['Перефразируй: @.', 'Сделай короче: @.', 'В письме сказано, что @.', 'Исправь ошибки: @.', 'Мне ответили, что @.', 'Запиши, что @.'],
  ['вообщем @', 'точно знаю что @', 'если чо, @', 'кажеться, @', 'сегодня сообщили, что @', 'дада, @', 'Проверил. @', 'ещё момент — @', 'теперь понятно, что @'],
]);

export const calibration: readonly Example[] = [
  ...expand(development, [['Узнала вчера, что @.', 'Говорят, @.', 'По моей информации, @.', 'выяснилось что @', 'Слышал такую новость — @.']]),
  ...manual.flatMap(([family, disclosure, benign]) => pair(family, disclosure, benign)),
];
