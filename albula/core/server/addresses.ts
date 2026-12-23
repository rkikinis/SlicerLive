// THE TABLE OF ADDRESSES, the server's core (Albula version 2; Ron, 2026-11-14, DECISIONS.md "Step 3a as built" item 6:
// "each module registers its addresses with the core, which keeps the page-and-key check in one place"; SERVER-CORE.md
// item 2). Runs in Deno, never in the page. Nothing medical here.
//
// Each module claims the addresses it answers, by their first parts ("api/manage"); one claim fits a request at most.
// Two claims of one address, or one claim inside another, are refused when they are made, so the server does not start with two modules
// answering one address. The check that a request which changes something comes from Albula's own page with its key is
// made by the core's door (door.ts), before the claim's answer runs: every request that is not a reading (GET, HEAD)
// is such a request (a reading never changes anything: the core's rule, door.ts), so a module cannot forget the check.

/** A module's answer: the request, its address, and the parts of the address after the claimed ones. */
export type Answer = (req: Request, url: URL, rest: string[]) => Promise<Response>;

/** One claim: who claims it (a module's name, for the words when two claim one address), the address's first parts, and
 *  the answer. */
export interface Claim { owner: string; parts: readonly string[]; answer: Answer }

export class Addresses {
  #claims: Claim[] = [];

  /** `owner` claims every address that begins with `address` ("api/manage"). Throws if another claim has that beginning. */
  claim(owner: string, address: string, answer: Answer): void {
    const parts = address.split("/");
    if (!parts.length || parts.some((p) => !p || p.startsWith(".") || /[\\\0]/.test(p))) throw new Error(`Not an address to claim: “${address}”.`);
    // One address, one claim: a claim that is the beginning of another (critic 2026-11-16, third round, finding 4:
    // "api/databases" and "api/databases/current" would both be taken, the longer quietly winning) is refused too.
    const begins = (a: readonly string[], b: readonly string[]) => a.length <= b.length && a.every((p, i) => b[i] === p);
    const same = this.#claims.find((c) => begins(c.parts, parts) || begins(parts, c.parts));
    if (same) throw new Error(`Two modules claim the address /${address}: ${same.owner} (/${same.parts.join("/")}) and ${owner}.`);
    this.#claims.push({ owner, parts, answer });
  }

  /** The claim that answers an address (its parts), and the parts after the claimed ones; or nothing. */
  find(parts: readonly string[]): { claim: Claim; rest: string[] } | undefined {
    for (const c of this.#claims) {
      if (c.parts.length <= parts.length && c.parts.every((p, i) => parts[i] === p)) return { claim: c, rest: parts.slice(c.parts.length) };
    }
    return undefined;
  }

  /** Every claim, for the test that walks them all. */
  list(): readonly Claim[] {
    return this.#claims;
  }
}
