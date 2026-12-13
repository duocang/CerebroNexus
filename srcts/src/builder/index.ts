// Entry of the Builder bundle (spec 6.12, 8.1): reads what the server wrote
// into the page and starts the workspace.
import "../pages/style.css";
import "./style.css";
import { shinyPort } from "@cnx/bridge";
import { startBuilder } from "./start";
import type { Boot } from "./start";

const text = document.getElementById("bld-boot")?.textContent;
if (text) {
  startBuilder({ doc: document, boot: JSON.parse(text) as Boot, port: shinyPort(), probeTarget: window });
}
