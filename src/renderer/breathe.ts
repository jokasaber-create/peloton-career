/** Lets the page draw and answer in the middle of long work. */
export const breathe = () => new Promise<void>((done) => setTimeout(done, 0));

/** Call often in a long loop: steps aside whenever the page has been held for `heldMs`. */
export function breather(heldMs = 12): () => Promise<void> | null {
  let since = performance.now();
  return () => {
    if (performance.now() - since < heldMs) return null;
    return breathe().then(() => void (since = performance.now()));
  };
}
