const STORAGE_KEY = "mahadex_fp";

export function getVisitorFingerprint(): string {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) return stored;

  const components = [
    navigator.userAgent,
    navigator.language,
    screen.width + "x" + screen.height,
    screen.colorDepth,
    new Date().getTimezoneOffset(),
    navigator.hardwareConcurrency || 0,
    navigator.platform,
  ];

  let hash = 0;
  const str = components.join("|||");
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash + char) | 0;
  }
  const fp = "fp_" + Math.abs(hash).toString(36) + Date.now().toString(36);
  localStorage.setItem(STORAGE_KEY, fp);
  return fp;
}
