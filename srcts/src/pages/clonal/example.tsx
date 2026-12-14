import { useState } from "preact/hooks";
import { Dialog } from "@cnx/ui";
import type { TabHelp } from "./immunehelp";
import { HelpText } from "../scatter/helptext";

// Fixed illustrations only. Opening help must not change the active analysis.
const examples: Record<string, string> = {
  "Clonal UMAP": "Each dot is a cell. Larger orange dots mark members of an expanded clone. Nearby dots have similar projection coordinates.",
  Abundance: "Read from the most abundant clone to the least abundant. The first clone has 12 cells and the last has one.",
  Diversity: "Sample B has the highest Shannon index. Compare samples using the same index and sampling settings.",
  Homeostasis: "Orange marks the share of cells in larger clones. Sample C has the largest share.",
  Isotype: "Each bar totals 100%. The fraction labelled IgG increases from A to C.",
  "Paired Scatter": "Each dot is one clone. The highlighted dot lies above the diagonal, so its frequency is higher in B than in A.",
  "Clone Sharing": "Orange marks shared clones. The other clones are private to each sample.",
  Compare: "Follow each ribbon across samples. The orange clone accounts for a larger share of B than of A.",
  SizeDist: "A and B join first. Their distributions of clone sizes are more similar to each other than to C.",
};

const accent = "var(--cnx-color-accent)";
const link = "var(--cnx-color-link)";

function Illustration({ id }: { id: string }) {
  const stacked = id === "Homeostasis" || id === "Isotype" || id === "Clone Sharing";
  const bars = stacked || id === "Diversity";
  return (
    <svg viewBox="0 0 360 180" width="100%" role="img" aria-label={examples[id]} fill="currentColor">
      {id === "Clonal UMAP" && Array.from({ length: 60 }, (_, i) => {
        const x = 98 + (i % 2) * 157 + Math.cos(i * 2.4) * Math.sqrt(i) * 8;
        const y = 88 + Math.sin(i * 2.4) * Math.sqrt(i) * 7;
        return <circle key={i} cx={x} cy={y} r={x > 248 ? 5 : 3} fill={x > 248 ? accent : link} />;
      })}
      {id === "SizeDist" && <>
        <path d="M75 143V96H175V143 M125 96V30H285V143" fill="none" stroke={link} strokeWidth="3" />
        {["A", "B", "C"].map((s, i) => <text key={s} x={[70, 170, 280][i]} y="164">{s}</text>)}
      </>}
      {id === "Compare" && <>
        <path d="M72 20H288V94C180 94 180 56 72 56Z" fill={accent} />
        <path d="M72 60C180 60 180 98 288 98V144H72Z" fill={link} />
        <text x="66" y="166">A</text><text x="282" y="166">B</text>
      </>}
      {bars && <>
        <text x="24" y="20">{stacked ? "Share of " + (id === "Isotype" ? "IgG" : id === "Clone Sharing" ? "shared clones" : "cells in larger clones") : "Shannon index"}</text>
        {["A", "B", "C"].map((s, i) => {
          const x = 54 + 104 * i;
          const h = (stacked ? [25, 50, 75] : [44, 90, 62])[i]!;
          return <g key={s}>
            {stacked && <rect x={x} y="44" width="48" height={100 - h} fill={link} />}
            <rect x={x} y={144 - h} width="48" height={h} fill={stacked ? accent : link} />
            <text x={x + 24} y={stacked ? 38 : 138 - h} textAnchor="middle">{stacked ? h + "%" : (h / 40).toFixed(2)}</text>
            <text x={x + 24} y="165" textAnchor="middle">{s}</text>
          </g>;
        })}
      </>}
      {id === "Abundance" && <>
        <text x="12" y="18">Cells</text><text x="172" y="172">Rank</text>
        <polyline points="50,36 110,81 170,108 230,117 290,135" fill="none" stroke={link} strokeWidth="3" />
        {[12, 7, 4, 3, 1].map((n, i) => <g key={i}>
          <circle cx={50 + i * 60} cy={144 - n * 9} r="4" fill={link} />
          <text x={45 + i * 60} y={134 - n * 9}>{n}</text><text x={45 + i * 60} y="154">{i + 1}</text>
        </g>)}
      </>}
      {id === "Paired Scatter" && <>
        <path d="M109 20V150H239" stroke="currentColor" fill="none" />
        <path d="M109 150L239 20" stroke="currentColor" strokeDasharray="4 4" />
        <text x="86" y="28">B</text><text x="232" y="170">A</text>
        {[18, 30, 55, 42, 67, 93, 82, 115].map((n, i) => <circle key={i} cx={122 + i * 14} cy={150 - n} r="4" fill={link} />)}
        <circle cx="142" cy="49" r="6" fill={accent} />
      </>}
    </svg>
  );
}

export function Example({ help }: { help: TabHelp }) {
  const [open, setOpen] = useState(false);
  return <>
    <button class="cnx-immune-example" type="button" onClick={() => setOpen(true)}>Example</button>
    <Dialog open={open} title={help.label + " example"} onClose={() => setOpen(false)}>
      <p>Illustration only. These values are made up and do not come from your data.</p>
      <Illustration id={help.id} />
      <p>{examples[help.id]}</p>
      <HelpText text={help.detail} />
    </Dialog>
  </>;
}
