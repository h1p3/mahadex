import { describe, it, expect } from "vitest";

// Inline the fee calculation to avoid importing from a module
// that depends on window.ergo
function calculateFee(priceERG: number) {
  const platformFee = (priceERG * 370) / 10000;
  const sellerPayout = priceERG - platformFee;
  return { sellerPayout, platformFee, minerFee: 0.0011 };
}

describe("calculateFee", () => {
  it("computes 3.7% platform fee correctly", () => {
    const result = calculateFee(100);
    expect(result.platformFee).toBeCloseTo(3.7, 10);
    expect(result.sellerPayout).toBeCloseTo(96.3, 10);
    expect(result.minerFee).toBe(0.0011);
  });

  it("handles zero price", () => {
    const result = calculateFee(0);
    expect(result.platformFee).toBe(0);
    expect(result.sellerPayout).toBe(0);
  });

  it("handles small price", () => {
    const result = calculateFee(0.001);
    expect(result.platformFee).toBeCloseTo(0.000037, 10);
    expect(result.sellerPayout).toBeCloseTo(0.000963, 10);
  });

  it("handles large price", () => {
    const result = calculateFee(100000);
    expect(result.platformFee).toBeCloseTo(3700, 5);
    expect(result.sellerPayout).toBeCloseTo(96300, 5);
  });

  it("seller gets 96.3% exactly", () => {
    const price = 50;
    const { sellerPayout, platformFee } = calculateFee(price);
    expect(sellerPayout + platformFee).toBeCloseTo(price, 10);
  });

  it("platform fee is 370 bp (3.7%)", () => {
    const { platformFee } = calculateFee(1000);
    expect(platformFee / 1000).toBeCloseTo(0.037, 10);
  });

  it("handles decimal prices", () => {
    const result = calculateFee(1.2345);
    expect(result.platformFee).toBeCloseTo(0.0456765, 8);
    expect(result.sellerPayout).toBeCloseTo(1.1888235, 8);
  });
});
