# tiny-spreadsheet

A small, exact evaluator for make.fun's tiny spreadsheet formula subset — one
file, no dependencies, 1,000,000 on the practice set.

Entry for [“Build a tiny spreadsheet, 1 December 2026”](https://make.fun/bounty/tiny-spreadsheet-01-run-20261201)
($150, `tiny-spreadsheet-01-run-20261201`).

## What it does

`main.ts` answers every instance of a set in one run. Each instance is a
workbook (`/input/<id>/workbook.txt`: one cell per line — reference, tab, typed
content; a formula when it starts with `=`). The program evaluates every
formula cell under the subset published in the kit as
`generator/subject/SPEC.md` and writes `/output/<id>/values.txt`: one line per
formula cell — reference, tab, value (a number, text as a JSON string, `TRUE`,
`FALSE`, or an error code). It creates `/output/<id>/` itself.

## What it implements

- **Grammar:** references and ranges (relative and absolute, either corner
  first), arithmetic, percent, comparison, `&`, parentheses. `^` is left to
  right; prefix sign binds tighter than `^`, so `-2^2` is `4`.
- **Functions:** `IF`, `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `VLOOKUP`,
  `INDEX`, `MATCH`, `CONCAT`, `LEFT`, `RIGHT`, `LEN`, `DATE`, `YEAR`, `MONTH`,
  `DAY`.
- **Coercions:** text to number (with optional `%`), booleans, blanks, numbers
  as fifteen-digit text, case-folded comparison, and the order
  number < text < boolean.
- **Errors:** `#DIV/0!`, `#VALUE!`, `#REF!`, `#NAME?`, `#N/A`, `#NUM!` — the
  first one met spreads — and `#CIRC!` for every cell on a circular reference
  (found with Tarjan's SCCs over the static reference graph, ranges included).
- **Dates:** Excel date serials over the proleptic Gregorian calendar, so
  serial 61 is 1 March 1900 and `DATE` overflows months and days the way Excel
  does.

## Run it

```sh
node main.ts
# or, on the practice set:
MAKEFUN_INPUT_DIR=path/to/kit/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22, JavaScript/TypeScript source only, nothing installed. One run answers
the whole set in ~0.2 s (limit: 60 s) and is deterministic — two runs write
byte-identical output.

## Practice score

| instance | score |
| --- | --- |
| i001–i010 | 1000 / 1000 each |

**Total: 1,000,000** (`grade-local`, driver process) — every practice answer
byte-identical to the kit's own evaluator, `generator/subject/sheet.mjs`.

## Layout

| file | what it is |
| --- | --- |
| `main.ts` | the whole entry: tokenizer, parser, evaluator, dates, I/O |
| `LICENSE` | MIT |

## License

MIT — see [LICENSE](LICENSE).
