// Hong Kong Observatory Gregorian–Lunar Conversion Tables, 2026–2035.
// https://www.hko.gov.hk/en/gts/time/conversion1_text.htm
const firstYear = 2026;
const springDays = [4, 4, 4, 3, 4, 4, 4, 3, 4, 4];
const autumnDays = [7, 8, 7, 7, 7, 8, 7, 7, 7, 7];
const winterDays = [22, 22, 21, 21, 22, 22, 21, 21, 22, 22];

export function solarTermDecor(date) {
  const local = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const index = local.getUTCFullYear() - firstYear;
  const month = local.getUTCMonth();
  const day = local.getUTCDate();
  if (month === 1 && day >= springDays[index] && day < springDays[index] + 3) return 'beginning-of-spring';
  if (month === 7 && day >= autumnDays[index] && day < autumnDays[index] + 3) return 'beginning-of-autumn';
  if (month === 11 && day >= winterDays[index] && day < winterDays[index] + 3) return 'winter-solstice';
  return null;
}
