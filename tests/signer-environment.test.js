import { describe, it, expect } from 'vitest';
import {
  detectSignerEnvironment,
  getSignerDisplayLabel,
} from '../src/utils/signerEnvironment.js';

describe('detectSignerEnvironment', () => {
  it('identifies Amethyst in-app browser via __amethystBrowserExtras and __nappletNip07', () => {
    const win = {
      __amethystBrowserExtras: true,
      __nappletDirectBridge: true,
      __nappletNip07: true,
      nostr: { getPublicKey: () => Promise.resolve('abc') },
    };
    const nav = {
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; SM-A546U Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36',
    };

    const env = detectSignerEnvironment(win, nav);
    expect(env.hasNip07).toBe(true);
    expect(env.isAmethyst).toBe(true);
    expect(env.isNappletHost).toBe(true);
    expect(env.isInClientBrowser).toBe(true);
    expect(env.clientName).toBe('Amethyst');
    expect(env.nip07Title).toBe('Sign in with Amethyst');
    expect(env.nip07ShortLabel).toBe('Amethyst Signer');
    expect(env.nip07Badge).toBe('ready');
    expect(env.collapseAlternativeSigners).toBe(true);
    expect(env.preferRemoteSigner).toBe(false);
    expect(getSignerDisplayLabel('nip07', env)).toBe('Amethyst Signer');
  });

  it('identifies generic NIP-5D napplet host without claiming Amethyst', () => {
    const win = {
      __nappletNip07: true,
      nostr: { getPublicKey: () => Promise.resolve('abc') },
    };
    const nav = {
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
    };

    const env = detectSignerEnvironment(win, nav);
    expect(env.hasNip07).toBe(true);
    expect(env.isAmethyst).toBe(false);
    expect(env.isNappletHost).toBe(true);
    expect(env.isInClientBrowser).toBe(true);
    expect(env.clientName).toBeNull();
    expect(env.nip07Title).toBe('Built-in Nostr Signer');
    expect(env.nip07ShortLabel).toBe('Built-in Signer');
    expect(env.collapseAlternativeSigners).toBe(true);
  });

  it('identifies mobile browser with injected window.nostr as in-client built-in signer', () => {
    const win = {
      nostr: { getPublicKey: () => Promise.resolve('abc') },
    };
    const nav = {
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
    };

    const env = detectSignerEnvironment(win, nav);
    expect(env.hasNip07).toBe(true);
    expect(env.isMobile).toBe(true);
    expect(env.isWebView).toBe(true);
    expect(env.isInClientBrowser).toBe(true);
    expect(env.nip07Title).toBe('Built-in Nostr Signer');
    expect(env.collapseAlternativeSigners).toBe(true);
  });

  it('promotes Remote Signer on mobile browsers without window.nostr', () => {
    const win = {};
    const nav = {
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; SM-A546U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    };

    const env = detectSignerEnvironment(win, nav);
    expect(env.hasNip07).toBe(false);
    expect(env.isMobile).toBe(true);
    expect(env.isInClientBrowser).toBe(false);
    expect(env.preferRemoteSigner).toBe(true);
    expect(env.collapseAlternativeSigners).toBe(false);
    expect(env.nip07Title).toBe('Built-in / Browser Signer');
  });

  it('keeps standard Browser Extension experience on desktop with NIP-07 extension', () => {
    const win = {
      nostr: { getPublicKey: () => Promise.resolve('abc') },
    };
    const nav = {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    };

    const env = detectSignerEnvironment(win, nav);
    expect(env.hasNip07).toBe(true);
    expect(env.isMobile).toBe(false);
    expect(env.isInClientBrowser).toBe(false);
    expect(env.nip07Title).toBe('Browser Extension');
    expect(env.nip07ShortLabel).toBe('Browser Extension');
    expect(env.nip07Badge).toBe('detected');
    expect(env.collapseAlternativeSigners).toBe(false);
    expect(env.preferRemoteSigner).toBe(false);
  });

  it('returns accurate labels for all signing methods', () => {
    const desktopEnv = detectSignerEnvironment({}, { userAgent: 'Chrome/130.0.0.0' });
    expect(getSignerDisplayLabel('nip07', desktopEnv)).toBe('Browser Extension');
    expect(getSignerDisplayLabel('nip46', desktopEnv)).toBe('Remote Signer');
    expect(getSignerDisplayLabel('nsec', desktopEnv)).toBe('Private Key');
    expect(getSignerDisplayLabel('', desktopEnv)).toBe('');
  });
});
