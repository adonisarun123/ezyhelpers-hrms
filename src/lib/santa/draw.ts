/**
 * Secret Santa draw: who gives to whom. Pure module (no DB) so it can be tested.
 *
 * Every joined person gives once and receives once. Hard rules ("require")
 * remove a pairing; soft rules ("prefer") add a penalty, and the solver picks
 * the lowest-penalty arrangement it can find. Random noise breaks ties, so two
 * draws on the same roster differ. Results can contain cycles of any length,
 * so odd-sized groups work.
 */
import { randomInt } from "node:crypto";

export type RuleMode = "off" | "prefer" | "require";
export const RULE_MODES: RuleMode[] = ["off", "prefer", "require"];
export const isRuleMode = (v: unknown): v is RuleMode => typeof v === "string" && (RULE_MODES as string[]).includes(v);

export type DrawPerson = {
  id: number; // participant id
  name: string;
  employeeId: number | null;
  department: string | null;
  managerEmployeeId: number | null;
};

export type DrawRules = {
  /** Give to someone outside your own department. */
  department: RuleMode;
  /** Managers and their direct reports don't get each other. */
  manager: RuleMode;
  /** If A gives to B, B doesn't give back to A. */
  mutual: RuleMode;
};

/** "from" must not give to "to"; with both, "to" must not give to "from" either. */
export type Exclusion = { from: number; to: number; both: boolean };

export type DrawInput = {
  people: DrawPerson[];
  rules: DrawRules;
  exclusions: Exclusion[];
  /** Giver→recipient employee ids from an earlier exchange, avoided where possible. */
  previous?: Array<[number, number]>;
};

export type Unmet = { department: number; manager: number; mutual: number; repeat: number };
export type DrawResult =
  | { ok: true; pairs: Map<number, number>; unmet: Unmet }
  | { ok: false; code: "TOO_FEW" | "NO_SOLUTION" | "SEARCH_LIMIT"; message: string; stuck: string[] };

export const MIN_PEOPLE = 3;

const norm = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/** Same department, compared case-insensitively. People with no department never clash. */
export function sameDepartment(a: DrawPerson, b: DrawPerson) {
  const da = norm(a.department), dbb = norm(b.department);
  return da !== "" && da === dbb;
}

/** One is the other's direct manager. */
export function managerPair(a: DrawPerson, b: DrawPerson) {
  return (a.employeeId != null && b.managerEmployeeId === a.employeeId)
    || (b.employeeId != null && a.managerEmployeeId === b.employeeId);
}

/** Builds quick lookups for the pairing rules. */
export function ruleBook(input: DrawInput) {
  const excluded = new Set<string>();
  for (const x of input.exclusions) {
    excluded.add(`${x.from}>${x.to}`);
    if (x.both) excluded.add(`${x.to}>${x.from}`);
  }
  const prev = new Set((input.previous ?? []).map(([g, r]) => `${g}>${r}`));
  const { rules } = input;

  /** Whether giver may give to recipient under the hard rules (ignores the two-way rule). */
  const allowed = (g: DrawPerson, r: DrawPerson) => {
    if (g.id === r.id) return false;
    if (excluded.has(`${g.id}>${r.id}`)) return false;
    if (rules.department === "require" && sameDepartment(g, r)) return false;
    if (rules.manager === "require" && managerPair(g, r)) return false;
    return true;
  };
  const isRepeat = (g: DrawPerson, r: DrawPerson) =>
    g.employeeId != null && r.employeeId != null && prev.has(`${g.employeeId}>${r.employeeId}`);
  /** Soft-rule penalty for this pairing. */
  const penalty = (g: DrawPerson, r: DrawPerson) =>
    (rules.department === "prefer" && sameDepartment(g, r) ? 1 : 0)
    + (rules.manager === "prefer" && managerPair(g, r) ? 1 : 0)
    + (isRepeat(g, r) ? 1 : 0);
  return { allowed, penalty, isRepeat };
}

/**
 * Minimum-cost assignment (Hungarian algorithm, O(n³)). cost[i][j] is the cost
 * of row i taking column j. Returns the column for each row.
 */
export function assign(cost: number[][]): number[] {
  const n = cost.length;
  const INF = Number.POSITIVE_INFINITY;
  const u = new Float64Array(n + 1), v = new Float64Array(n + 1);
  const p = new Int32Array(n + 1), way = new Int32Array(n + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(n + 1).fill(INF);
    const used = new Uint8Array(n + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = INF, j1 = 0;
      const row = cost[i0 - 1];
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = row[j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = new Array<number>(n);
  for (let j = 1; j <= n; j++) out[p[j] - 1] = j - 1;
  return out;
}

/** A forbidden pairing costs this much, far more than every soft penalty together. */
const BLOCKED = 1e6;

function shuffle<T>(xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** People who can't give to anyone, or can't receive from anyone, under the hard rules. */
export function stuckPeople(input: DrawInput): string[] {
  const { allowed } = ruleBook(input);
  const { people } = input;
  const out: string[] = [];
  for (const a of people) {
    if (!people.some((b) => allowed(a, b))) out.push(`${a.name} has nobody they're allowed to give to`);
    if (!people.some((b) => allowed(b, a))) out.push(`${a.name} has nobody allowed to give to them`);
  }
  return out;
}

export function draw(input: DrawInput): DrawResult {
  const people = shuffle(input.people);
  const n = people.length;
  if (n < MIN_PEOPLE) {
    return { ok: false, code: "TOO_FEW", message: `At least ${MIN_PEOPLE} people need to join before the draw.`, stuck: [] };
  }
  const { allowed, penalty } = ruleBook(input);
  const noiseScale = 0.9 / (n + 1); // all noise together stays below one penalty point
  const cost: number[][] = people.map((g) => people.map((r) =>
    allowed(g, r) ? penalty(g, r) + (randomInt(1_000_000) / 1_000_000) * noiseScale : BLOCKED));

  const mutual = input.rules.mutual;
  const penalised = new Set<string>();
  for (let attempt = 0; attempt < 40; attempt++) {
    const cols = assign(cost);
    const total = cols.reduce((s, c, i) => s + cost[i][c], 0);
    if (total >= BLOCKED) {
      if (attempt === 0) {
        const stuck = stuckPeople(input);
        return {
          ok: false, code: "NO_SOLUTION", stuck,
          message: "These rules can't all be met with the people who joined. Change a rule from Must to Try to, remove a keep-apart pair, or get more people to join.",
        };
      }
      return {
        ok: false, code: "SEARCH_LIMIT", stuck: [],
        message: "Couldn't find a draw where nobody gives back to their own Santa. Try the draw again, or change that rule to Try to.",
      };
    }
    // Two people giving to each other: forbid or penalise one direction and solve again.
    const twoWay: Array<[number, number]> = [];
    if (mutual !== "off") {
      cols.forEach((c, i) => { if (cols[c] === i && i < c) twoWay.push([i, c]); });
    }
    const unresolved = mutual === "require" ? twoWay : twoWay.filter(([i, c]) => !penalised.has(`${i}-${c}`));
    if (unresolved.length && attempt < 39) {
      for (const [i, c] of unresolved) {
        const [a, b] = randomInt(2) ? [i, c] : [c, i];
        cost[b][a] = mutual === "require" ? BLOCKED : cost[b][a] + 1;
        penalised.add(`${i}-${c}`);
      }
      continue;
    }
    if (mutual === "require" && twoWay.length) break;
    const pairs = new Map<number, number>();
    cols.forEach((c, i) => pairs.set(people[i].id, people[c].id));
    return { ok: true, pairs, unmet: countUnmet(pairs, input) };
  }
  return {
    ok: false, code: "SEARCH_LIMIT", stuck: [],
    message: "Couldn't find a draw where nobody gives back to their own Santa. Try the draw again, or change that rule to Try to.",
  };
}

/** How many soft rules the final draw doesn't meet (shown to HR as totals only). */
export function countUnmet(pairs: Map<number, number>, input: DrawInput): Unmet {
  const byId = new Map(input.people.map((p) => [p.id, p]));
  const { isRepeat } = ruleBook(input);
  const out: Unmet = { department: 0, manager: 0, mutual: 0, repeat: 0 };
  for (const [g, r] of pairs) {
    const a = byId.get(g)!, b = byId.get(r)!;
    if (input.rules.department !== "off" && sameDepartment(a, b)) out.department++;
    if (input.rules.manager !== "off" && managerPair(a, b)) out.manager++;
    if (pairs.get(r) === g && g < r) out.mutual++;
    if (isRepeat(a, b)) out.repeat++;
  }
  if (input.rules.mutual === "off") out.mutual = 0;
  return out;
}

/**
 * Independent check of a draw before it's saved. Returns problems; an empty
 * list means every person gives once, receives once and no hard rule is broken.
 */
export function validate(pairs: Map<number, number>, input: DrawInput): string[] {
  const errs: string[] = [];
  const ids = new Set(input.people.map((p) => p.id));
  const byId = new Map(input.people.map((p) => [p.id, p]));
  const { allowed } = ruleBook(input);
  if (pairs.size !== ids.size) errs.push(`Draw has ${pairs.size} givers for ${ids.size} people`);
  const seen = new Set<number>();
  for (const [g, r] of pairs) {
    if (!ids.has(g)) errs.push(`Giver ${g} is not in the group`);
    if (!ids.has(r)) errs.push(`Recipient ${r} is not in the group`);
    if (seen.has(r)) errs.push(`Recipient ${r} appears twice`);
    seen.add(r);
    if (g === r) errs.push(`Person ${g} gives to themselves`);
    const a = byId.get(g), b = byId.get(r);
    if (a && b && g !== r && !allowed(a, b)) errs.push(`Pairing ${g}→${r} breaks a must rule`);
    if (input.rules.mutual === "require" && pairs.get(r) === g && g < r) errs.push(`${g} and ${r} give to each other`);
  }
  for (const id of ids) if (!seen.has(id)) errs.push(`Person ${id} receives no gift`);
  return errs;
}

// ---- Changes after the draw ------------------------------------------------

export type LiveLink = {
  giver: number;
  recipient: number;
  opened: boolean;
  /** Gift bought or handed over: this link must not change. */
  committed: boolean;
};

export type Repair =
  | { ok: true; remove: Array<[number, number]>; add: Array<[number, number]>; note: string }
  | { ok: false; message: string };

/**
 * Takes person x out of the draw: whoever gave to x now gives to x's recipient.
 * Blocked if a gift for x is already bought (unless forced) or the new pairing breaks a rule.
 */
export function removeFromDraw(links: LiveLink[], x: number, input: DrawInput, force = false): Repair {
  const toX = links.find((l) => l.recipient === x);
  const fromX = links.find((l) => l.giver === x);
  if (!toX || !fromX) return { ok: false, message: "This person isn't in the current draw." };
  if (toX.committed && !force) {
    return { ok: false, message: "Their Santa has already bought or handed over a gift for them. Talk to HR's contact for that gift first, then tick the box to remove them anyway." };
  }
  const a = toX.giver, b = fromX.recipient;
  if (a === b) {
    return { ok: false, message: "This person and their Santa give to each other, so removing them leaves their Santa with nobody. Reset the draw instead, or add another person first." };
  }
  const byId = new Map(input.people.map((p) => [p.id, p]));
  const { allowed } = ruleBook(input);
  const pa = byId.get(a), pb = byId.get(b);
  if (!pa || !pb || !allowed(pa, pb)) {
    return { ok: false, message: "Their Santa isn't allowed to give to the person they were buying for, so this can't be done without a new draw." };
  }
  const pairsAfter = new Map(links.filter((l) => l.giver !== x).map((l) => [l.giver, l.recipient === x ? b : l.recipient]));
  if (input.rules.mutual === "require" && pairsAfter.get(b) === a) {
    return { ok: false, message: "That change would make two people give to each other, which the rules don't allow. Reset the draw instead." };
  }
  return { ok: true, remove: [[a, x], [x, b]], add: [[a, b]], note: "One Santa now has a new person to buy for." };
}

/**
 * Adds person x to a published draw by placing them between a giver and their
 * recipient (A→B becomes A→X→B). Prefers a giver who hasn't opened their card
 * and never moves a gift that's already been bought.
 */
export function addToDraw(links: LiveLink[], x: DrawPerson, input: DrawInput): Repair {
  const byId = new Map(input.people.map((p) => [p.id, p]));
  byId.set(x.id, x);
  const { allowed, penalty } = ruleBook({ ...input, people: [...byId.values()] });
  const options = links
    .filter((l) => !l.committed)
    .map((l) => ({ l, a: byId.get(l.giver), b: byId.get(l.recipient) }))
    .filter((o): o is { l: LiveLink; a: DrawPerson; b: DrawPerson } => !!o.a && !!o.b)
    .filter((o) => allowed(o.a, x) && allowed(x, o.b))
    .map((o) => ({ ...o, score: (o.l.opened ? 10 : 0) + penalty(o.a, x) + penalty(x, o.b) }));
  if (!options.length) {
    return { ok: false, message: "There's no safe place to add them: every gift is already bought or the rules block it." };
  }
  const best = Math.min(...options.map((o) => o.score));
  const pick = shuffle(options.filter((o) => o.score === best))[0];
  return {
    ok: true,
    remove: [[pick.l.giver, pick.l.recipient]],
    add: [[pick.l.giver, x.id], [x.id, pick.l.recipient]],
    note: pick.l.opened ? "One Santa who had already opened their card now has a new person to buy for." : "Added without changing anyone's opened card.",
  };
}
