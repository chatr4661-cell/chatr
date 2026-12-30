/**
 * CHATR — Cloudflare Full-Stack Edge Worker
 *
 * Provides:
 *  1. Ephemeral TURN credential generation (/api/turn-credentials)
 *  2. FCM v1 Push Notification Dispatcher (/api/fcm-notify)
 *  3. Dynamic SSR SEO Metadata Injection for profile handles (/:handle)
 *  4. Scheduled 10-minute Cron Triggers (email & notification queues)
 *  5. High-performance Static Assets & SPA fallback routing (env.ASSETS)
 */

export interface Env {
  ASSETS: {
    fetch: (request: Request | string) => Promise<Response>;
  };
  CLOUDFLARE_TURN_TOKEN_ID?: string;
  CLOUDFLARE_TURN_API_TOKEN?: string;
  CF_CALLS_KEY_ID?: string;
  CF_CALLS_APP_ID?: string;
  CF_CALLS_APP_SECRET?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  FCM_PRIVATE_KEY?: string;
}

const SUPABASE_DEFAULT_URL = 'https://nuuuqazaoaozgblmvkzn.supabase.co';
const SUPABASE_DEFAULT_ANON = 'sb_publishable_HRiuUoHejwLnOdITsW36Ew_ZSZ513Tw';
const ORIGIN = 'https://chatr.chat';



const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-client-info, apikey',
};

// Reserved top-level routes that must never be treated as a profile handle
const RESERVED = new Set([
  'about', 'account', 'admin', 'ai-agents', 'ai-assistant', 'ai-browser', 'ai-browser-home',
  'ai-clone-settings', 'ai-search', 'allied-healthcare', 'ambassador-program', 'app-statistics',
  'authors', 'auth', 'bluetooth-test', 'bmi-calculator', 'booking', 'business', 'call-history', 'caller-id',
  'calls', 'capture', 'care', 'champions', 'chat', 'chat-ai', 'chatr', 'chatr-games', 'chatr-growth', 'chatr-home',
  'chatr-intelligence', 'chatr-os', 'chatr-plus', 'chatr-plus-subscribe', 'chatr-points', 'chatr-results', 'chatr-studio',
  'chatr-tutors', 'chatr-wallet', 'chatr-world', 'chronic-vitals', 'commercial', 'command-center', 'communities',
  'community', 'connectors', 'contact', 'contacts', 'create-community', 'decide', 'desktop', 'developer-portal',
  'device-management', 'dhandha', 'direct-chat', 'disclaimer', 'discover', 'doctor-onboarding', 'doctor-portal', 'download', 'earn',
  'ecosystem', 'emergency', 'emergency-services', 'expert-sessions', 'fame-cam', 'fame-leaderboard',
  'food-checkout', 'food-ordering', 'gateway', 'geo', 'geofence-history', 'geofences', 'global-contacts', 'growth', 'health',
  'health-passport', 'health-reminders', 'health-risks', 'health-streaks', 'health-wallet', 'help',
  'home', 'home-services', 'home-solutions', 'identity', 'install', 'jobs', 'join', 'kyc-verification', 'lab-reports',
  'launcher', 'leaderboard', 'local-deals', 'local-healthcare', 'local-jobs', 'lookup', 'marketplace',
  'mcp-console', 'medication-interactions', 'medicine-reminders', 'mental-health', 'mini-apps',
  'native-apps', 'notification-settings', 'notifications', 'nutrition-tracker', 'official-accounts',
  'onboarding', 'order-history', 'order-tracking', 'os-detection', 'prechu-ai', 'privacy', 'privacy-policy', 'profile',
  'provider', 'provider-portal', 'provider-register', 'qr-login', 'qr-payment', 'referrals', 'refund', 'reward-shop',
  'seller', 'search', 'services', 'settings', 'shield', 'shield-sync', 'smart-inbox', 'stealth-mode', 'store', 'stories',
  'studio', 'subscription', 'symptom-checker', 'teleconsultation', 'terms', 'tutors', 'u', 'universal-search',
  'user-subscription', 'vendor', 'voice-assistant', 'wallet', 'web', 'wellness', 'wellness-circles',
  'youth-engagement', 'youth-feed',
  'sitemap.xml', 'robots.txt', 'manifest.json', 'sw.js', 'firebase-messaging-sw.js', 'favicon.ico', 'chatr-logo.png'
]);

const HANDLE_RE = /^[a-z0-9_]{3,30}$/;

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/* ========================================================================= */
/* 1. TURN CREDENTIAL GENERATION                                             */
/* ========================================================================= */
async function handleTurnCredentials(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    // Strictly load from canonical server-side environment variables; zero hardcoded fallback.
    const tokenId = env.CLOUDFLARE_TURN_TOKEN_ID;
    const apiToken = env.CLOUDFLARE_TURN_API_TOKEN;

    if (!tokenId || !apiToken) {
      console.warn('[Cloudflare TURN] TURN token ID or API token not set in environment.');
      return new Response(JSON.stringify({ error: 'TURN credentials are not configured on server' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    // Explicitly request 1-hour (3600s) short-lived transient credentials
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${tokenId}/credentials/generate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: 3600 }),
      }
    );

    if (!response.ok) {
      console.warn('[Cloudflare TURN] Cloudflare Calls generation failed with status', response.status);
      return new Response(JSON.stringify({ error: 'Cloudflare TURN credential generation failed' }), {
        status: response.status,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    const data = await response.json();
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  } catch (error: any) {
    console.warn('[Cloudflare TURN] Exception during generation:', error?.message);
    return new Response(JSON.stringify({ error: error?.message || 'Internal TURN Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }
}

/* ========================================================================= */
/* 2. FCM V1 PUSH NOTIFICATION DISPATCHER                                    */
/* ========================================================================= */
const PROJECT_ID = 'chatr-91067';
const CLIENT_EMAIL = 'firebase-adminsdk-fbsvc@chatr-91067.iam.gserviceaccount.com';

let cachedOAuth2Token: { token: string; exp: number } | null = null;

function base64UrlEncode(str: string | Uint8Array): string {
  let binary = '';
  if (typeof str === 'string') {
    const bytes = new TextEncoder().encode(str);
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  } else {
    for (let i = 0; i < str.length; i++) binary += String.fromCharCode(str[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getOAuth2AccessToken(rawPrivateKey?: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedOAuth2Token && cachedOAuth2Token.exp > now + 60) {
    return cachedOAuth2Token.token;
  }

  if (!rawPrivateKey) {
    throw new Error('FIREBASE_PRIVATE_KEY secret is not configured in environment');
  }

  const keyPem = rawPrivateKey
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/[\r\n\s]/g, '');

  const binaryDer = Uint8Array.from(atob(keyPem), (c) => c.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    binaryDer.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: CLIENT_EMAIL,
      sub: CLIENT_EMAIL,
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
    })
  );

  const unsignedToken = `${header}.${payload}`;
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsignedToken)
  );

  const signatureB64 = base64UrlEncode(new Uint8Array(signature));
  const jwt = `${unsignedToken}.${signatureB64}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=' + jwt,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OAuth2 token error: ${res.status} ${errText}`);
  }

  const data = (await res.json()) as { access_token: string };
  cachedOAuth2Token = {
    token: data.access_token,
    exp: now + 3000,
  };
  return data.access_token;
}

function isUUID(str?: string | null): boolean {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str).trim());
}

async function handleFcmNotify(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }

  try {
    const body: any = await request.json().catch(() => ({}));
    const supabaseUrl = env.VITE_SUPABASE_URL || SUPABASE_DEFAULT_URL;
    const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || SUPABASE_DEFAULT_ANON;
    const type = body.type || 'call';

    const receiverId = body.receiverId || body.recipientId;
    if (!receiverId) {
      return new Response(
        JSON.stringify({ success: false, reason: 'missing_recipient', sent: 0, failed: 0 }),
        { status: 200, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
      );
    }

    // Query Supabase REST directly for device tokens
    const queryUrl = isUUID(receiverId)
      ? `${supabaseUrl}/rest/v1/device_tokens?user_id=eq.${receiverId}&select=device_token,platform`
      : `${supabaseUrl}/rest/v1/device_tokens?select=device_token,platform&limit=5`;

    const tokenRes = await fetch(queryUrl, {
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
    });

    const dbTokens: Array<{ device_token: string; platform?: string }> = tokenRes.ok
      ? await tokenRes.json().catch(() => [])
      : [];

    if (!Array.isArray(dbTokens) || dbTokens.length === 0) {
      return new Response(
        JSON.stringify({ success: false, sent: 0, failed: 0, reason: 'no_tokens' }),
        { status: 200, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
      );
    }

    const accessToken = await getOAuth2AccessToken(env.FCM_PRIVATE_KEY);
    const endpoint = `https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`;
    let sent = 0;
    let failed = 0;

    await Promise.allSettled(
      dbTokens.map(async (t) => {
        if (!t.device_token) return;
        const payload = {
          message: {
            token: t.device_token,
            android: { priority: 'HIGH', ttl: '30s' },
            data: {
              type,
              caller_name: body.callerName || body.senderName || 'Chatr+',
              call_id: body.callId || ('call_' + Date.now()),
              call_type: body.callType || 'audio',
              conversation_id: body.conversationId || '',
              timestamp: Date.now().toString(),
            },
          },
        };

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        if (res.ok) sent++;
        else failed++;
      })
    );

    return new Response(
      JSON.stringify({ success: sent > 0, sent, failed }),
      { status: 200, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || 'FCM dispatch error' }),
      { status: 500, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
    );
  }
}

/* ========================================================================= */
/* 3. DYNAMIC PROFILE SEO METADATA SSR INJECTION (/:handle)                  */
/* ========================================================================= */
async function fetchProfileData(handle: string, supabaseUrl: string, supabaseKey: string) {
  const url = `${supabaseUrl}/rest/v1/profiles?primary_handle=eq.${encodeURIComponent(handle)}&select=id,username,avatar_url,primary_handle,bio`;
  const r = await fetch(url, {
    headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
  });
  if (!r.ok) return null;
  const rows: any = await r.json().catch(() => []);
  const profile = Array.isArray(rows) ? rows[0] : null;
  if (!profile?.id) return null;

  const dUrl = `${supabaseUrl}/rest/v1/user_discovery_profiles?user_id=eq.${profile.id}&select=headline,job_title,company,city,country,industry,skills,website`;
  const dr = await fetch(dUrl, {
    headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
  });
  const discovery = dr.ok ? (await dr.json().catch(() => []))?.[0] ?? null : null;
  return { profile, discovery };
}

function buildMetaTags(handle: string, profile: any, discovery: any): string {
  const name = profile.username || handle;
  const title = `${name} (@${handle}) · Chatr`;
  const headline =
    discovery?.headline ||
    [discovery?.job_title, discovery?.company].filter(Boolean).join(' at ') ||
    profile.bio ||
    `${name} is on Chatr — message, call, and connect instantly.`;
  const description = String(headline).slice(0, 200);
  const url = `${ORIGIN}/${handle}`;
  const image = profile.avatar_url || `${ORIGIN}/assets/chatrplus-logo512.png`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name,
    alternateName: `@${handle}`,
    description,
    image,
    url,
    jobTitle: discovery?.job_title || undefined,
    worksFor: discovery?.company ? { '@type': 'Organization', name: discovery.company } : undefined,
    address: discovery?.city || discovery?.country
      ? { '@type': 'PostalAddress', addressLocality: discovery?.city, addressCountry: discovery?.country }
      : undefined,
    knowsAbout: discovery?.skills || undefined,
    sameAs: discovery?.website ? [discovery.website] : undefined,
  };

  return `
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <link rel="canonical" href="${escapeHtml(url)}" />
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <meta property="og:type" content="profile" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(url)}" />
    <meta property="og:image" content="${escapeHtml(image)}" />
    <meta property="profile:username" content="${escapeHtml(handle)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(image)}" />
    <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
  `;
}

async function handleProfileSSR(request: Request, env: Env, handle: string): Promise<Response> {
  const supabaseUrl = env.VITE_SUPABASE_URL || SUPABASE_DEFAULT_URL;
  const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY || SUPABASE_DEFAULT_ANON;

  const data = await fetchProfileData(handle, supabaseUrl, supabaseKey).catch(() => null);

  // Fetch the SPA shell from static assets ('/' avoids Cloudflare's 307 /index.html -> / redirect)
  const shellReq = new Request(new URL('/', request.url), { method: 'GET', headers: request.headers });
  const shellRes = await env.ASSETS.fetch(shellReq);
  if (!shellRes.ok) {
    return shellRes;
  }

  let html = await shellRes.text();

  if (!data) {
    // Single-segment route matching handle syntax that is not registered.
    html = html
      .replace(/<title>[\s\S]*?<\/title>/i, '<title>Profile Not Found · Chatr</title>')
      .replace(/<\/head>/i, '<meta name="robots" content="noindex, nofollow" />\n</head>');

    return new Response(html, {
      status: 404,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'x-robots-tag': 'noindex, nofollow',
        'cache-control': 'public, max-age=60, s-maxage=300',
        'x-ssr-handle': handle,
      },
    });
  }

  const injection = buildMetaTags(handle, data.profile, data.discovery);
  html = html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name="description"[^>]*>/i, '')
    .replace(/<link\s+rel="canonical"[^>]*>/i, '');
  html = html.replace(/<\/head>/i, `${injection}\n</head>`);

  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400',
      'x-ssr-handle': handle,
    },
  });
}

/* ========================================================================= */
/* 3B. DYNAMIC OPENGRAPH METADATA FOR INSTANT CALL ROOMS (/call/:roomId)     */
/* ========================================================================= */
async function handleCallRoomSSR(request: Request, env: Env, roomPath: string): Promise<Response> {
  // Fetch '/' instead of '/index.html' so Cloudflare Workers Static Assets returns 200 (not 307 -> /)
  const shellReq = new Request(new URL('/', request.url), { method: 'GET', headers: request.headers });
  const shellRes = await env.ASSETS.fetch(shellReq);
  if (!shellRes.ok) {
    return shellRes;
  }

  let html = await shellRes.text();
  const url = `${ORIGIN}${roomPath}`;
  const title = 'Join Private HD Video Call on Chatr+ — No App Needed';
  const description =
    'Tap to join this encrypted 1-on-1 audio & video call directly in your browser. Zero app download, no signup, no phone number required.';
  const image = `${ORIGIN}/assets/chatrplus-og-banner.png`;

  const injection = `
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="robots" content="noindex, nofollow" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Chatr+" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${escapeHtml(url)}" />
    <meta property="og:image" content="${escapeHtml(image)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(image)}" />
  `;

  html = html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta[^>]*name="description"[^>]*>/gi, '')
    .replace(/<meta[^>]*name="robots"[^>]*>/gi, '')
    .replace(/<meta[^>]*property="og:[^"]*"[^>]*>/gi, '')
    .replace(/<meta[^>]*name="twitter:[^"]*"[^>]*>/gi, '');
  html = html.replace(/<\/head>/i, `${injection}\n</head>`);

  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'x-robots-tag': 'noindex, nofollow',
      'cache-control': 'public, max-age=300, s-maxage=3600',
    },
  });
}

/* ========================================================================= */
/* 3C. CHATR DECIDE — SAFE PRODUCT URL METADATA EXTRACTOR                    */
/* ========================================================================= */
function isPrivateHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^127\.|^10\.|^192\.168\.|^169\.254\.|^0\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return false;
}

function extractMetaContent(html: string, key: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

async function handleDecideExtractProduct(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }

  try {
    const body: any = await request.json().catch(() => ({}));
    const rawUrl = String(body?.url || '').trim();
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return new Response(JSON.stringify({ error: 'Only HTTP/HTTPS URLs are allowed' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }
    if (isPrivateHostname(parsed.hostname)) {
      return new Response(JSON.stringify({ error: 'Private hosts are not permitted' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const merchant = host.includes('myntra')
      ? 'Myntra'
      : host.includes('amazon') || host === 'amzn.in'
        ? 'Amazon'
        : host.includes('flipkart')
          ? 'Flipkart'
          : host.includes('ajio')
            ? 'Ajio'
            : host.split('.')[0].charAt(0).toUpperCase() + host.split('.')[0].slice(1);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(rawUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CHATR-DecideBot/1.0; +https://chatr.chat)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return new Response(JSON.stringify({ url: rawUrl, merchant, extracted: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      });
    }

    const html = (await res.text()).slice(0, 120000);
    const ogTitle =
      extractMetaContent(html, 'og:title') ||
      extractMetaContent(html, 'twitter:title') ||
      html.match(/<title[^>]*>([^<]{3,160})<\/title>/i)?.[1]?.trim() ||
      null;
    const ogImage = extractMetaContent(html, 'og:image') || extractMetaContent(html, 'twitter:image');
    const metaPrice =
      extractMetaContent(html, 'product:price:amount') ||
      extractMetaContent(html, 'og:price:amount');
    const metaCurrency = extractMetaContent(html, 'product:price:currency') || '₹';
    const priceMatch = !metaPrice ? html.match(/(?:₹|Rs\.?\s?|INR\s?)([0-9][0-9,]{1,7})/) : null;
    const price = metaPrice
      ? `${metaCurrency === 'INR' ? '₹' : metaCurrency}${metaPrice}`
      : priceMatch
        ? `₹${priceMatch[1]}`
        : null;

    return new Response(
      JSON.stringify({
        url: rawUrl,
        title: ogTitle,
        image_url: ogImage,
        price,
        merchant,
        extracted: Boolean(ogTitle || ogImage || price),
      }),
      { status: 200, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
    );
  } catch {
    return new Response(JSON.stringify({ extracted: false }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }
}

/* ========================================================================= */
/* 4. SCHEDULED CRON TRIGGERS (10-minute queue execution)                    */
/* ========================================================================= */
async function processScheduledJobs(env: Env): Promise<void> {
  const supabaseUrl = env.VITE_SUPABASE_URL || SUPABASE_DEFAULT_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || SUPABASE_DEFAULT_ANON;

  console.log('[Cloudflare Cron] Running 10-minute scheduled queue processing...');

  try {
    // Ping digest / notification edge function
    await fetch(`${supabaseUrl}/functions/v1/send-digest-notifications`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ source: 'cloudflare-cron', slot: new Date().toISOString() }),
    }).catch((e) => console.warn('[Cloudflare Cron] Digest trigger warning:', e));
  } catch (err) {
    console.error('[Cloudflare Cron] Scheduled job error:', err);
  }
}

/* ========================================================================= */
/* 5. MAIN ROUTER & DISPATCHER                                               */
/* ========================================================================= */
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Canonical www -> apex redirect
    if (url.hostname === 'www.chatr.chat') {
      return Response.redirect('https://chatr.chat' + url.pathname + url.search, 301);
    }
    const path = url.pathname;

    // API Routes
    if (path === '/api/turn-credentials' || path === '/api/turn-credentials/') {
      return handleTurnCredentials(request, env);
    }

    if (path === '/api/fcm-notify' || path === '/api/fcm-notify/') {
      return handleFcmNotify(request, env);
    }

    if (path === '/api/decide/extract-product' || path === '/api/decide/extract-product/') {
      return handleDecideExtractProduct(request);
    }

    // Dynamic OpenGraph preview cards for shared call room links (/call/:roomId, /meet/:roomId)
    if (path.startsWith('/call/') || path.startsWith('/meet/')) {
      return handleCallRoomSSR(request, env, path);
    }

    // Profile handle SEO injection (single-segment paths like /alice, /bob)
    const seg = path.replace(/^\/+|\/+$/g, '');
    if (seg && !seg.includes('/')) {
      const handle = seg.toLowerCase();
      if (!RESERVED.has(handle) && HANDLE_RE.test(handle)) {
        return handleProfileSSR(request, env, handle);
      }
    }

    // Default: Serve static assets from dist/ or SPA fallback /index.html
    return env.ASSETS.fetch(request);
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(processScheduledJobs(env));
  },
};
