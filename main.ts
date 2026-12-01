// tiny-spreadsheet — a small, exact evaluator for make.fun's formula subset (SPEC.md v1).
//
// Written from the SPEC alone: its grammar, coercions, errors, date serials and cycle
// rule. Node 22, no dependencies, deterministic: one run answers every instance in
// /input (or $MAKEFUN_INPUT_DIR) and writes /output/<id>/values.txt (or $MAKEFUN_OUTPUT_DIR).
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const IN_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// A value is a number, text, a boolean, null (blank) or an error {e: code}.
const isErr = (v) => v !== null && typeof v === 'object' && typeof v.e === 'string';
const err = (code) => ({ e: code });
const keyOf = (c, r) => r * 32 + c;
const SERIAL_MIN = 61; // DATE's earliest serial: 1 March 1900, Excel's serial 61.
const SERIAL_MAX = 2958465; // 31 December 9999.

// ------------------------------------------------------------------ tokenizer
// Tokens: number, "string" ("" is one quote), reference or range ($ stripped),
// word (upper-cased), operator. A reference is never followed by a letter, digit,
// dot, underscore or '(' — so A1B reads as one bare word, not a reference.
const TOK =
  /\s*(?:(\d+(?:\.\d+)?)|("(?:[^"]|"")*")|(\$?[A-Z]\$?[1-9]\d{0,2}(?::\$?[A-Z]\$?[1-9]\d{0,2})?)(?![A-Za-z0-9_.(])|([A-Za-z_][A-Za-z0-9_.]*)|(<>|<=|>=|[-+*/^&=<>%(),]))/y;

function tokenize(src) {
  const ts = [];
  TOK.lastIndex = 0;
  let at = 0;
  while (at < src.length) {
    if (/^\s*$/.test(src.slice(at))) break;
    TOK.lastIndex = at;
    const m = TOK.exec(src);
    if (m === null) throw new SyntaxError('no token at ' + at + ' of ' + JSON.stringify(src));
    at = TOK.lastIndex;
    if (m[1] !== undefined) ts.push(['num', Number(m[1])]);
    else if (m[2] !== undefined) ts.push(['str', m[2].slice(1, -1).replaceAll('""', '"')]);
    else if (m[3] !== undefined) ts.push(['ref', m[3].replaceAll('$', '')]);
    else if (m[4] !== undefined) ts.push(['word', m[4].toUpperCase()]);
    else ts.push(['op', m[5]]);
  }
  return ts;
}

// ---------------------------------------------------------------------- parser
// AST nodes (arrays): ['lit', v] ['ref', c, r] ['rng', c1, r1, c2, r2]
// ['name', word] ['fn', NAME, args] ['bin', op, a, b] ['neg', op, a] ['pct', a].
// Precedence, loosest first: comparison, &, +-, */, ^ (left to right), postfix %,
// prefix sign (binds tighter than ^, so -2^2 is 4), primary.
function parseFormula(src) {
  const ts = tokenize(src);
  let i = 0;
  const isOp = (v) => ts[i] !== undefined && ts[i][0] === 'op' && ts[i][1] === v;
  const expect = (v) => {
    if (!isOp(v)) throw new SyntaxError('expected ' + v + ' in ' + JSON.stringify(src));
    i++;
  };
  const bin = (next, ops) => () => {
    let a = next();
    while (ts[i] !== undefined && ts[i][0] === 'op' && ops.includes(ts[i][1])) {
      const op = ts[i++][1];
      a = ['bin', op, a, next()];
    }
    return a;
  };
  const cell = (s) => [s.charCodeAt(0) - 64, Number(s.slice(1))];
  const primary = () => {
    const t = ts[i++];
    if (t === undefined) throw new SyntaxError('unexpected end of ' + JSON.stringify(src));
    if (t[0] === 'num' || t[0] === 'str') return ['lit', t[1]];
    if (t[0] === 'ref') {
      const parts = t[1].split(':');
      const a = cell(parts[0]);
      if (parts.length === 1) return ['ref', a[0], a[1]];
      const b = cell(parts[1]);
      return ['rng', Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    }
    if (t[0] === 'word') {
      if (isOp('(')) {
        i++;
        const args = [];
        if (!isOp(')')) {
          args.push(comparison());
          while (isOp(',')) {
            i++;
            args.push(comparison());
          }
        }
        expect(')');
        return ['fn', t[1], args];
      }
      if (t[1] === 'TRUE') return ['lit', true];
      if (t[1] === 'FALSE') return ['lit', false];
      return ['name', t[1]];
    }
    if (t[1] === '(') {
      const e = comparison();
      expect(')');
      return e;
    }
    throw new SyntaxError('unexpected ' + t[1] + ' in ' + JSON.stringify(src));
  };
  const unary = () => {
    if (isOp('-') || isOp('+')) {
      const op = ts[i++][1];
      return ['neg', op, unary()];
    }
    return primary();
  };
  const percent = () => {
    let a = unary();
    while (isOp('%')) {
      i++;
      a = ['pct', a];
    }
    return a;
  };
  const power = bin(percent, ['^']);
  const product = bin(power, ['*', '/']);
  const sum = bin(product, ['+', '-']);
  const concat = bin(sum, ['&']);
  const comparison = bin(concat, ['=', '<>', '<', '>', '<=', '>=']);
  const tree = comparison();
  if (i < ts.length) throw new SyntaxError('trailing ' + ts[i][1] + ' in ' + JSON.stringify(src));
  return tree;
}

// Every cell a tree names: single references, and every cell of every range.
function collectRefs(n, singles, rects) {
  switch (n[0]) {
    case 'ref':
      singles.push(n);
      break;
    case 'rng':
      rects.push(n);
      break;
    case 'bin':
      collectRefs(n[2], singles, rects);
      collectRefs(n[3], singles, rects);
      break;
    case 'neg':
      collectRefs(n[2], singles, rects);
      break;
    case 'pct':
      collectRefs(n[1], singles, rects);
      break;
    case 'fn':
      for (const a of n[2]) collectRefs(a, singles, rects);
      break;
  }
}

// ------------------------------------------------------------------- workbook
function parseWorkbook(text) {
  const cells = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    const tab = line.indexOf('\t');
    const m = /^([A-Z])([1-9]\d{0,2})$/.exec(line.slice(0, tab));
    if (tab < 0 || m === null) throw new Error('workbook.txt: a line that is no <ref>\\t<content>: ' + JSON.stringify(line.slice(0, 40)));
    cells.push({ ref: m[0], c: m[1].charCodeAt(0) - 64, r: Number(m[2]), content: line.slice(tab + 1) });
  }
  return cells;
}

// What a typed (non-formula) cell holds: 'text drops its apostrophe, TRUE/FALSE are
// booleans, -?digits(.digits)? is a number, anything else is text.
function constantOf(content) {
  if (content.startsWith("'")) return content.slice(1);
  if (content === 'TRUE') return true;
  if (content === 'FALSE') return false;
  if (/^-?\d+(\.\d+)?$/.test(content)) return Number(content);
  return content;
}

// ----------------------------------------------------------------------- dates
// Proleptic Gregorian day numbers (1970-01-01 is 0), Howard Hinnant's civil
// algorithms. Excel's serial counts days since 30 December 1899, so serial 61
// is 1 March 1900 — the 1900 leap-year bug is already inside that epoch.
const fl = Math.floor;
function daysFromCivil(y, m, d) {
  y -= m <= 2 ? 1 : 0;
  const era = fl(y / 400);
  const yoe = y - era * 400;
  const doy = fl((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + fl(yoe / 4) - fl(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}
function civilFromDays(z) {
  z += 719468;
  const era = fl(z / 146097);
  const doe = z - era * 146097;
  const yoe = fl((doe - fl(doe / 1460) + fl(doe / 36524) - fl(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + fl(yoe / 4) - fl(yoe / 100));
  const mp = fl((5 * doy + 2) / 153);
  const d = doy - fl((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
}
const EPOCH = daysFromCivil(1899, 12, 30);

// ------------------------------------------------------------------- evaluator
function evaluateWorkbook(text) {
  const cells = parseWorkbook(text);
  const at = new Map();
  for (const c of cells) {
    const formula = c.content.startsWith('=');
    at.set(keyOf(c.c, c.r), {
      ...c,
      formula,
      ast: formula ? parseFormula(c.content.slice(1)) : null,
      value: formula ? undefined : constantOf(c.content),
    });
  }
  const formulas = [...at.values()].filter((x) => x.formula);

  // The reference graph: an edge from each formula cell to every formula cell its
  // formula names, through any reference or range, in any argument, evaluated or
  // not. Tarjan's SCCs find its cycles; every formula cell on a cycle is #CIRC!.
  const deps = new Map();
  for (const f of formulas) {
    const singles = [];
    const rects = [];
    collectRefs(f.ast, singles, rects);
    const out = new Set();
    for (const s of singles) {
      const g = at.get(keyOf(s[1], s[2]));
      if (g !== undefined && g.formula) out.add(g);
    }
    for (const q of rects) {
      for (const g of formulas) {
        if (g.c >= q[1] && g.c <= q[3] && g.r >= q[2] && g.r <= q[4]) out.add(g);
      }
    }
    deps.set(f, [...out]);
  }
  const circular = new Set();
  {
    let n = 0;
    const index = new Map();
    const low = new Map();
    const stack = [];
    const onStack = new Set();
    const visit = (v) => {
      index.set(v, n);
      low.set(v, n);
      n++;
      stack.push(v);
      onStack.add(v);
      for (const w of deps.get(v)) {
        if (!index.has(w)) {
          visit(w);
          low.set(v, Math.min(low.get(v), low.get(w)));
        } else if (onStack.has(w)) {
          low.set(v, Math.min(low.get(v), index.get(w)));
        }
      }
      if (low.get(v) === index.get(v)) {
        const comp = [];
        let w;
        do {
          w = stack.pop();
          onStack.delete(w);
          comp.push(w);
        } while (w !== v);
        if (comp.length > 1 || deps.get(v).includes(v)) for (const x of comp) circular.add(x);
      }
    };
    for (const f of formulas) if (!index.has(f)) visit(f);
  }

  const fin = (x) => (Number.isFinite(x) ? x : err('#NUM!'));
  // A cell's value: a number, text, a boolean, an error, or null (blank). A
  // formula cell's value is its formula's value, blank read as 0 at the top.
  const cellValue = (c, r) => {
    const x = at.get(keyOf(c, r));
    if (x === undefined) return null;
    if (!x.formula) return x.value;
    if (circular.has(x)) return err('#CIRC!');
    if (x.value === undefined) {
      const v = ev(x.ast);
      x.value = v === null ? 0 : v;
    }
    return x.value;
  };

  // ------------------------------------------------------------ coercions
  // to number: a number is itself; TRUE is 1, FALSE 0; blank is 0; text is its
  // number when, trimmed, it is a signed number with optional fraction, exponent
  // and trailing % (which divides by 100); any other text is #VALUE!.
  const NUM_TEXT = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(%?)\s*$/;
  const toNum = (v) => {
    if (typeof v === 'number') return v;
    if (v === null) return 0;
    if (isErr(v)) return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    const m = NUM_TEXT.exec(v);
    if (m === null) return err('#VALUE!');
    return m[2] === '%' ? Number(m[1]) / 100 : Number(m[1]);
  };
  // to text: a number prints with fifteen significant digits, trailing zeros
  // dropped (1/3 is 0.333333333333333, 0.1+0.2 is 0.3); TRUE/FALSE spell out.
  const numText = (n) => (n === 0 ? '0' : String(Number(n.toPrecision(15))));
  const toText = (v) => {
    if (typeof v === 'string') return v;
    if (v === null) return '';
    if (isErr(v)) return v;
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    return numText(v);
  };
  // to boolean: a boolean is itself; a number is TRUE when it is not 0; blank is
  // FALSE; the text TRUE or FALSE in any case is that boolean; other text #VALUE!.
  const toBool = (v) => {
    if (typeof v === 'boolean') return v;
    if (isErr(v)) return v;
    if (v === null) return false;
    if (typeof v === 'number') return v !== 0;
    const u = v.toUpperCase();
    if (u === 'TRUE') return true;
    if (u === 'FALSE') return false;
    return err('#VALUE!');
  };
  // Comparison order: number < text < boolean; numbers by value; text
  // case-folded, then UTF-16 code units; FALSE < TRUE. A blank takes the other
  // side's type: 0 against a number, '' against text, FALSE against a boolean.
  const rank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
  const order = (a, b) => {
    if (a === null || b === null) {
      if (a === null && b === null) return 0;
      if (a === null) a = typeof b === 'number' ? 0 : typeof b === 'string' ? '' : false;
      else b = typeof a === 'number' ? 0 : typeof a === 'string' ? '' : false;
    }
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra < rb ? -1 : 1;
    if (ra === 1) {
      const la = a.toLowerCase();
      const lb = b.toLowerCase();
      return la < lb ? -1 : la > lb ? 1 : 0;
    }
    return a < b ? -1 : a > b ? 1 : 0;
  };
  const sameType = (a, b) => a !== null && b !== null && !isErr(a) && !isErr(b) && rank(a) === rank(b);

  // A reference argument reads cells in row-major order; anything else given
  // there (any expression) is read as one value.
  const rectOf = (n) => {
    if (n[0] === 'rng') return n;
    if (n[0] === 'ref') return ['rng', n[1], n[2], n[1], n[2]];
    return null;
  };
  const cellsOf = (q) => {
    const out = [];
    for (let r = q[2]; r <= q[4]; r++) for (let c = q[1]; c <= q[3]; c++) out.push(cellValue(c, r));
    return out;
  };
  // The numbers SUM, AVERAGE, MIN and MAX read: from a reference the numbers
  // among its cells (text, booleans and blanks skipped; the first error stops
  // them); a value argument coerced to number.
  const numbers = (args) => {
    const out = [];
    for (const a of args) {
      const q = rectOf(a);
      if (q !== null) {
        for (const v of cellsOf(q)) {
          if (isErr(v)) return v;
          if (typeof v === 'number') out.push(v);
        }
      } else {
        const v = toNum(ev(a));
        if (isErr(v)) return v;
        out.push(v);
      }
    }
    return out;
  };
  // The position (0-based) MATCH and VLOOKUP find for v in list by match type
  // (0, 1 or -1), -1 when none. Blank, error and other-type cells are skipped.
  // Type 0: the first equal one. Type 1: the last at or below the value, stopping
  // at the first above it. Type -1: the last at or above, stopping at the first below.
  const lookup = (v, list, t) => {
    let found = -1;
    for (let k = 0; k < list.length; k++) {
      const x = list[k];
      if (!sameType(x, v)) continue;
      const o = order(x, v);
      if (t === 0) {
        if (o === 0) return k;
      } else if (t === 1 ? o <= 0 : o >= 0) found = k;
      else break;
    }
    return found;
  };
  const whole = (v) => (isErr(v) ? v : Math.trunc(v));
  const arity = (args, lo, hi) => args.length >= lo && args.length <= hi;

  // ------------------------------------------------------------ functions
  function side(args, left) {
    if (!arity(args, 1, 2)) return err('#VALUE!');
    const t = toText(ev(args[0]));
    if (isErr(t)) return t;
    const n = args.length === 2 ? whole(toNum(ev(args[1]))) : 1;
    if (isErr(n)) return n;
    if (n < 0) return err('#VALUE!');
    return left ? t.slice(0, n) : n === 0 ? '' : t.slice(-n);
  }
  function datePart(args, k) {
    if (!arity(args, 1, 1)) return err('#VALUE!');
    let n = toNum(ev(args[0]));
    if (isErr(n)) return n;
    n = Math.floor(n);
    if (n < SERIAL_MIN || n > SERIAL_MAX) return err('#NUM!');
    return civilFromDays(n + EPOCH)[k];
  }
  const F = {
    SUM(args) {
      const xs = numbers(args);
      if (isErr(xs)) return xs;
      let s = 0;
      for (const x of xs) s += x;
      return fin(s);
    },
    AVERAGE(args) {
      const xs = numbers(args);
      if (isErr(xs)) return xs;
      if (xs.length === 0) return err('#DIV/0!');
      let s = 0;
      for (const x of xs) s += x;
      return fin(s / xs.length);
    },
    MIN(args) {
      const xs = numbers(args);
      if (isErr(xs)) return xs;
      let m = xs.length === 0 ? 0 : xs[0];
      for (const x of xs) if (x < m) m = x;
      return m;
    },
    MAX(args) {
      const xs = numbers(args);
      if (isErr(xs)) return xs;
      let m = xs.length === 0 ? 0 : xs[0];
      for (const x of xs) if (x > m) m = x;
      return m;
    },
    COUNT(args) {
      let n = 0;
      for (const a of args) {
        const q = rectOf(a);
        if (q !== null) {
          for (const v of cellsOf(q)) if (typeof v === 'number') n++;
          continue;
        }
        const v = ev(a);
        if (typeof v === 'number') n++;
        else if (typeof v === 'boolean' || (typeof v === 'string' && !isErr(toNum(v)))) n++;
      }
      return n;
    },
    IF(args) {
      if (!arity(args, 2, 3)) return err('#VALUE!');
      const c = toBool(ev(args[0]));
      if (isErr(c)) return c;
      if (c) return ev(args[1]);
      return args.length === 3 ? ev(args[2]) : false;
    },
    VLOOKUP(args) {
      if (!arity(args, 3, 4)) return err('#VALUE!');
      const v = ev(args[0]);
      if (isErr(v)) return v;
      if (v === null) return err('#N/A');
      const q = rectOf(args[1]);
      if (q === null) return err('#VALUE!');
      const col = whole(toNum(ev(args[2])));
      if (isErr(col)) return col;
      const approx = args.length === 4 ? toBool(ev(args[3])) : true;
      if (isErr(approx)) return approx;
      if (col < 1) return err('#VALUE!');
      if (col > q[3] - q[1] + 1) return err('#REF!');
      const keys = cellsOf(['rng', q[1], q[2], q[1], q[4]]);
      const k = lookup(v, keys, approx ? 1 : 0);
      if (k < 0) return err('#N/A');
      return cellValue(q[1] + col - 1, q[2] + k);
    },
    INDEX(args) {
      if (!arity(args, 2, 3)) return err('#VALUE!');
      const q = rectOf(args[0]);
      if (q === null) return err('#VALUE!');
      let row = whole(toNum(ev(args[1])));
      if (isErr(row)) return row;
      let col = 1;
      if (args.length === 3) {
        col = whole(toNum(ev(args[2])));
        if (isErr(col)) return col;
      } else if (q[2] === q[4] && q[3] > q[1]) {
        col = row;
        row = 1;
      }
      if (row < 1 || col < 1) return err('#VALUE!');
      if (row > q[4] - q[2] + 1 || col > q[3] - q[1] + 1) return err('#REF!');
      return cellValue(q[1] + col - 1, q[2] + row - 1);
    },
    MATCH(args) {
      if (!arity(args, 2, 3)) return err('#VALUE!');
      const v = ev(args[0]);
      if (isErr(v)) return v;
      if (v === null) return err('#N/A');
      const q = rectOf(args[1]);
      if (q === null) return err('#VALUE!');
      let t = 1;
      if (args.length === 3) {
        t = whole(toNum(ev(args[2])));
        if (isErr(t)) return t;
        t = Math.sign(t);
      }
      if (q[2] !== q[4] && q[1] !== q[3]) return err('#N/A');
      const k = lookup(v, cellsOf(q), t);
      return k < 0 ? err('#N/A') : k + 1;
    },
    CONCAT(args) {
      let s = '';
      for (const a of args) {
        const q = rectOf(a);
        for (const v of q !== null ? cellsOf(q) : [ev(a)]) {
          const t = toText(v);
          if (isErr(t)) return t;
          s += t;
        }
      }
      return s;
    },
    LEFT(args) {
      return side(args, true);
    },
    RIGHT(args) {
      return side(args, false);
    },
    LEN(args) {
      if (!arity(args, 1, 1)) return err('#VALUE!');
      const t = toText(ev(args[0]));
      return isErr(t) ? t : t.length;
    },
    DATE(args) {
      if (!arity(args, 3, 3)) return err('#VALUE!');
      const p = [];
      for (const a of args) {
        const x = whole(toNum(ev(a)));
        if (isErr(x)) return x;
        p.push(x);
      }
      const [y, m, d] = p;
      if (y < 1900 || y > 9999) return err('#NUM!');
      const months = y * 12 + (m - 1);
      const yy = fl(months / 12);
      const serial = daysFromCivil(yy, months - yy * 12 + 1, 1) + (d - 1) - EPOCH;
      if (serial < SERIAL_MIN || serial > SERIAL_MAX) return err('#NUM!');
      return serial;
    },
    YEAR(args) {
      return datePart(args, 0);
    },
    MONTH(args) {
      return datePart(args, 1);
    },
    DAY(args) {
      return datePart(args, 2);
    },
  };

  // ------------------------------------------------------------ evaluation
  // A tree's value in a value context (a range there is #VALUE!). Evaluation is
  // left to right and the first error met is the value.
  function ev(n) {
    switch (n[0]) {
      case 'lit':
        return n[1];
      case 'ref':
        return cellValue(n[1], n[2]);
      case 'rng':
        return err('#VALUE!');
      case 'name':
        return err('#NAME?');
      case 'neg': {
        const v = ev(n[2]);
        if (n[1] === '+') return v;
        const x = toNum(v);
        return isErr(x) ? x : x === 0 ? 0 : -x;
      }
      case 'pct': {
        const x = toNum(ev(n[1]));
        return isErr(x) ? x : x / 100;
      }
      case 'fn': {
        if (!Object.hasOwn(F, n[1])) return err('#NAME?');
        return F[n[1]](n[2]);
      }
      case 'bin':
        return binary(n[1], ev(n[2]), ev(n[3]));
    }
    throw new Error('no node ' + n[0]);
  }
  function binary(op, a, b) {
    if (op === '&') {
      const s = toText(a);
      if (isErr(s)) return s;
      const t = toText(b);
      return isErr(t) ? t : s + t;
    }
    if (op === '=' || op === '<>' || op === '<' || op === '>' || op === '<=' || op === '>=') {
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      const o = order(a, b);
      return op === '=' ? o === 0 : op === '<>' ? o !== 0 : op === '<' ? o < 0 : op === '>' ? o > 0 : op === '<=' ? o <= 0 : o >= 0;
    }
    const x = toNum(a);
    if (isErr(x)) return x;
    const y = toNum(b);
    if (isErr(y)) return y;
    if (op === '+') return fin(x + y);
    if (op === '-') return fin(x - y);
    if (op === '*') return fin(x * y);
    if (op === '/') return y === 0 ? err('#DIV/0!') : fin(x / y);
    if (x === 0 && y === 0) return err('#NUM!');
    if (x === 0 && y < 0) return err('#DIV/0!');
    const p = Math.pow(x, y);
    return Number.isNaN(p) ? err('#NUM!') : fin(p);
  }

  // ------------------------------------------------------------ answers
  // A value as values.txt writes it: a number in JavaScript's shortest form
  // (0 for minus zero), text as a JSON string, TRUE, FALSE or an error code.
  const formatValue = (v) => {
    if (isErr(v)) return v.e;
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    if (typeof v === 'string') return JSON.stringify(v);
    if (v === null) return '0';
    return String(v === 0 ? 0 : v);
  };
  return cells
    .filter((x) => x.content.startsWith('='))
    .map((x) => `${x.ref}\t${formatValue(cellValue(x.c, x.r))}\n`)
    .join('');
}

for (const id of readdirSync(IN_DIR).sort()) {
  // A stray non-directory in /input must not sink the whole run: only instance
  // directories hold a workbook.
  if (!statSync(join(IN_DIR, id)).isDirectory()) continue;
  mkdirSync(join(OUT_DIR, id), { recursive: true });
  writeFileSync(join(OUT_DIR, id, 'values.txt'), evaluateWorkbook(readFileSync(join(IN_DIR, id, 'workbook.txt'), 'utf8')));
}
