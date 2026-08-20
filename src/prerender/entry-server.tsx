import { renderToStaticMarkup } from "react-dom/server";
import i18n from "../i18n";
import { useAppStore } from "../store/appStore";
import App from "../App";
import type { Listing, Sale } from "../types";

export interface PrerenderData {
  listings?: Listing[];
  sales?: Sale[];
}

/**
 * Server-side render entry used by `scripts/prerender.mjs` to generate static
 * HTML for each public route. The data passed here is embedded into the page
 * so the client can seed its stores on the first paint.
 */
export async function renderApp(_url: string, data: PrerenderData = {}): Promise<string> {
  if (i18n.language?.split("-")[0] !== "en") {
    await i18n.changeLanguage("en");
  }
  useAppStore.setState({
    listings: data.listings ?? [],
    sales: data.sales ?? [],
  });
  return renderToStaticMarkup(<App />);
}
