const BANXA_API_KEY = import.meta.env.VITE_BANXA_API_KEY || "";
const BANXA_API_URL = "https://api.banxa.com";
const VOLT_API_KEY = import.meta.env.VITE_VOLT_API_KEY || "";

export interface FiatOnRampConfig {
  walletAddress: string;
  currency: string;
  fiatAmount: number;
  cryptoCurrency: "ERG";
}

export function generateBanxaWidgetUrl(config: FiatOnRampConfig): string {
  const params = new URLSearchParams({
    walletAddress: config.walletAddress,
    coinType: config.cryptoCurrency,
    fiatType: config.currency,
    fiatAmount: config.fiatAmount.toString(),
  });

  return `${BANXA_API_URL}/widget?${params.toString()}`;
}

export function initVoltWidget(
  containerId: string,
  config: FiatOnRampConfig
): void {
  if (!VOLT_API_KEY) {
    console.warn("Volt API key not configured");
    return;
  }

  const container = document.getElementById(containerId);
  if (!container) {
    console.error(`Container ${containerId} not found`);
    return;
  }

  const script = document.createElement("script");
  script.src = "https://widgets.withvolt.com/v1/widget.js";
  script.onload = () => {
    const win = window as unknown as Record<string, unknown>;
    const voltWidget = win.VoltWidget as { init?: (cfg: Record<string, unknown>) => void } | undefined;
    if (voltWidget?.init) {
      voltWidget.init({
        apiKey: VOLT_API_KEY,
        target: container,
        walletAddress: config.walletAddress,
        cryptoCurrency: config.cryptoCurrency,
        fiatCurrency: config.currency,
      });
    }
  };
  document.head.appendChild(script);
}

export function getBanxaQuote(
  fiatAmount: number,
  currency: string
): Promise<{ cryptoAmount: number; fee: number }> {
  return fetch(
    `${BANXA_API_URL}/buy-orders/quote` +
      `?coin_type=ERG&fiat_type=${currency}&fiat_amount=${fiatAmount}`,
    {
      headers: {
        Authorization: `Bearer ${BANXA_API_KEY}`,
      },
    }
  )
    .then((res) => res.json())
    .then((data) => ({
      cryptoAmount: data.data?.crypto_amount || 0,
      fee: data.data?.fee || 0,
    }))
    .catch(() => ({
      cryptoAmount: 0,
      fee: 0,
    }));
}
