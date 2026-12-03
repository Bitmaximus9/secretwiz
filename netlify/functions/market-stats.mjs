export const handler = async () => {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' };
  try {
    const response = await fetch('https://rgb.maskedwallet.com/api/nft-market/secretwiz', { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Marketplace unavailable');
    const data = await response.json();
    if (data.slug !== 'secretwiz' || !Number.isSafeInteger(data.volume) || data.volume < 0 || !Number.isSafeInteger(data.sales) || data.sales < 0 || data.royaltyBps !== 500) throw new Error('Unexpected marketplace data');
    return { statusCode: 200, headers, body: JSON.stringify({ volumeSats: data.volume, sales: data.sales, royaltyBps: data.royaltyBps, estimatedRoyaltySats: Math.round(data.volume * data.royaltyBps / 10000), updatedAt: new Date().toISOString() }) };
  } catch {
    return { statusCode: 503, headers: { ...headers, 'Cache-Control': 'no-store' }, body: JSON.stringify({ error: 'Marketplace data is temporarily unavailable.' }) };
  }
};
