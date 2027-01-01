export const portName = 'lovconf.offscreen';
export const capacity = 12;

export function validWindow(ids: unknown): ids is number[] {
  return Array.isArray(ids) && ids.length >= 3 && ids.length <= 256 && ids[0] === 0 &&
    ids.at(-1) === 2 && Array.from(ids).every(id => Number.isInteger(id) && id >= 0 && id < 35_298);
}
