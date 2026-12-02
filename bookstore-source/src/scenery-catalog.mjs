export const SCENERY_FILES = Object.freeze({
  mountain: 'display/mountain.webp',
  aurora: 'scenery/aurora.webp',
  forest: 'display/forest.webp',
  snow: 'display/snow.webp',
  summer: 'display/summer.webp',
  autumn: 'display/autumn.webp',
});

// Northern Hemisphere seasons, based on the device's local calendar.
export function seasonalScenery(date) {
  const month = date.getMonth();
  if (month >= 2 && month <= 4) return 'forest';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'autumn';
  return 'snow';
}
