// Detects the runtime browser and NIP-07 signer context so the login flow,
// status badges, and error messages match what the user is actually running
// (e.g. Amethyst's built-in NIP-07 bridge vs. a desktop browser extension vs.
// a regular mobile browser).

const KNOWN_CLIENTS = [
  { pattern: /\bamethyst\b/i, name: 'Amethyst' },
  { pattern: /\bprimal\b/i, name: 'Primal' },
  { pattern: /\bdamus\b/i, name: 'Damus' },
  { pattern: /\bnostur\b/i, name: 'Nostur' },
  { pattern: /\byakihonne\b/i, name: 'YakiHonne' },
  { pattern: /\bnostore\b/i, name: 'Nostore' },
  { pattern: /\bcoracle\b/i, name: 'Coracle' },
  { pattern: /\bfreefrom\b/i, name: 'FreeFrom' },
  { pattern: /\bspring\b/i, name: 'Spring' },
];

export function detectSignerEnvironment(
  win = typeof window !== 'undefined' ? window : undefined,
  nav = typeof navigator !== 'undefined' ? navigator : undefined,
) {
  const ua = String(nav?.userAgent || '');
  const hasNip07 = Boolean(win && typeof win.nostr !== 'undefined' && win.nostr !== null);

  // Amethyst's in-app browser injects window.__amethystBrowserExtras = true
  // alongside window.__nappletNip07 / __nappletDirectBridge at document start.
  const isAmethyst = Boolean(win?.__amethystBrowserExtras) || /\bamethyst\b/i.test(ua);
  const isNappletHost = Boolean(
    win?.__nappletNip07 ||
    win?.__nappletDirectBridge ||
    win?.__nappletShimInstalled ||
    win?.napplet,
  );

  let clientName = isAmethyst ? 'Amethyst' : null;
  if (!clientName) {
    for (const entry of KNOWN_CLIENTS) {
      if (entry.pattern.test(ua)) {
        clientName = entry.name;
        break;
      }
    }
  }

  const isAndroidWebView = /Android/i.test(ua) && (/;\s*wv\)/i.test(ua) || /\bVersion\/\d+\.\d+\s+Chrome\//i.test(ua));
  const isIosWebView = /(iPhone|iPod|iPad)/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua);
  const isWebView = isAmethyst || isNappletHost || isAndroidWebView || isIosWebView;

  const coarsePointer = Boolean(
    win?.matchMedia?.('(pointer: coarse)')?.matches && (win?.innerWidth ?? 9999) < 900,
  );
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || coarsePointer;

  // Treat any known Nostr client host, NIP-5D napplet host, WebView, or mobile
  // browser with an injected window.nostr as an in-client signer environment.
  const isInClientBrowser = Boolean(
    isAmethyst || isNappletHost || clientName || isWebView || (isMobile && hasNip07),
  );

  let nip07Title;
  if (isInClientBrowser && hasNip07) {
    nip07Title = clientName ? `Sign in with ${clientName}` : 'Built-in Nostr Signer';
  } else if (isInClientBrowser) {
    nip07Title = clientName ? `${clientName} Signer` : 'Built-in Nostr Signer';
  } else if (isMobile) {
    nip07Title = 'Built-in / Browser Signer';
  } else {
    nip07Title = 'Browser Extension';
  }

  const nip07ShortLabel = isInClientBrowser
    ? (clientName ? `${clientName} Signer` : 'Built-in Signer')
    : 'Browser Extension';

  let nip07Subtitle;
  if (isInClientBrowser && hasNip07) {
    nip07Subtitle = clientName
      ? `Uses ${clientName}'s built-in Nostr signer — tap to approve and connect`
      : "Uses this app's built-in NIP-07 signer — one tap to connect";
  } else if (hasNip07) {
    nip07Subtitle = 'One click to connect';
  } else if (isMobile) {
    nip07Subtitle = 'Open in Amethyst or another NIP-07 client browser for one-tap sign-in';
  } else {
    nip07Subtitle = 'Sidecar, Alby, or any NIP-07 extension';
  }

  const nip07ConnectingText = isInClientBrowser
    ? (clientName ? `Approve the sign-in prompt in ${clientName}…` : 'Approve the sign-in prompt in your app…')
    : 'Approve the request in your extension…';

  const nip07Badge = isInClientBrowser ? 'ready' : 'detected';

  const signerNoun = isInClientBrowser
    ? (clientName ? `${clientName}'s signer` : 'your built-in Nostr signer')
    : 'your Nostr extension';

  let loginSubtitle;
  if (isInClientBrowser && hasNip07) {
    loginSubtitle = clientName
      ? `Sign in directly with ${clientName}'s built-in Nostr signer.`
      : "Sign in directly with this app's built-in Nostr signer.";
  } else if (isMobile && !hasNip07) {
    loginSubtitle = 'Connect with a remote signer app, or open this page in a Nostr client browser like Amethyst.';
  } else {
    loginSubtitle = 'Connect with a browser extension or remote signer to get started.';
  }

  return {
    hasNip07,
    isAmethyst,
    isNappletHost,
    isWebView,
    isMobile,
    isInClientBrowser,
    clientName,
    nip07Title,
    nip07ShortLabel,
    nip07Subtitle,
    nip07ConnectingText,
    nip07Badge,
    signerNoun,
    loginSubtitle,
    preferRemoteSigner: Boolean(isMobile && !hasNip07),
    collapseAlternativeSigners: Boolean(isInClientBrowser && hasNip07),
  };
}

export function getSignerDisplayLabel(signingMethod, env = detectSignerEnvironment()) {
  if (signingMethod === 'nip07') return env.nip07ShortLabel;
  if (signingMethod === 'nip46') return 'Remote Signer';
  if (signingMethod === 'nsec') return 'Private Key';
  return '';
}
