// Entry of the Builder bundle (spec 6.12, 8.1): the shell of the page. It says
// when the page is connected to R; the workspace comes with the modules that
// follow.
import "../pages/style.css";
import "./style.css";
import { shinyPort } from "@cnx/bridge";

const root = document.getElementById("bld-app");
if (root !== null) {
  const title = document.createElement("h1");
  title.textContent = "Cerebro Builder";
  const status = document.createElement("p");
  status.className = "bld-connection";
  status.textContent = "Connecting to R";
  const shell = document.createElement("div");
  shell.className = "bld-shell";
  shell.append(title, status);
  root.append(shell);
  const port = shinyPort();
  const connected = () => {
    status.textContent = "Connected";
    root.dataset.ready = "true";
  };
  port.onConnect(connected);
  port.onDisconnect(() => {
    status.textContent = "Connection to R lost";
    root.dataset.ready = "false";
  });
}
