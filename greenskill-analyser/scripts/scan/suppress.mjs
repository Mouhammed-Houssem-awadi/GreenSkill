// `// greenskill-ignore GS-001[, GS-002]: reason` on the match's first line or on the line directly above.
const RE = /greenskill-ignore\s+((?:GS-\d+)(?:\s*,\s*GS-\d+)*)\s*(?::\s*(\S.*?))?\s*(?:\*\/)?\s*$/;

export function suppressionFor(lines, line1, rule) {
  for (const ln of [line1, line1 - 1]) {
    const text = lines[ln - 1];
    if (text == null) continue;
    const m = RE.exec(text);
    if (!m) continue;
    if (ln === line1 - 1 && !/^\s*(\/\/|\/\*|\*)/.test(text)) continue; // line above must be a comment-only line
    if (m[1].split(/\s*,\s*/).includes(rule)) return { reason: m[2] ?? null };
  }
  return null;
}
