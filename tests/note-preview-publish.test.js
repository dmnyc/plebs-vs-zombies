import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { nip19 } from 'nostr-tools';
import NotePreview from '../src/components/NotePreview.vue';
import NoteReviewModal from '../src/components/NoteReviewModal.vue';
import ZombiePurgeCelebration from '../src/components/ZombiePurgeCelebration.vue';
import ScoutModeView from '../src/views/ScoutModeView.vue';
import nostrService from '../src/services/nostrService.js';

const DEV_NPUB = 'npub1pvz2c9z4pau26xdwfya24d0qhn6ne8zp9vwjuyxw629wkj9vh5lsrrsd4h';
const TARGET_PUBKEY = '11'.repeat(32);
const TARGET_NPUB = nip19.npubEncode(TARGET_PUBKEY);
const AUTHOR_PUBKEY = '22'.repeat(32);
const EVENT_ID = 'aa'.repeat(32);

async function renderComponent(component, props = {}, mutateInstance = null) {
  const ssrCtx = {};
  const targetComponent = mutateInstance
    ? {
        ...component,
        data() {
          const base = component.data ? component.data.call(this) : {};
          return { ...base, ...mutateInstance };
        },
      }
    : component;
  const app = createSSRApp({
    render() {
      return h(targetComponent, props);
    },
  });
  const html = await renderToString(app, ssrCtx);
  const teleported = ssrCtx.teleports ? Object.values(ssrCtx.teleports).join('') : '';
  return html + teleported;
}

describe('NotePreview', () => {
  it('renders Nostr-client style preview and only shows chips for non-inline hashtags', async () => {
    const { data: devPubkey } = nip19.decode(DEV_NPUB);
    const html = await renderComponent(NotePreview, {
      content: `I just purged 5 Nostr zombies using #PlebsVsZombies!\n\nFollow nostr:${DEV_NPUB}\nhttps://plebsvszombies.cc`,
      tags: [
        ['client', 'Plebs vs. Zombies'],
        ['p', devPubkey, '', 'plebsvszombies'],
        ['t', 'PlebsVsZombies'],
        ['t', 'ZombieCheck'],
      ],
      mentionNames: { [DEV_NPUB]: 'plebsvszombies' },
      authorName: 'Alice',
      authorPicture: '',
      previewImageUrl: 'https://blossom.example/card.png',
      footnote: 'Card uploads to Blossom when you post.',
    });

    expect(html).toContain('Alice');
    expect(html).toContain('now · via Plebs vs. Zombies');
    expect(html).toContain('@plebsvszombies');
    expect(html).toContain('#PlebsVsZombies');
    expect(html).not.toContain('rounded-full bg-zombie-green/15 text-xs font-semibold text-zombie-green">#PlebsVsZombies');
    expect(html).toContain('rounded-full bg-zombie-green/15 text-xs font-semibold text-zombie-green">#ZombieCheck');
    expect(html).toContain('https://plebsvszombies.cc');
    expect(html).toContain('https://blossom.example/card.png');
    expect(html).toContain('Notifies anyone mentioned.');
    expect(html).toContain('Card uploads to Blossom when you post.');
  });
});

describe('NoteReviewModal', () => {
  it('renders NotePreview inside the single-step review modal for ZombieCheck', async () => {
    const html = await renderComponent(NoteReviewModal, {
      show: true,
      content: `Check nostr:${TARGET_NPUB}`,
      tags: [
        ['p', TARGET_PUBKEY],
        ['t', 'ZombieCheck'],
        ['client', 'Plebs vs. Zombies'],
      ],
      mentionNames: { [TARGET_NPUB]: 'Bob' },
      authorName: 'Alice',
    });

    expect(html).toContain('Nothing posts until you confirm.');
    expect(html).toContain('@Bob');
    expect(html).toContain('#ZombieCheck');
    expect(html).toContain('Post to Nostr');
    expect(html).toContain('Notifies anyone mentioned.');
  });
});

describe('Single-step publishing in ZombiePurgeCelebration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses NotePreview inline without a secondary NoteReviewModal, ConfirmModal, or extra hashtag pills', async () => {
    expect(ZombiePurgeCelebration.components).toHaveProperty('NotePreview');
    expect(ZombiePurgeCelebration.components).not.toHaveProperty('NoteReviewModal');
    expect(ZombiePurgeCelebration.components).not.toHaveProperty('ConfirmModal');

    const html = await renderComponent(ZombiePurgeCelebration, {
      purgeResult: { removedCount: 7, remainingCount: 93 },
      zombieScore: 12,
      purgeStats: { burned: 1, ancient: 2, rotting: 2, fresh: 2 },
    });

    expect(html).toContain('now · via Plebs vs. Zombies');
    expect(html).toContain('@plebsvszombies');
    expect(html).toContain('#PlebsVsZombies');
    expect(html).not.toContain('#nostr');
    expect(html).not.toContain('#zombiehunting');
    expect(html).not.toContain('rounded-full bg-zombie-green/15');
    expect(html).not.toContain('Notifies anyone mentioned.');
    expect(html).toContain('Post to Nostr');
    expect(html).not.toContain('Nothing posts until you confirm.');
  });

  it('publishes directly on postToNostr and encodes postedNevent with nip19', async () => {
    vi.spyOn(nostrService, 'isSigningReady').mockReturnValue(true);
    vi.spyOn(nostrService, 'signEventWithCurrentMethod').mockResolvedValue({
      id: EVENT_ID,
      pubkey: AUTHOR_PUBKEY,
      kind: 1,
      created_at: 1_700_000_000,
      tags: [],
      content: 'test',
      sig: 'ff'.repeat(64),
    });
    vi.spyOn(nostrService, 'initialize').mockResolvedValue();
    nostrService.userRelayList = { write: ['wss://relay.damus.io'] };
    vi.spyOn(nostrService, 'publishEventToRelays').mockResolvedValue({
      successful: 3,
      accepted: ['wss://relay.damus.io', 'wss://nos.lol'],
    });

    const ctx = {
      ...ZombiePurgeCelebration.data(),
      purgeResult: { removedCount: 4, remainingCount: 40 },
      zombieScore: 10,
      purgeStats: { burned: 0, ancient: 1, rotting: 1, fresh: 2 },
      isNuclearPurge: false,
    };
    ctx.noteTags = ZombiePurgeCelebration.computed.noteTags.call(ctx);
    ctx.shareMessage = 'Victory test note';

    await ZombiePurgeCelebration.methods.postToNostr.call(ctx);

    expect(ctx.posted).toBe(true);
    expect(ctx.posting).toBe(false);
    expect(ctx.postError).toBe('');
    expect(ctx.postedRelayCount).toBe(3);
    expect(ctx.postedNevent).toMatch(/^nevent1/);

    const html = await renderComponent(
      ZombiePurgeCelebration,
      {
        purgeResult: { removedCount: 4, remainingCount: 40 },
        zombieScore: 10,
        purgeStats: { burned: 0, ancient: 1, rotting: 1, fresh: 2 },
      },
      {
        posted: true,
        postedRelayCount: 3,
        postedNevent: ctx.postedNevent,
      },
    );

    expect(html).toContain('Posted to 3 relays!');
    expect(html).toContain(`https://primal.net/e/${ctx.postedNevent}`);
    expect(html).toContain(`https://jumble.social/notes/${ctx.postedNevent}`);
    expect(html).toContain(`https://iris.to/${ctx.postedNevent}`);
  });
});

describe('Single-step publishing in ScoutModeView', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const scoutTarget = {
    npub: TARGET_NPUB,
    pubkey: TARGET_PUBKEY,
    name: 'satoshi',
    display_name: 'Satoshi',
  };

  const scoutResults = {
    totalFollows: 100,
    activeFollows: 70,
    totalZombies: 30,
    zombieScore: 30,
    breakdown: { fresh: 10, rotting: 10, ancient: 8, burned: 2 },
    analysisResults: { fresh: [], rotting: [], ancient: [], burned: [] },
  };

  it('uses NotePreview inline without NoteReviewModal or a post-success popup modal', async () => {
    expect(ScoutModeView.components).toHaveProperty('NotePreview');
    expect(ScoutModeView.components).not.toHaveProperty('NoteReviewModal');

    const html = await renderComponent(
      ScoutModeView,
      { scoutTarget, isLoggedIn: true },
      { scoutComplete: true, scoutResults },
    );

    expect(html).toContain('now · via Plebs vs. Zombies');
    expect(html).toContain('@satoshi');
    expect(html).toContain('@plebsvszombies');
    expect(html).toContain('#PlebsVsZombies');
    expect(html).toContain('Post to Nostr');
    expect(html).not.toContain('Nothing posts until you confirm.');
    expect(html).not.toContain('Scout Report Posted!');
  });

  it('publishes directly on postToNostr and renders relay count + client links inline', async () => {
    vi.spyOn(nostrService, 'isSigningReady').mockReturnValue(true);
    vi.spyOn(nostrService, 'signEventWithCurrentMethod').mockResolvedValue({
      id: EVENT_ID,
      pubkey: AUTHOR_PUBKEY,
      kind: 1,
      created_at: 1_700_000_000,
      tags: [],
      content: 'scout test',
      sig: 'ff'.repeat(64),
    });
    nostrService.isConnected = true;
    vi.spyOn(nostrService, 'getPublishRelays').mockReturnValue(['wss://relay.damus.io']);
    vi.spyOn(nostrService, 'publishEventToRelays').mockResolvedValue({
      successful: 2,
      accepted: ['wss://relay.damus.io'],
    });

    const ctx = {
      ...ScoutModeView.data(),
      isLoggedIn: true,
      scoutTarget,
      scoutResults,
    };
    ctx.scoutNoteTags = ScoutModeView.computed.scoutNoteTags.call(ctx);
    ctx.shareMessage = 'Scout test note';

    await ScoutModeView.methods.postToNostr.call(ctx);

    expect(ctx.posted).toBe(true);
    expect(ctx.posting).toBe(false);
    expect(ctx.postError).toBe('');
    expect(ctx.postedRelayCount).toBe(2);
    expect(ctx.postedNevent).toMatch(/^nevent1/);

    const html = await renderComponent(
      ScoutModeView,
      { scoutTarget, isLoggedIn: true },
      {
        scoutComplete: true,
        scoutResults,
        posted: true,
        postedRelayCount: 2,
        postedNevent: ctx.postedNevent,
      },
    );

    expect(html).toContain('Posted to 2 relays!');
    expect(html).toContain(`https://primal.net/e/${ctx.postedNevent}`);
    expect(html).toContain(`https://jumble.social/notes/${ctx.postedNevent}`);
    expect(html).toContain(`https://iris.to/${ctx.postedNevent}`);
  });
});
