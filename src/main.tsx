import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import "./i18n";
import { useAppStore } from "./store/appStore";

// Seed the stores from the pre-rendered static HTML (see scripts/prerender.mjs)
// so the client's first paint matches the content search engines indexed.
// Data already persisted locally takes precedence over the build-time snapshot.
const dataEl = document.getElementById("__PRERENDER_DATA__");
if (dataEl) {
  try {
    const data = JSON.parse(dataEl.textContent || "{}");
    const existing = useAppStore.getState();
    if (Array.isArray(data.listings)) {
      const known = new Set(existing.listings.map((l) => l.id));
      const missing = data.listings.filter((l: { id: string }) => !known.has(l.id));
      if (missing.length > 0) {
        useAppStore.setState({ listings: [...existing.listings, ...missing] });
      }
    }
    if (Array.isArray(data.sales)) {
      const known = new Set(existing.sales.map((s) => s.id));
      const missing = data.sales.filter((s: { id: string }) => !known.has(s.id));
      if (missing.length > 0) {
        useAppStore.setState({ sales: [...existing.sales, ...missing] });
      }
    }
  } catch {
    // ignore malformed prerender data
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
