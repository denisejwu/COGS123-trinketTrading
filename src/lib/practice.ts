/**
 * The practice trader (Mochi) is only there so people can try things on
 * their own, so lists show at most ONE of their items. Real people's
 * items come first and fill the rest as classmates join.
 */
export const MAX_PRACTICE_SHOWN = 1;

/** Real people's items first (up to `maxReal`), then at most `maxPractice` practice items. */
export function realPeopleFirst<T>(
  items: T[],
  isPractice: (item: T) => boolean,
  maxReal = Infinity,
  maxPractice = MAX_PRACTICE_SHOWN,
) {
  const real = items.filter((item) => !isPractice(item)).slice(0, maxReal);
  const practice = items.filter(isPractice).slice(0, maxPractice);
  return [...real, ...practice];
}
