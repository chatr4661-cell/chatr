/**
 * CHATR DECIDE — Product URL Metadata Extractor
 * Safely extracts product title, image, price, and merchant for supported URLs
 * (Myntra, Amazon, Flipkart, Ajio, and generic e-commerce sites).
 * Always falls back cleanly to manual entry if extraction fails.
 */

import type { ExtractedProduct } from './types';

export function detectMerchant(rawUrl: string): string {
  try {
    const hostname = new URL(rawUrl).hostname.replace(/^www\./i, '').toLowerCase();
    if (hostname.includes('myntra')) return 'Myntra';
    if (hostname.includes('amazon') || hostname === 'amzn.in' || hostname === 'amzn.to') return 'Amazon';
    if (hostname.includes('flipkart') || hostname === 'fkrt.it') return 'Flipkart';
    if (hostname.includes('ajio')) return 'Ajio';
    if (hostname.includes('meesho')) return 'Meesho';
    if (hostname.includes('nykaa')) return 'Nykaa';
    if (hostname.includes('tatacliq')) return 'Tata CLiQ';
    if (hostname.includes('apple')) return 'Apple';
    if (hostname.includes('croma')) return 'Croma';
    const root = hostname.split('.')[0];
    return root ? root.charAt(0).toUpperCase() + root.slice(1) : 'Store';
  } catch {
    return 'Store';
  }
}

export function isValidProductUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function guessTitleFromUrl(rawUrl: string): string | undefined {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const slug = segments.find(
      (s) => s.length > 8 && s.includes('-') && !/^\d+$/.test(s) && !/^dp$/i.test(s) && !/^p$/i.test(s)
    );
    if (!slug) return undefined;
    return slug
      .replace(/\.html?$/i, '')
      .replace(/-/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);
  } catch {
    return undefined;
  }
}

export async function extractProductMetadata(rawUrl: string): Promise<ExtractedProduct> {
  const url = rawUrl.trim();
  const merchant = detectMerchant(url);

  if (!isValidProductUrl(url)) {
    return { url, merchant, extracted: false };
  }

  try {
    const res = await fetch('/api/decide/extract-product', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data && (data.title || data.image_url || data.price)) {
        return {
          url,
          title: data.title || guessTitleFromUrl(url),
          image_url: data.image_url || undefined,
          price: data.price || undefined,
          merchant: data.merchant || merchant,
          extracted: true,
        };
      }
    }
  } catch {
    // Edge extractor unavailable; gracefully fall back to URL slug + manual entry
  }

  return {
    url,
    title: guessTitleFromUrl(url),
    merchant,
    extracted: false,
  };
}
