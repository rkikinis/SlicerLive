// THE SCREEN LENT TO A MODULE FOR A WHILE (Albula version 2, step 6 piece 6, 2026-11-26; the critic of Merge, finding 6).
// Page code. Nothing medical.
//
// Merge's review of the pairs rearranges the window (Four-Up, everything hidden but one pair, the review's colors) and puts it
// back at its end. What is on screen meanwhile is not the scene: the scene's keeping of its unsaved work, its Save, its opening
// and its closing wait until the screen is given back, each saying why in the lender's words. One lender at a time is
// enough today; several are counted.

const lenders: string[] = [];
const backWatchers = new Set<() => void>();

/** Lends the screen; `why` is what a waiting action says ("Merge's review is on the screen: finish it with Back to the
 *  list first."). Gives back the function that ends the loan (once). */
export function lendScreen(why: string): () => void {
  lenders.push(why);
  let back = false;
  return () => {
    if (back) return;
    back = true;
    const i = lenders.indexOf(why);
    if (i >= 0) lenders.splice(i, 1);
    if (!lenders.length) for (const f of [...backWatchers]) f();
  };
}

/** Told when the screen is the scene's again (the last loan given back); gives back the stop. */
export function onScreenBack(f: () => void): () => void {
  backWatchers.add(f);
  return () => { backWatchers.delete(f); };
}

/** Why the screen is lent now, or undefined when it is the scene's. */
export function screenLent(): string | undefined {
  return lenders[0];
}
