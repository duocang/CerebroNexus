// The words of the Gene expression page: the Info text of the page and of the
// Settings sections, as the old Viewer has them.
import type { VNode } from "preact";

export const PAGE_TITLE = "Gene expression";
export const PAGE_SUBTITLE = "Explore gene expression across cells in projection or trajectory space.";

export function PageInfo(): VNode {
  return (
    <>
      <p>Interactive projection of cells into two- or three-dimensional space based on their expression profile.</p>
      <ul>
        <li>
          Both tSNE and UMAP are frequently used algorithms for dimensional reduction in single cell transcriptomics. While they generally allow to make similar conclusions, some differences exist between the two (please refer to Google and/or literature, such as Becht E. et al., Dimensionality reduction for visualizing single-cell data using UMAP. Nature Biotechnology, 2018, 37, 38-44).
        </li>
        <li>
          Cell colour reflects the log-normalised expression of entered genes. If more than 1 gene is entered or a gene set is selected, the colour reflects the average expression of all genes. Genes must be in separate lines or separated by a space, comma, or semicolon. Reported below the projection are the genes that are present and absent in this data set. Absent genes could either have been annotated with a different name or were not expressed in any of the cells. Matching of gene names is case-insensitive, that means Myc/MYC/myc are treated equally.
        </li>
        <li>Cells can be plotted either randomly (to give a more unbiased perspective) or in the order of expression (with highest expression plotted last), sometimes resulting in a more appealing figure.</li>
        <li>The last two slider elements on the left can be used to resize the projection axes. This can be particularly useful when a projection contains a population of cell that is very far away from the rest and therefore creates a big empty space (which is not uncommon for UMAPs).</li>
      </ul>
      <p>The plot is interactive (drag and zoom) but depending on the computer of the user and the number of cells displayed it can become very slow.</p>
      <p>
        <b>Display mode</b>
        <br />
        Mean expression averages the selected genes per cell. Separate panels shows each gene for 2–9 selected genes in a two-dimensional projection; other cases use mean expression. Both modes retain the complete gene list.
        <br />
        RGB co-expression initially assigns the first three available genes in selection order to R, G and B. Additional genes remain in the original list. Returning to RGB preserves edited channels, including empty channels, until the original list changes. Genes chosen in a channel are added to the gene list when leaving RGB.
      </p>
      <p>
        <b>RGB layout</b>
        <br />
        Composite RGB overlays the three channels. Separate channels shows one panel per populated channel, using the same intensities and colours. Each channel is scaled from zero to its own maximum in the displayed cells; brightness cannot be used to compare absolute expression across genes. Zero/low expression is grey; simultaneous expression in all three channels is black in the composite. Empty channels are omitted from the separate layout, and repeated genes retain their channel identities.
      </p>
    </>
  );
}

export const APPEARANCE_TITLE = "Additional parameters for gene (set) expression";

export function AppearanceInfo(): VNode {
  return (
    <>
      <p>The elements in this panel allow you to control what and how results are displayed across the whole tab.</p>
      <ul>
        <li>
          <b>Highest expression on top:</b> Off preserves the input cell order, like Seurat FeaturePlot(order = FALSE). On draws cells from low to high expression.
        </li>
        <li>
          <b>Point size:</b> Controls how large the cells should be.
        </li>
        <li>
          <b>Point opacity:</b> Controls the transparency of the cells.
        </li>
        <li>
          <b>Show % of cells:</b> Using the slider, you can randomly remove a fraction of cells from the plot. This can be useful for large data sets and/or computers with limited resources.
        </li>
      </ul>
    </>
  );
}

export const FILTERS_TITLE = "Group filters for gene (set) expression";
export const FILTERS_INFO =
  "The elements in this panel allow you to select which cells should be plotted based on the group(s) they belong to. For each grouping variable, you can activate or deactivate group levels. Only cells that are pass all filters (for each grouping variable) are shown in the projection, the expression by group, and expression by pseudotime (if applicable).";

/** The words under the three boxes below the picture (infos of the old page). */
export const BY_GENE_INFO = "Mean log-normalised expression across all cells for up to 50 selected genes. This comparison is shown only when at least two genes are selected.";
export const BY_GROUP_INFO =
  "Log-normalised expression by group. Mean expression mode averages the selected genes for each cell; Separate panels and RGB modes retain one panel per gene or populated channel.";
export const IN_SELECTED_INFO =
  "This plot compares selected and non-selected cells. Mean expression mode averages the selected genes for each cell; Separate panels and RGB modes retain one panel per gene or populated channel.";
export const RGB_NOTE =
  "RGB starts with the first three available genes; your full gene list is kept. Each channel uses its own maximum, so brightness is not comparable across genes.";

export const DETAILS_TITLE = "Details of selected cells";
export function DetailsInfo(): VNode {
  return (
    <>
      <p>
        Table containing meta data (some columns may be hidden, check the 'Column visibility' button) for cells selected in the plot using the box or lasso selection tool. If you want the table to contain all cells in the data set, you must select all cells in the plot. The table can be saved to disk in CSV or Excel format for further analysis.
      </p>
      <h4>Options</h4>
      <p>
        <b>Automatically format numbers</b>
        <br />
        When active, columns in the table that contain different types of numeric values will be formatted based on what they <u>seem</u> to be. The algorithm will look for integers (no decimal values), percentages, p-values, log-fold changes and apply different formatting schemes to each of them. Importantly, this process does that always work perfectly. If it fails and hinders working with the table, automatic formatting can be deactivated.
        <br />
        <em>This feature does not work on columns that contain 'NA' values.</em>
        <br />
        <b>Highlight values with colours</b>
        <br />
        Similar to the automatic formatting option, when active, CerebroNexus will look for known columns in the table (those that contain grouping variables), try to interpret column content, and use colours and other stylistic elements to facilitate quick interpretation of the values. If you prefer the table without colours and/or the identification does not work properly, you can simply deactivate this feature.
        <br />
        <em>This feature does not work on columns that contain 'NA' values.</em>
        <br />
        <br />
        <em>Columns can be re-ordered by dragging their respective header.</em>
      </p>
    </>
  );
}

export const PLOT_TITLE = "Plot of selected cells";
export const PLOT_INFO = "For categorical colours, bars show the groups in the selected cells. For continuous colours, violin/box plots compare selected and unselected cells.";
