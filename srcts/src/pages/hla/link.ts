// What the tabs of the HLA page share (HLA-020, HLA-021): the chain and the settings that choose which nodes of the
// network are meant, the nodes selected on the picture, and the networks already read. The Motif Network tab and the
// Network data tab both work on it, so the table lists the rows behind the picture that is on the other tab.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { MOTIF } from "./colouring";
import { loadNetwork } from "./data";
import type { Chain, Network, OkChain } from "./data";
import { MIN_MOTIF } from "./view";

export interface NodeSelection {
  chain: string;
  /** The nodes, by number, ascending. */
  nodes: readonly number[];
}

export class HlaLink {
  readonly chain = signal<string | null>(null);
  readonly minSize = signal(MIN_MOTIF);
  readonly unconnected = signal(false);
  readonly colour = signal(MOTIF);
  /** The nodes selected on the Motif Network, `null` when none are. */
  readonly selected = signal<NodeSelection | null>(null);
  private readonly nets = new Map<string, Promise<Network>>();

  /** Another chain is another network: the settings and the selection start again (HLA-002). */
  setChain(chain: Chain): void {
    this.chain.value = chain.id;
    this.colour.value = MOTIF;
    this.unconnected.value = false;
    this.minSize.value = chain.status === "ok" ? chain.default_min_nodes : MIN_MOTIF;
    this.selected.value = null;
  }

  /** The network of a chain, read once. */
  network(ds: Dataset, chain: OkChain): Promise<Network> {
    let loading = this.nets.get(chain.id);
    if (loading === undefined) {
      loading = loadNetwork(ds, chain);
      this.nets.set(chain.id, loading);
      loading.catch(() => this.nets.delete(chain.id));
    }
    return loading;
  }
}
