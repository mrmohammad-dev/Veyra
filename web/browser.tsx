import { createRoot } from "react-dom/client";
import { App } from "./app";
import { Portal } from "./Portal";
createRoot(document.getElementById("root")!).render(
  <Portal>{(portal) => <App portal={portal} />}</Portal>,
);
