import { breathe } from './breathe';

type Make = () => Float32Array;
const shelf = new Map<string, Float32Array>();

/** Makes loops one by one while the course loads, so the start of the race does not wait for all of them at once. */
export async function prepareLoops(loops: Array<[key: string, make: Make]>) {
  shelf.clear();
  for (const [key, make] of loops) {
    shelf.set(key, make());
    await breathe();
  }
}

/** The prepared loop, handed over once, or a new one. */
export function takeLoop(key: string, make: Make): Float32Array {
  const ready = shelf.get(key);
  shelf.delete(key);
  return ready ?? make();
}
