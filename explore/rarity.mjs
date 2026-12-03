export const COLLECTION_SIZE = 4888;

// Keep publication and calculation separate so the same rules can be audited offline.
export function rankWizards(items, { requireContractIds = false } = {}) {
  if (!Array.isArray(items)) throw new Error('Expected a collection of wizards.');
  if (!items.length) return [];

  const categories = Object.keys(items[0].traits).sort();
  if (!categories.length) throw new Error('At least one public trait category is required.');

  const frequencies = new Map(categories.map(category => [category, new Map()]));
  const ids = new Set();
  const contracts = new Set();

  for (const wizard of items) {
    if (!Number.isSafeInteger(wizard.id) || wizard.id < 0 || ids.has(wizard.id)) {
      throw new Error('Wizard numbers must be unique non-negative integers.');
    }
    ids.add(wizard.id);
    if (wizard.contractId !== undefined || requireContractIds) {
      if (typeof wizard.contractId !== 'string' || !/^rgb:[!-~]+$/.test(wizard.contractId) ||
          contracts.has(wizard.contractId)) {
        throw new Error('Every published wizard needs a unique RGB contract ID.');
      }
      contracts.add(wizard.contractId);
    }
    if (Object.keys(wizard.traits).length !== categories.length) {
      throw new Error('Every wizard needs the same trait categories.');
    }
    for (const [category, values] of frequencies) {
      const value = wizard.traits[category];
      if (!Object.hasOwn(wizard.traits, category) || typeof value !== 'string' ||
          !value || value !== value.trim()) {
        throw new Error('Use consistent trait names and an explicit value for missing traits.');
      }
      values.set(value, (values.get(value) ?? 0) + 1);
    }
  }

  const ranked = items.map(wizard => {
    const traits = categories.map(category => {
      const value = wizard.traits[category];
      return { category, value, count: frequencies.get(category).get(value) };
    });
    const score = traits.reduce((sum, trait) => sum + items.length / trait.count, 0);
    return { ...wizard, traits, score: Math.round(score * 1e6) / 1e6 };
  }).sort((a, b) => b.score - a.score || a.id - b.id);

  let rank = 0;
  for (const [index, wizard] of ranked.entries()) {
    if (wizard.score !== ranked[index - 1]?.score) rank = index + 1;
    wizard.rank = rank;
  }
  return ranked;
}

export function allocateClaims(ranked, claim) {
  if (!claim) return new Map();
  const { snapshot, pool, decimals, eligibleIds } = claim;
  if (typeof snapshot !== 'string' || !snapshot.trim() ||
      typeof pool !== 'string' || !/^\d{1,30}(?:\.\d{1,18})?$/.test(pool) ||
      !Number.isInteger(decimals) || decimals < 0 || decimals > 18 ||
      !Array.isArray(eligibleIds) || !eligibleIds.length) {
    throw new Error('A snapshot, token pool, precision, and eligible wizards are required.');
  }
  const [whole, fraction = ''] = pool.split('.');
  if (fraction.length > decimals) throw new Error('Token pool exceeds the configured precision.');
  const poolUnits = BigInt(whole + fraction.padEnd(decimals, '0'));
  if (poolUnits <= 0n) throw new Error('Token pool must be positive.');

  const eligibility = new Set(eligibleIds);
  const eligible = ranked.filter(wizard => eligibility.has(wizard.id));
  if (eligible.length !== eligibleIds.length) {
    throw new Error('Every eligible wizard must be unique and present in the collection.');
  }

  const weights = eligible.map(wizard => BigInt(2 * ranked.length - wizard.rank + 1));
  const totalWeight = weights.reduce((total, weight) => total + weight, 0n);
  const shares = eligible.map((wizard, index) => {
    const numerator = poolUnits * weights[index];
    return { id: wizard.id, units: numerator / totalWeight, remainder: numerator % totalWeight };
  });
  const remaining = poolUnits - shares.reduce((total, share) => total + share.units, 0n);

  // Allocate indivisible units by largest remainder, breaking ties by wizard number.
  shares.sort((a, b) => a.remainder === b.remainder ? a.id - b.id : a.remainder > b.remainder ? -1 : 1);
  for (let index = 0; index < Number(remaining); index++) shares[index].units += 1n;
  return new Map(shares.map(share => [share.id, share.units]));
}

export function formatUnits(units, decimals) {
  const scale = 10n ** BigInt(decimals);
  const fraction = (units % scale).toString().padStart(decimals, '0').replace(/0+$/, '');
  return (units / scale).toLocaleString('en-US') + (fraction ? '.' + fraction : '');
}
