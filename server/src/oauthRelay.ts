/**
 * Stateless, zero-secret OAuth Redirect Relay for autonomous local-first nodes.
 *
 * Allows any self-hosted node (running on localhost, LAN IP, Tailscale IP, or custom host)
 * to register ONE fixed public HTTPS Redirect URI on Google / Meta / TikTok / X / Reddit / Pinterest:
 *   https://agentmine.org/oauth/relay/<platform>
 *
 * Security properties:
 * - Zero secrets: client_secret, access_token, and refresh_token NEVER touch this relay.
 * - Strict open-redirect guard: only redirects to exact `/api/oauth/callback/<platform>` paths
 *   on http:// or https:// origins matching the `:platform` route segment.
 * - Preserves only OAuth callback parameters (`code`, `state`, `error`, `error_description`, `scope`).
 */

const RELAY_PREFIX = 'amrelay1.';
const PLATFORM_SLUG_RE = /^[a-z0-9_-]{2,40}$/i;

export interface RelayResolution {
  ok: true;
  location: string;
  targetOrigin: string;
  platform: string;
}

export interface RelayError {
  ok: false;
  status: number;
  title: string;
  message: string;
}

function decodeBase64UrlUtf8(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function resolveOAuthRelayRedirect(platform: string, searchParams: URLSearchParams): RelayResolution | RelayError {
  if (!PLATFORM_SLUG_RE.test(platform)) {
    return {
      ok: false,
      status: 400,
      title: 'Invalid OAuth platform',
      message: 'The OAuth platform segment in the relay URL is invalid.',
    };
  }

  const rawState = (searchParams.get('state') || '').trim();
  if (!rawState.startsWith(RELAY_PREFIX)) {
    const providerErr = searchParams.get('error_description') || searchParams.get('error');
    return {
      ok: false,
      status: 400,
      title: providerErr ? 'OAuth authorization cancelled' : 'Invalid OAuth relay state',
      message: providerErr
        ? `The provider returned an error: ${providerErr}. You can close this tab and try again from your app.`
        : 'Missing or invalid AgentMine relay envelope (`amrelay1.`). Start the connection from your autonomous app.',
    };
  }

  let payload: { r?: unknown; s?: unknown };
  try {
    const encoded = rawState.slice(RELAY_PREFIX.length);
    payload = JSON.parse(decodeBase64UrlUtf8(encoded)) as { r?: unknown; s?: unknown };
  } catch {
    return {
      ok: false,
      status: 400,
      title: 'Malformed OAuth relay state',
      message: 'Could not decode the return destination from the OAuth state parameter.',
    };
  }

  const rawReturnUrl = typeof payload?.r === 'string' ? payload.r.trim() : '';
  const innerState = typeof payload?.s === 'string' ? payload.s.trim() : '';
  if (!rawReturnUrl || innerState.length < 8 || innerState.length > 256) {
    return {
      ok: false,
      status: 400,
      title: 'Invalid OAuth relay payload',
      message: 'The return URL or inner state nonce is missing or out of bounds.',
    };
  }

  let target: URL;
  try {
    target = new URL(rawReturnUrl);
  } catch {
    return {
      ok: false,
      status: 400,
      title: 'Invalid return URL',
      message: 'The node return URL could not be parsed.',
    };
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return {
      ok: false,
      status: 400,
      title: 'Unsupported protocol',
      message: 'Only http:// and https:// node callbacks are permitted.',
    };
  }

  const expectedPath = `/api/oauth/callback/${platform}`;
  if (target.pathname !== expectedPath) {
    return {
      ok: false,
      status: 400,
      title: 'Blocked redirect path',
      message: `For security, this relay only forwards to ${expectedPath}.`,
    };
  }

  // Build clean callback URL carrying only standard OAuth response params
  const dest = new URL(`${target.origin}${expectedPath}`);
  dest.searchParams.set('state', innerState);

  const forwardKeys = ['code', 'error', 'error_description', 'scope'];
  for (const key of forwardKeys) {
    const val = searchParams.get(key);
    if (val !== null && val !== '') {
      dest.searchParams.set(key, val);
    }
  }

  return {
    ok: true,
    location: dest.toString(),
    targetOrigin: target.origin,
    platform,
  };
}

export function renderOAuthRelayErrorHtml(title: string, message: string): string {
  const esc = (s: string) =>
    s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(title)} — AgentMine OAuth Relay</title>
  <style>
    body { margin:0; font-family: system-ui, -apple-system, sans-serif; background:#090b10; color:#f3f4f6; display:grid; place-items:center; min-height:100vh; padding:20px; }
    .card { max-width:460px; width:100%; background:#111520; border:1px solid rgba(255,255,255,0.12); border-radius:14px; padding:24px; }
    h1 { margin:0 0 8px; font-size:18px; color:#fcd34d; }
    p { margin:0; font-size:14px; line-height:1.5; color:#cbd5e1; }
    .foot { margin-top:16px; font-size:12px; color:#64748b; }
  </style>
</head>
<body>
  <div class="card">
    <h1>⚡ ${esc(title)}</h1>
    <p>${esc(message)}</p>
    <div class="foot">AgentMine Stateless OAuth Relay · Zero secrets stored</div>
  </div>
</body>
</html>`;
}
