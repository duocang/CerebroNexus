// The way the old Viewer set a help text (`.format_detail` of the immune repertoire's `help.R`): a line that ends in a
// colon is a small heading, a line that starts with a bullet is an item (the words before a dash in bold), the rest
// are paragraphs, and a word in single quotes is set in the accent colour.
import type { ComponentChildren, VNode } from "preact";

const QUOTED = /'([^']+)'/g;

/** The words of one line, the quoted ones in bold. */
function inline(text: string): ComponentChildren[] {
  const out: ComponentChildren[] = [];
  let last = 0;
  for (const m of text.matchAll(QUOTED)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    out.push(<b key={at}>{m[1]}</b>);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function item(raw: string, key: number): VNode {
  const text = raw.replace(/^\s*•\s*/, "");
  const dash = text.indexOf("—");
  if (dash < 0) return <li key={key}>{inline(text)}</li>;
  return (
    <li key={key}>
      <strong>{inline(text.slice(0, dash).trim())}</strong> {"—"} <span class="cnx-why">{inline(text.slice(dash + 1).trim())}</span>
    </li>
  );
}

/** A help text as paragraphs, headings and lists. */
export function HelpText({ text }: { text: string }): VNode {
  const out: VNode[] = [];
  let items: string[] = [];
  const flush = (): void => {
    if (items.length > 0) out.push(<ul key={`u${out.length}`}>{items.map((l, i) => item(l, i))}</ul>);
    items = [];
  };
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (t.startsWith("•")) items.push(line);
    else if (t === "") flush();
    else if (t.endsWith(":")) {
      flush();
      out.push(<h4 key={`h${out.length}`}>{t.slice(0, -1)}</h4>);
    } else {
      flush();
      out.push(<p key={`p${out.length}`}>{inline(t)}</p>);
    }
  }
  flush();
  return <>{out}</>;
}
