/** The app wears its Christmas dress all through December. */
export const isNoel = (d = new Date()) => d.getMonth() === 11;
/** The wish is only said until the day after Christmas. */
export const saysNoel = (d = new Date()) => isNoel(d) && d.getDate() <= 26;
