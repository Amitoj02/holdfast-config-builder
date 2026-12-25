import "holdfast-config-builder/style.css";
import "./style.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";

// Without this, the builder can't fit itself into the window. What the page says while it loads then
// stays, and it names an update of the browser.
if (CSS.supports("container-type", "inline-size")) {
  createRoot(document.getElementById("app")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
