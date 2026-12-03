/* A tiny SQL engine that follows MySQL's rules for the one query shape the lab uses. It exists so the lab can show, honestly, how
   injected text changes a query: AND binds tighter than OR, "-- " and "#" start comments, "||" means OR, ";" is not allowed to
   start a second statement, and UNION needs the same number of columns. No real database is involved. */

export type Val = string | number | null;
export type Table = { cols: string[]; rows: Val[][] };
export const DB: Record<string, Table> = {
  demo_accounts: { cols: ["id", "username", "demo_password"], rows: [[1, "admin", "admin123"], [2, "student", "student123"], [3, "guest", "guest123"]] },
  secrets: { cols: ["id", "note"], rows: [[1, "lab key 7731 (training only)"], [2, "backup code 4410 (training only)"]] },
};
type Tok = { t: "str" | "num" | "id" | "op"; v: string };
export type Result = { ok: true; cols: string[]; rows: Val[][] } | { ok: false; error: string };

function tokenize(s: string): Tok[] | string {
  const out: Tok[] = []; let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (c === "#") break;
    if (c === "-" && s[i + 1] === "-" && (i + 2 >= s.length || /[\s\u0000-\u001f]/.test(s[i + 2]!))) break;
    if (c === "/" && s[i + 1] === "*") { const e = s.indexOf("*/", i + 2); if (e < 0) return "unterminated comment"; i = e + 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1, v = "";
      for (;;) {
        if (j >= s.length) return `unterminated string near ${s.slice(i, i + 12)}`;
        const d = s[j]!;
        if (d === "\\" && j + 1 < s.length) { v += s[j + 1]; j += 2; continue; }
        if (d === c) { if (s[j + 1] === c) { v += c; j += 2; continue; } break; }
        v += d; j++;
      }
      out.push({ t: "str", v }); i = j + 1; continue;
    }
    if (/[0-9]/.test(c)) { let j = i; while (j < s.length && /[0-9.]/.test(s[j]!)) j++; out.push({ t: "num", v: s.slice(i, j) }); i = j; continue; }
    if (/[A-Za-z_]/.test(c)) { let j = i; while (j < s.length && /[A-Za-z0-9_]/.test(s[j]!)) j++; out.push({ t: "id", v: s.slice(i, j) }); i = j; continue; }
    const two = s.slice(i, i + 2);
    if (["!=", "<>", "<=", ">=", "||", "&&"].includes(two)) { out.push({ t: "op", v: two }); i += 2; continue; }
    if ("=<>(),;*".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    return `unexpected character ${c}`;
  }
  return out;
}

type Row = Record<string, Val>;
type Expr = (r: Row) => Val;
const truthy = (v: Val) => (v === null ? false : typeof v === "number" ? v !== 0 : (parseFloat(v) || 0) !== 0);
const num = (v: Val) => (typeof v === "number" ? v : parseFloat(String(v)) || 0);
function cmp(a: Val, b: Val): number | null {
  if (a === null || b === null) return null;
  if (typeof a === "string" && typeof b === "string") { const x = a.toLowerCase(), y = b.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
  const x = num(a), y = num(b); return x < y ? -1 : x > y ? 1 : 0;
}
function like(v: Val, pat: Val): Val {
  if (v === null || pat === null) return null;
  const re = new RegExp("^" + String(pat).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$", "i");
  return re.test(String(v)) ? 1 : 0;
}

class Parser {
  p = 0;
  constructor(private tk: Tok[]) {}
  peek() { return this.tk[this.p]; }
  kw(w: string) { const t = this.peek(); return !!t && t.t === "id" && t.v.toUpperCase() === w; }
  op(o: string) { const t = this.peek(); return !!t && t.t === "op" && t.v === o; }
  near() { const t = this.peek(); return t ? `'${t.v}'` : "end of input"; }
  fail(m?: string): never { throw new Error(m ?? `You have an error in your SQL syntax near ${this.near()}`); }
  eatKw(w: string) { if (!this.kw(w)) this.fail(); this.p++; }

  statement(): { cols: string[]; rows: Val[][] } {
    let res = this.select();
    while (this.kw("UNION")) {
      this.p++; if (this.kw("ALL")) this.p++;
      const nx = this.select();
      if (nx.cols.length !== res.cols.length) this.fail("The used SELECT statements have a different number of columns");
      res = { cols: res.cols, rows: [...res.rows, ...nx.rows] };
    }
    if (this.op(";")) this.p++;
    if (this.p < this.tk.length) this.fail();
    return res;
  }
  select(): { cols: string[]; rows: Val[][] } {
    this.eatKw("SELECT");
    const items: { name: string; get: (r: Row) => Val }[] = []; let star = false;
    do {
      if (this.op(",")) this.p++;
      const t = this.peek(); if (!t) this.fail();
      if (t.t === "op" && t.v === "*") { star = true; this.p++; }
      else if (t.t === "str") { items.push({ name: t.v, get: () => t.v }); this.p++; }
      else if (t.t === "num") { items.push({ name: t.v, get: () => Number(t.v) }); this.p++; }
      else if (t.t === "id" && !this.kw("FROM")) { const n = t.v.toLowerCase(); items.push({ name: n, get: (r) => { if (!(n in r)) throw new Error(`Unknown column '${t.v}' in 'field list'`); return r[n]!; } }); this.p++; }
      else this.fail();
    } while (this.op(","));
    // SELECT without FROM (e.g. UNION SELECT 1,'x') is allowed
    let table: Table | null = null; let where: Expr | null = null;
    if (this.kw("FROM")) {
      this.p++; const t = this.peek(); if (!t || t.t !== "id") this.fail();
      const tb = DB[t.v.toLowerCase()]; if (!tb) throw new Error(`Table 'nexus_training_lab.${t.v}' doesn't exist`); table = tb; this.p++;
      if (this.kw("WHERE")) { this.p++; where = this.or(); }
    }
    const cols = star && table ? table.cols : items.map((i) => i.name);
    if (!table) return { cols, rows: [items.map((i) => i.get({}))] };
    const rows: Val[][] = [];
    for (const raw of table.rows) {
      const r: Row = {}; table.cols.forEach((c, i) => { r[c] = raw[i]!; });
      if (where && !truthy(where(r))) continue;
      rows.push(star ? raw : items.map((i) => i.get(r)));
    }
    return { cols, rows };
  }
  or(): Expr { let l = this.and(); while (this.kw("OR") || this.op("||")) { this.p++; const a = l, b = this.and(); l = (r) => (truthy(a(r)) || truthy(b(r)) ? 1 : 0); } return l; }
  and(): Expr { let l = this.not(); while (this.kw("AND") || this.op("&&")) { this.p++; const a = l, b = this.not(); l = (r) => (truthy(a(r)) && truthy(b(r)) ? 1 : 0); } return l; }
  not(): Expr { if (this.kw("NOT")) { this.p++; const e = this.not(); return (r) => (truthy(e(r)) ? 0 : 1); } return this.cmpE(); }
  cmpE(): Expr {
    const l = this.primary(); const t = this.peek();
    if (t && t.t === "op" && ["=", "!=", "<>", "<", ">", "<=", ">="].includes(t.v)) {
      this.p++; const r = this.primary();
      return (row) => { const c = cmp(l(row), r(row)); if (c === null) return null; return (t.v === "=" ? c === 0 : t.v === "<" ? c < 0 : t.v === ">" ? c > 0 : t.v === "<=" ? c <= 0 : t.v === ">=" ? c >= 0 : c !== 0) ? 1 : 0; };
    }
    if (this.kw("LIKE")) { this.p++; const r = this.primary(); return (row) => like(l(row), r(row)); }
    return l;
  }
  primary(): Expr {
    const t = this.peek(); if (!t) this.fail();
    if (t.t === "op" && t.v === "(") { this.p++; const e = this.or(); if (!this.op(")")) this.fail(); this.p++; return e; }
    if (t.t === "str") { this.p++; return () => t.v; }
    if (t.t === "num") { this.p++; return () => Number(t.v); }
    if (t.t === "id") {
      this.p++; const u = t.v.toUpperCase();
      if (u === "TRUE") return () => 1; if (u === "FALSE") return () => 0; if (u === "NULL") return () => null;
      const n = t.v.toLowerCase(); return (r) => { if (!(n in r)) throw new Error(`Unknown column '${t.v}' in 'where clause'`); return r[n]!; };
    }
    return this.fail();
  }
}

export function runSql(sql: string): Result {
  const tk = tokenize(sql);
  if (typeof tk === "string") return { ok: false, error: `You have an error in your SQL syntax: ${tk}` };
  try { const r = new Parser(tk).statement(); return { ok: true, ...r }; } catch (e) { return { ok: false, error: (e as Error).message }; }
}

export const TEMPLATE = (u: string, p: string) => `SELECT id, username FROM demo_accounts WHERE username='${u}' AND demo_password='${p}'`;
export const PREPARED = "SELECT id, username FROM demo_accounts WHERE username=? AND demo_password=?";
export function runSecure(u: string, p: string): Extract<Result, { ok: true }> {
  const a = DB.demo_accounts!;
  const rows = a.rows.filter((r) => String(r[1]).toLowerCase() === u.toLowerCase() && String(r[2]).toLowerCase() === p.toLowerCase()).map((r) => [r[0]!, r[1]!]);
  return { ok: true, cols: ["id", "username"], rows };
}
/* A typical (weak) filter: blocks a few well-known words and characters. Shown to prove that filtering alone is not a fix. */
export const BLOCKED = /--|;|\bor\b|\band\b|\bunion\b|\bselect\b|\bdrop\b/i;
