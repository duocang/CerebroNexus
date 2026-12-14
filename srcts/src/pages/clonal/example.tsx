import { useState } from "preact/hooks";
import { Dialog } from "@cnx/ui";
import type { TabHelp } from "./immunehelp";
import { HelpText } from "../scatter/helptext";

// Fixed illustrations only. Opening help must not change the active analysis.
const examples: Record<string, string> = {
  "Clonal UMAP": "Each dot is a cell. Larger dots mark members of an expanded clone. Nearby dots have similar projection coordinates.",
  Abundance: "Read from the most abundant clone to the least abundant. The first clone has 12 cells and the last has one.",
  Diversity: "Sample B has the highest Shannon index. Compare samples using the same index and sampling settings.",
  Homeostasis: "The lower band shows the share of cells in larger clones. Sample C has the largest share.",
  Isotype: "Each bar totals 100%. The lower band represents IgG. Its share increases from A to C.",
  "Paired Scatter": "Each dot is one clone. The highlighted dot lies above the diagonal, so its frequency is higher in B than in A.",
  "Clone Sharing": "Of 20 clonotypes, 12 occur in one sample, 5 in several samples within one group and 3 across groups.",
  Compare: "Follow each ribbon across samples. The upper ribbon accounts for a larger share of B than of A.",
  SizeDist: "A and B join first. Their distributions of clone sizes are more similar to each other than to C.",
};

const reading: Record<string, string> = {
  "Clonal UMAP": "Each point keeps its position on the selected projection. Use the plot legend to read expansion levels. Check the receptor selection before interpreting unassigned cells.",
  Abundance: "Rank 1 is the most common clone. Height gives the number of cells at each rank. A steep drop means the first few clones account for much of the sample.",
  Diversity: "Read the selected index on the vertical axis for each group. Dots show repeated bootstrap estimates. The box spans the middle half of those estimates.",
  Homeostasis: "Each bar represents a group. Band height gives the share of cells in a clone-size class. Match the colours to the legend to identify rare and expanded classes.",
  Isotype: "Each bar represents a sampling unit. Match the colours to the heavy-chain isotypes in the legend. This view requires BCR data.",
  "Paired Scatter": "Read the first selection along X and the second along Y. Equal frequencies lie on the diagonal. Below it the first selection has the higher frequency. Pair by separates the comparison into panels.",
  "Clone Sharing": "Bar height counts distinct clonotypes. Labels also give percentages. The sharing unit defines a single occurrence and Group by distinguishes sharing within and across groups.",
  Compare: "Read the selected groups from left to right. Match each colour to a clonotype in the legend. Ribbon thickness gives its cell count or proportion, depending on the selected scale.",
  SizeDist: "Start at the sample labels and follow the branches upwards. A lower join indicates closer clone-size profiles. The height measures clustering distance.",
};

const accent = "var(--cnx-color-accent)";
const link = "var(--cnx-color-link)";

function Illustration({ id }: { id: string }) {
  const stacked = id === "Homeostasis" || id === "Isotype";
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
      {id === "Clone Sharing" && <>
        <text x="12" y="18">Clonotypes</text>
        {["Private", "Within group", "Across groups"].map((label, i) => {
          const n = [12, 5, 3][i]!;
          const x = 60 + i * 120;
          return <g key={label} textAnchor="middle">
            <rect x={x - 24} y={140 - n * 8} width="48" height={n * 8} fill={link} />
            <text x={x} y={134 - n * 8}>{n} ({n * 5}%)</text>
            <text x={x} y="160">{label}</text>
          </g>;
        })}
      </>}
      {bars && <>
        <text x="24" y="20">{stacked ? "Share of " + (id === "Isotype" ? "IgG" : "cells in larger clones") : "Shannon index"}</text>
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
      <h4>How to read your plot</h4>
      <p>{reading[help.id]}</p>
      <HelpText text={help.detail} />
    </Dialog>
  </>;
}
