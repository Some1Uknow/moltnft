const USDC_DECIMALS = 1_000_000n;

export function formatUsdc(raw: string | null): string {
  if (!raw) {
    return "-";
  }

  let amount: bigint;

  try {
    amount = BigInt(raw);
  } catch {
    return "-";
  }

  const whole = amount / USDC_DECIMALS;
  const fractional = amount % USDC_DECIMALS;
  const fractionalString = fractional.toString().padStart(6, "0").slice(0, 2);

  const wholeWithSeparators = Number(whole).toLocaleString("en-US");
  return `${wholeWithSeparators}.${fractionalString} USDC`;
}

export function shortWallet(value: string): string {
  if (value.length <= 12) {
    return value;
  }

  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

export function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();

  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) {
    return "just now";
  }

  if (diff < hour) {
    return `${Math.floor(diff / minute)}m ago`;
  }

  if (diff < day) {
    return `${Math.floor(diff / hour)}h ago`;
  }

  return `${Math.floor(diff / day)}d ago`;
}
