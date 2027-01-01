type Rate = { prefix: string; amount: string };

export function parseRates(config?: string): Rate[] {
  if (config === undefined || config === '') return [];
  const prefixes = new Set<string>();
  return config.split(',').map(entry => {
    const match = /^(\d{1,5}):(\d{1,6})(?:\.(\d{1,2}))?$/.exec(entry.trim());
    if (!match || prefixes.has(match[1])) throw new Error('Invalid configuration: DELIVERY_RATES');
    const [, prefix, pesos, cents = ''] = match;
    prefixes.add(prefix);
    return { prefix, amount: pesos + '.' + cents.padEnd(2, '0') };
  }).sort((a, b) => b.prefix.length - a.prefix.length);
}

type Shipping = { amount: string; destination?: string } |
  { error: 'POSTAL_CODE_REQUIRED' | 'OUT_OF_COVERAGE' };

export function shippingFor(rates: Rate[], code: unknown): Shipping {
  if (!rates.length) return { amount: '50.00' };
  if (typeof code !== 'string' || !/^\d{5}$/.test(code)) return { error: 'POSTAL_CODE_REQUIRED' };
  const match = rates.find(rate => code.startsWith(rate.prefix));
  return match ? { amount: match.amount, destination: code } : { error: 'OUT_OF_COVERAGE' };
}
