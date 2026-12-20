/**
 * A small in-memory stand-in for the Supabase admin client, enough for the OMR
 * service and the question set flow: select / insert / update / upsert / delete
 * with eq, neq, is, in, gt, lt, order, limit, maybeSingle and single. Embedded
 * joins are not resolved: seed rows with the nested objects a query reads.
 */
import { randomUUID } from "node:crypto";

type Row = Record<string, any>;
type Filter = (r: Row) => boolean;

export class FakeDb {
  tables = new Map<string, Row[]>();
  /** unique columns per table (single or composite), checked on insert */
  unique: Record<string, string[][]> = {};

  rows(table: string): Row[] {
    if (!this.tables.has(table)) this.tables.set(table, []);
    return this.tables.get(table)!;
  }
  seed(table: string, rows: Row[]) {
    this.rows(table).push(...rows.map((r) => ({ id: r.id ?? randomUUID(), ...r })));
  }
  from(table: string) {
    return new Query(this, table);
  }
  /** RPC stand-ins, set by a test (see edu.ts for EduCentre's coaching_xs_write_scan_result). */
  rpcs: Record<string, (args: Record<string, any>) => any> = {};
  async rpc(name: string, args: Record<string, any>) {
    const fn = this.rpcs[name];
    if (!fn) return { data: null, error: { code: "PGRST202", message: `function ${name} not found` } };
    try {
      return { data: fn(args), error: null };
    } catch (e) {
      return { data: null, error: { message: (e as Error).message } };
    }
  }
}

class Query implements PromiseLike<any> {
  private filters: Filter[] = [];
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: Row[] = [];
  private patch: Row = {};
  private returning = false;
  private head = false;
  private count = false;
  private one: "maybe" | "single" | null = null;
  private orderBy: { col: string; asc: boolean }[] = [];
  private max: number | null = null;
  private skip = 0;
  private onConflict: string[] = [];
  private ignoreDuplicates = false;

  constructor(
    private db: FakeDb,
    private table: string
  ) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === "select") this.op = "select";
    else this.returning = true;
    if (opts?.head) this.head = true;
    if (opts?.count) this.count = true;
    return this;
  }
  insert(rows: Row | Row[]) {
    this.op = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.onConflict = (opts?.onConflict ?? "id").split(",").map((s) => s.trim());
    this.ignoreDuplicates = !!opts?.ignoreDuplicates;
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.patch = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(c: string, v: any) {
    this.filters.push((r) => r[c] === v);
    return this;
  }
  neq(c: string, v: any) {
    this.filters.push((r) => r[c] !== v);
    return this;
  }
  is(c: string, v: any) {
    this.filters.push((r) => (r[c] ?? null) === v);
    return this;
  }
  in(c: string, vs: any[]) {
    this.filters.push((r) => vs.includes(r[c]));
    return this;
  }
  gt(c: string, v: any) {
    this.filters.push((r) => r[c] !== null && r[c] !== undefined && r[c] > v);
    return this;
  }
  lt(c: string, v: any) {
    this.filters.push((r) => r[c] !== null && r[c] !== undefined && r[c] < v);
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy.push({ col, asc: opts?.ascending !== false });
    return this;
  }
  /** jsonb/array contains: every given value is in the row's array */
  contains(c: string, vs: any[]) {
    this.filters.push((r) => Array.isArray(r[c]) && vs.every((v) => r[c].includes(v)));
    return this;
  }
  /** case-insensitive LIKE with % wildcards and backslash escapes */
  ilike(c: string, pattern: string) {
    const re = new RegExp(
      "^" +
        pattern
          .replace(/\\(.)|([.*+?^${}()|[\]\\])|(%)|(_)/g, (_m, esc, special, pct, und) =>
            esc !== undefined ? esc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : special ? `\\${special}` : pct ? ".*" : und ? "." : ""
          ) +
        "$",
      "is"
    );
    this.filters.push((r) => typeof r[c] === "string" && re.test(r[c]));
    return this;
  }
  range(from: number, to: number) {
    this.skip = from;
    this.max = to - from + 1;
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  single() {
    this.one = "single";
    return this;
  }

  private match(r: Row) {
    return this.filters.every((f) => f(r));
  }

  private clash(row: Row): Row | undefined {
    const keys = this.db.unique[this.table] ?? [];
    return this.db.rows(this.table).find((r) => keys.some((k) => k.every((c) => r[c] !== undefined && r[c] !== null && r[c] === row[c])));
  }

  private run(): { data: any; error: any; count?: number } {
    const all = this.db.rows(this.table);
    const now = new Date().toISOString();
    let out: Row[] = [];
    if (this.op === "select") {
      out = all.filter((r) => this.match(r));
      if (this.orderBy.length) {
        const cmp = (x: any, y: any) => (x === y ? 0 : x === null || x === undefined ? 1 : y === null || y === undefined ? -1 : x < y ? -1 : 1);
        out = [...out].sort((a, b) => {
          for (const { col, asc } of this.orderBy) {
            const c = cmp(a[col], b[col]) * (asc ? 1 : -1);
            if (c) return c;
          }
          return 0;
        });
      }
      if (this.skip || this.max !== null) out = out.slice(this.skip, this.max !== null ? this.skip + this.max : undefined);
      if (this.head) return { data: null, error: null, count: out.length };
    } else if (this.op === "insert") {
      for (const p of this.payload) {
        const row = { id: randomUUID(), created_at: now, updated_at: now, ...p };
        if (this.clash(row)) return { data: null, error: { code: "23505", message: "duplicate key" } };
        all.push(row);
        out.push(row);
      }
    } else if (this.op === "upsert") {
      for (const p of this.payload) {
        const existing = all.find((r) => this.onConflict.every((c) => r[c] === p[c]));
        if (existing) {
          if (this.ignoreDuplicates) continue;
          Object.assign(existing, p, { updated_at: now });
          out.push(existing);
        } else {
          const row = { id: randomUUID(), created_at: now, updated_at: now, ...p };
          all.push(row);
          out.push(row);
        }
      }
    } else if (this.op === "update") {
      for (const r of all) if (this.match(r)) {
        Object.assign(r, this.patch, { updated_at: now });
        out.push(r);
      }
    } else if (this.op === "delete") {
      const keep = all.filter((r) => !this.match(r));
      out = all.filter((r) => this.match(r));
      this.db.tables.set(this.table, keep);
    }

    const copy = out.map((r) => structuredClone(r));
    if (this.op !== "select" && !this.returning && this.one === null) return { data: null, error: null };
    if (this.one === "maybe") return { data: copy[0] ?? null, error: null };
    if (this.one === "single") return copy.length === 1 ? { data: copy[0], error: null } : { data: null, error: { message: "not one row" } };
    return { data: copy, error: null, ...(this.count ? { count: copy.length } : {}) };
  }

  then<T1 = any, T2 = never>(ok?: ((v: any) => T1 | PromiseLike<T1>) | null, bad?: ((e: any) => T2 | PromiseLike<T2>) | null) {
    return Promise.resolve()
      .then(() => this.run())
      .then(ok, bad);
  }
}
