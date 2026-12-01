<template>
  <div class="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-3 sm:p-4" @click.self="$emit('close')">
    <div class="bg-gray-800 border border-gray-600 rounded-lg shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
      <!-- Header -->
      <div class="p-4 sm:p-6 border-b border-gray-700">
        <div class="flex items-center justify-between gap-2">
          <h2 v-if="isNuclearPurge" class="text-xl sm:text-2xl font-bold text-yellow-400 flex items-center gap-2">
            ☢️ NUCLEAR STRIKE COMPLETE! 
          </h2>
          <h2 v-else class="text-xl sm:text-2xl font-bold text-zombie-green flex items-center gap-2">
            🎉 Zombie Purge Complete! 
          </h2>
          <button 
            @click="$emit('close')"
            class="text-gray-400 hover:text-gray-200 text-2xl shrink-0"
          >
            ×
          </button>
        </div>
      </div>

      <!-- Purge Stats -->
      <div class="p-4 sm:p-6 space-y-4">
        <!-- Victory Message -->
        <div class="text-center space-y-2">
          <div v-if="isNuclearPurge" class="text-4xl">☢️</div>
          <div v-else class="text-4xl">🔪🧟‍♂️🧟‍♀️</div>
          
          <h3 v-if="isNuclearPurge" class="text-xl font-bold text-gray-100">
            💀 MAXIMUM CARNAGE ACHIEVED! 💀
          </h3>
          <h3 v-else class="text-xl font-bold text-gray-100">
            Successfully purged {{ totalPurged }} {{ totalPurged === 1 ? 'zombie' : 'zombies' }}!
          </h3>
          
          <p v-if="isNuclearPurge" class="text-yellow-300">
            🚨 Collateral damage assessment: COMPLETE ANNIHILATION 🚨
          </p>
          <p v-else class="text-gray-400">
            Your follow list is now cleaner and more efficient
          </p>
        </div>

        <!-- Detailed Stats -->
        <div class="bg-gray-900 rounded-lg p-4">
          <h4 class="text-lg font-semibold mb-3 text-gray-200">Purge Breakdown:</h4>
          <div class="space-y-2 text-sm">
            <div v-if="purgeStats.burned > 0" class="flex justify-between items-center">
              <span class="text-red-300">🔥 Burned (deleted):</span>
              <span class="font-bold text-lg">{{ purgeStats.burned }}</span>
            </div>
            <div v-if="purgeStats.ancient > 0" class="flex justify-between items-center">
              <span class="text-red-500">💀 Ancient ({{ thresholds.ancient }}+ days):</span>
              <span class="font-bold text-lg">{{ purgeStats.ancient }}</span>
            </div>
            <div v-if="purgeStats.rotting > 0" class="flex justify-between items-center">
              <span class="text-orange-500">🪦 Rotting ({{ thresholds.rotting }}+ days):</span>
              <span class="font-bold text-lg">{{ purgeStats.rotting }}</span>
            </div>
            <div v-if="purgeStats.fresh > 0" class="flex justify-between items-center">
              <span class="text-yellow-400">⚰️ Fresh ({{ thresholds.fresh }}+ days):</span>
              <span class="font-bold text-lg">{{ purgeStats.fresh }}</span>
            </div>
          </div>

          <!-- Zombie Score™ -->
          <div class="mt-4 pt-4 border-t border-gray-700">
            <div class="flex justify-between items-center mb-2">
              <span class="text-gray-300">Zombie Score™:</span>
              <span class="text-lg font-bold text-zombie-green">{{ zombieScore }}%</span>
            </div>
            <!-- Visual Zombie Score™ bar -->
            <div class="flex flex-wrap gap-1">
              <span 
                v-for="(square, index) in scoreBarSquares" 
                :key="index" 
                class="text-sm"
                v-html="square"
              >
              </span>
            </div>
          </div>
        </div>

        <!-- Social Share Message -->
        <div class="bg-gray-900 rounded-lg p-4">
          <div class="text-center mb-3">
            <h4 class="text-lg font-bold text-yellow-400">
              📢 Share Your Victory!
            </h4>
          </div>

          <!-- Generated Message -->
          <div class="bg-gray-800 border border-gray-600 rounded-lg p-3.5 sm:p-4 mb-4">
            <div class="text-sm font-mono leading-relaxed whitespace-pre-wrap break-words overflow-wrap-anywhere" v-html="formattedShareMessage"></div>
          </div>
          
          <!-- Action Buttons -->
          <div class="flex flex-col gap-3">
            <button
              @click="reviewNote"
              :disabled="posting || posted"
              :class="[
                posted ? 'btn-success' : 'btn-nostr post-to-nostr-glow',
                'w-full flex items-center justify-center gap-2 font-bold py-3 px-4 rounded-lg'
              ]"
            >
              <span v-if="posting">⏳</span>
              <span v-else-if="posted">✅</span>
              <span v-else>🚀</span>
              {{ posting ? 'Posting...' : posted ? 'Posted to Nostr!' : 'Post to Nostr' }}
            </button>

          </div>
          
          <p class="text-xs text-gray-500 mt-2 text-center">
            <span v-if="!posted">Posting will create a public note on Nostr using your connected account</span>
            <span v-else>Your victory has been shared!</span>
          </p>

          <!-- View the posted note on Nostr -->
          <div v-if="posted && postedNevent" class="mt-3 pt-3 border-t border-gray-700">
            <div class="text-xs text-gray-400 text-center mb-2">View your post on Nostr:</div>
            <div class="flex flex-wrap items-center justify-center gap-4">
              <a
                v-for="client in nostrClients"
                :key="client.name"
                :href="client.url + postedNevent"
                target="_blank"
                rel="noopener noreferrer"
                class="flex flex-col items-center gap-1 text-gray-400 hover:text-white transition-colors"
                :title="'Open in ' + client.name"
              >
                <img
                  v-if="client.iconOk !== false"
                  :src="client.icon"
                  :alt="client.name"
                  class="w-8 h-8 rounded object-contain"
                  :class="client.iconBg"
                  @error="client.iconOk = false"
                />
                <span
                  v-else
                  class="w-8 h-8 flex items-center justify-center rounded bg-purple-700 text-sm font-bold text-white"
                >{{ client.name[0] }}</span>
                <span class="text-[10px]">{{ client.name }}</span>
              </a>
              <button
                @click="copyEventId"
                class="flex flex-col items-center gap-1 text-gray-400 hover:text-white transition-colors"
                :title="'Copy event ID'"
              >
                <span class="w-8 h-8 flex items-center justify-center rounded bg-gray-700 text-lg">{{ copiedEventId ? '✅' : '🔗' }}</span>
                <span class="text-[10px]">{{ copiedEventId ? 'Copied' : 'Copy ID' }}</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Follow Recommendations -->
        <div class="bg-gradient-to-r from-purple-900 to-blue-900 rounded-lg p-4">
          <h4 class="text-lg font-semibold mb-2 text-gray-200">
            Keep the community growing! 🌱
          </h4>
          <p class="text-sm text-gray-300 mb-3">
            Follow the Plebs vs Zombies updates and join other zombie hunters:
          </p>
          <div class="flex flex-wrap gap-2">
            <a 
              href="https://jumble.social/users/npub1pvz2c9z4pau26xdwfya24d0qhn6ne8zp9vwjuyxw629wkj9vh5lsrrsd4h" 
              target="_blank"
              class="btn-nostr text-xs px-3 py-1 rounded-full inline-flex items-center gap-1"
            >
              Follow on Nostr 🤙
            </a>
            <button 
              @click="showZapModal"
              class="text-xs px-3 py-1 bg-yellow-600 hover:bg-yellow-500 rounded-full transition-colors inline-flex items-center gap-1"
            >
              ⚡ Zap Creator
            </button>
            <button 
              @click="followDeveloper"
              class="text-xs px-3 py-1 bg-gray-600 hover:bg-gray-500 rounded-full transition-colors"
            >
              View on GitHub 🤓
            </button>
          </div>
        </div>
      </div>

      <!-- Footer -->
      <div class="p-4 sm:p-6 border-t border-gray-700 flex flex-wrap justify-between items-center gap-3">
        <div class="text-sm text-gray-400">
          Happy hunting! 🏹
        </div>
        <button 
          @click="$emit('close')"
          class="btn-secondary"
        >
          Close
        </button>
      </div>
    </div>

    <!-- Zap Modal -->
    <div 
      v-if="zapModal.show" 
      class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-3 sm:p-4" 
      @click="closeZapModal"
    >
      <div class="bg-zombie-dark border border-gray-700 rounded-lg p-4 sm:p-6 max-w-md w-full max-h-[90vh] overflow-y-auto" @click.stop>
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-lg font-medium text-yellow-400 flex items-center gap-2">
            ⚡ Zap the Creator
          </h3>
          <button 
            @click="closeZapModal"
            class="text-gray-400 hover:text-gray-200 text-xl"
          >
            ×
          </button>
        </div>
        
        <p class="text-sm text-gray-300 mb-4">
          Support the development of Plebs vs Zombies! Send sats via Lightning Network.
        </p>
        
        <!-- QR Code -->
        <div class="flex justify-center mb-4">
          <div class="bg-white p-3 sm:p-4 rounded-lg">
            <img 
              :src="zapModal.qrCode" 
              alt="Lightning Address QR Code"
              class="w-40 h-40 sm:w-48 sm:h-48"
            />
          </div>
        </div>
        
        <!-- Lightning Address -->
        <div class="space-y-2">
          <div class="text-sm text-gray-400">Lightning Address:</div>
          <div class="flex items-center gap-2">
            <code class="bg-gray-800 px-3 py-2 rounded text-yellow-400 text-xs sm:text-sm flex-grow min-w-0 break-all text-center">
              {{ zapModal.lightningAddress }}
            </code>
            <button 
              @click="copyLightningAddress"
              class="bg-gray-700 hover:bg-gray-600 px-2.5 py-2 rounded shrink-0"
              title="Copy Lightning Address"
            >
              📋
            </button>
          </div>
        </div>
        
        <!-- Action Buttons -->
        <div class="flex flex-col sm:flex-row gap-2.5 sm:gap-3 mt-6">
          <button 
            @click="zapOnNostr"
            class="btn-nostr flex-1 text-sm"
          >
            Zap on Nostr
          </button>
          <button 
            @click="closeZapModal"
            class="flex-1 bg-gray-600 hover:bg-gray-700 text-white px-4 py-2 rounded transition-colors text-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>

    <!-- Status Modal -->
    <ConfirmModal
      :show="statusModal.show"
      :title="statusModal.title"
      :message="statusModal.message"
      :type="statusModal.type"
      confirmText="OK"
      @confirm="closeStatusModal"
      @cancel="closeStatusModal"
    />

    <!-- Mutable-style review gate: the exact victory note, previewed before
         it can be signed or published. -->
    <NoteReviewModal
      :show="noteReview.show"
      :content="shareMessage"
      :tags="noteReview.tags"
      :author-name="noteReviewAuthorName"
      :author-picture="noteReviewAuthorPicture"
      :posting="posting"
      posting-label="Publishing…"
      :error="noteReview.error || ''"
      @back="noteReview.show = false"
      @confirm="confirmNoteReview"
    />
  </div>
</template>

<script>
import nostrService from '../services/nostrService';
import zombieService from '../services/zombieService';
import ConfirmModal from './ConfirmModal.vue';
import NoteReviewModal from './NoteReviewModal.vue';

export default {
  name: 'ZombiePurgeCelebration',
  components: {
    ConfirmModal,
    NoteReviewModal
  },
  props: {
    purgeResult: {
      type: Object,
      required: true
    },
    zombieScore: {
      type: Number,
      required: true
    },
    purgeStats: {
      type: Object,
      required: true,
      default: () => ({
        burned: 0,
        fresh: 0,
        rotting: 0,
        ancient: 0
      })
    },
    isNuclearPurge: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      posting: false,
      posted: false,
      copied: false,
      postedNevent: null,
      copiedEventId: false,
      // Mutable-style review gate: the exact note is previewed and nothing
      // is signed until the user confirms in the modal.
      noteReview: {
        show: false,
        tags: [],
        error: null,
      },
      nostrClients: [
        { name: 'Primal', url: 'https://primal.net/e/', icon: '/clients/primal.png', iconBg: 'bg-white', iconOk: true },
        { name: 'Jumble', url: 'https://jumble.social/notes/', icon: '/clients/jumble.png', iconBg: 'bg-white', iconOk: true },
        { name: 'Iris', url: 'https://iris.to/', icon: '/clients/iris.png', iconBg: 'bg-black', iconOk: true },
      ],
      developerNpub: 'npub1pvz2c9z4pau26xdwfya24d0qhn6ne8zp9vwjuyxw629wkj9vh5lsrrsd4h',
      zapModal: {
        show: false,
        lightningAddress: 'plebsvszombies@rizful.com',
        qrCode: ''
      },
      statusModal: {
        show: false,
        title: '',
        message: '',
        type: 'success'
      }
    };
  },
  computed: {
    noteReviewAuthorName() {
      const p = nostrService.userProfile;
      return p?.display_name || p?.name || 'You';
    },
    noteReviewAuthorPicture() {
      return nostrService.userProfile?.picture || '';
    },
    thresholds() {
      return zombieService.zombieThresholds;
    },
    totalPurged() {
      return this.purgeResult.removedCount || 0;
    },
    breakdownLines() {
      const t = this.thresholds;
      const lines = [];
      if (this.purgeStats.burned > 0) lines.push(`⚫ 🔥 Burned (deleted): ${this.purgeStats.burned}`);
      if (this.purgeStats.ancient > 0) lines.push(`🔴 💀 Ancient (${t.ancient}+ days): ${this.purgeStats.ancient}`);
      if (this.purgeStats.rotting > 0) lines.push(`🟠 🪦 Rotting (${t.rotting}+ days): ${this.purgeStats.rotting}`);
      if (this.purgeStats.fresh > 0) lines.push(`🟡 ⚰️ Fresh (${t.fresh}+ days): ${this.purgeStats.fresh}`);
      return lines;
    },
    breakdownText() {
      if (this.breakdownLines.length === 0) return '';
      return `\n\nPurge Breakdown:\n${this.breakdownLines.join('\n')}`;
    },
    shareMessage() {
      // Simple total count description
      const zombieDescription = this.totalPurged === 1 ? '1 Nostr zombie' : `${this.totalPurged} Nostr zombies`;
      
      // Nuclear purge gets special messaging
      if (this.isNuclearPurge) {
        const nuclearActions = ['nuked', 'obliterated', 'vaporized', 'annihilated'];
        const action = nuclearActions[Math.floor(Math.random() * nuclearActions.length)];
        
        const message = `I just ${action} ${zombieDescription} from orbit using the NUCLEAR OPTION in #PlebsVsZombies! ☢️🧟‍♂️🧟‍♀️

💀 MAXIMUM CARNAGE ACHIEVED! 💀${this.breakdownText}

My Zombie Score™ was ${this.zombieScore}%! What's yours?
${this.scoreBarEmojis.join('')}

Follow nostr:${this.developerNpub} and join the hunt at: 🏹
https://plebsvszombies.cc`;

        return message;
      }

      // Regular purge messaging
      // Fun variation based on number purged with multiple options per tier
      let actionOptions = ['slaughtered'];
      if (this.totalPurged >= 50) actionOptions = ['massacred', 'obliterated', 'annihilated'];
      else if (this.totalPurged >= 20) actionOptions = ['eliminated', 'eradicated', 'demolished'];
      else if (this.totalPurged >= 10) actionOptions = ['purged', 'destroyed', 'terminated'];
      else if (this.totalPurged >= 5) actionOptions = ['hunted down', 'slaughtered'];

      // Randomly select action from the tier
      const action = actionOptions[Math.floor(Math.random() * actionOptions.length)];

      // Randomize weapon side and zombie positions
      const leftWeapons = ['🔪', '🏹', '⚔️'];
      const rightWeapons = ['🗡️', '🪓', '🔨'];
      const zombies = ['🧟‍♂️', '🧟‍♀️'];

      // Randomly choose left or right side
      const useLeftSide = Math.random() < 0.5;
      const weapon = useLeftSide
        ? leftWeapons[Math.floor(Math.random() * leftWeapons.length)]
        : rightWeapons[Math.floor(Math.random() * rightWeapons.length)];

      const zombie1 = zombies[Math.floor(Math.random() * zombies.length)];
      const zombie2 = zombies[Math.floor(Math.random() * zombies.length)];

      const message = useLeftSide
        ? `I just ${action} ${zombieDescription} using #PlebsVsZombies! ${weapon}${zombie1}${zombie2}`
        : `I just ${action} ${zombieDescription} using #PlebsVsZombies! ${zombie1}${zombie2}${weapon}`;

      return `${message}${this.breakdownText}

My Zombie Score™ was ${this.zombieScore}%! What's yours?
${this.scoreBarEmojis.join('')}

Follow nostr:${this.developerNpub} and join the hunt at: 🏹
https://plebsvszombies.cc`;
    },
    formattedShareMessage() {
      // Format the share message for display with styled mentions
      // Replace the full npub with a styled @username for better UX
      return this.shareMessage
        .replace(new RegExp(`nostr:${this.developerNpub}`, 'g'), '<span style="color: #c084fc; font-weight: 500;">@plebsvszombies</span>')
        .replace(/\n/g, '<br>');
    },
    scoreBarSquares() {
      // Create HTML-based colored squares for the UI display
      const squares = [];
      const totalSquares = 14;
      
      if (!this.prePurgeStats) {
        const healthySquares = Math.floor((100 - this.zombieScore) / 100 * totalSquares);
        const zombieSquares = totalSquares - healthySquares;
        
        for (let i = 0; i < healthySquares; i++) squares.push('<span class="inline-block w-3 h-3 rounded-sm" style="background-color: #8e30eb;"></span>');
        for (let i = 0; i < zombieSquares; i++) squares.push('<span class="inline-block w-3 h-3 rounded-sm bg-zombie-green"></span>');
        
        return squares.slice(0, totalSquares);
      }
      
      const totalFollows = this.prePurgeStats.totalFollows;
      const activeCount = this.prePurgeStats.activeCount || (totalFollows - this.prePurgeStats.totalZombies);
      const burnedCount = this.prePurgeStats.burnedCount || 0;
      const freshCount = this.prePurgeStats.freshCount || 0;
      const rottingCount = this.prePurgeStats.rottingCount || 0;
      const ancientCount = this.prePurgeStats.ancientCount || 0;
      
      const activeSquares = Math.round((activeCount / totalFollows) * totalSquares);
      const freshSquares = Math.round((freshCount / totalFollows) * totalSquares);
      const rottingSquares = Math.round((rottingCount / totalFollows) * totalSquares);
      const ancientSquares = Math.round((ancientCount / totalFollows) * totalSquares);
      const burnedSquares = totalSquares - activeSquares - freshSquares - rottingSquares - ancientSquares;

      for (let i = 0; i < activeSquares; i++) squares.push('<span class="inline-block w-3 h-3 rounded-sm" style="background-color: #8e30eb;"></span>');
      for (let i = 0; i < freshSquares; i++) squares.push('<span class="inline-block w-3 h-3 rounded-sm bg-yellow-400"></span>');
      for (let i = 0; i < rottingSquares; i++) squares.push('<span class="inline-block w-3 h-3 rounded-sm bg-orange-500"></span>');
      for (let i = 0; i < ancientSquares; i++) squares.push('<span class="inline-block w-3 h-3 rounded-sm bg-zombie-green"></span>');
      for (let i = 0; i < Math.max(0, burnedSquares); i++) squares.push('<span class="inline-block w-3 h-3 rounded-sm" style="background-color: #92400e;"></span>');

      return squares.slice(0, totalSquares);
    },
    scoreBarEmojis() {
      // Create visual score bar matching the UI display
      const bars = [];
      const totalBars = 14; // Shorter for better mobile display
      
      // Get the pre-purge stats to calculate accurate percentages
      if (!this.prePurgeStats) {
        // Fallback to simple percentage bar if no pre-purge data
        const healthyBars = Math.floor((100 - this.zombieScore) / 100 * totalBars);
        const zombieBars = totalBars - healthyBars;
        
        for (let i = 0; i < healthyBars; i++) bars.push('🟪');
        for (let i = 0; i < zombieBars; i++) bars.push('🟩');
        
        return bars.slice(0, totalBars);
      }
      
      // Calculate actual type percentages from pre-purge data
      const totalFollows = this.prePurgeStats.totalFollows;
      
      // Use the full zombie data counts from pre-purge state
      // This represents the original follow list composition before purging
      const activeCount = this.prePurgeStats.activeCount || (totalFollows - this.prePurgeStats.totalZombies);
      const burnedCount = this.prePurgeStats.burnedCount || 0;
      const freshCount = this.prePurgeStats.freshCount || 0;
      const rottingCount = this.prePurgeStats.rottingCount || 0;
      const ancientCount = this.prePurgeStats.ancientCount || 0;
      
      // Calculate bars for each type proportionally
      const activeBars = Math.round((activeCount / totalFollows) * totalBars);
      const freshBars = Math.round((freshCount / totalFollows) * totalBars);
      const rottingBars = Math.round((rottingCount / totalFollows) * totalBars);
      const ancientBars = Math.round((ancientCount / totalFollows) * totalBars);
      const burnedBars = totalBars - activeBars - freshBars - rottingBars - ancientBars;

      // Add bars in order: active (purple), fresh (yellow), rotting (orange), ancient (red), burned (dark red-brown)
      for (let i = 0; i < activeBars; i++) bars.push('🟪');
      for (let i = 0; i < freshBars; i++) bars.push('🟨');
      for (let i = 0; i < rottingBars; i++) bars.push('🟧');
      for (let i = 0; i < ancientBars; i++) bars.push('🟩');
      for (let i = 0; i < Math.max(0, burnedBars); i++) bars.push('🟫'); // Dark red-brown for burned

      return bars.slice(0, totalBars); // Ensure exact length
    }
  },
  methods: {
    async noteTags() {
      // Tags that ride with the victory note; also summarized in the review
      // step (NoteReviewModal).
      const { nip19 } = await import('nostr-tools');
      const { data: developerPubkey } = nip19.decode(this.developerNpub);
      return [
        ['client', 'Plebs vs. Zombies', '31990:acd7818ead75a59d18a96ed87c8c0db56c98785c7df34eaeb9ab11fc7add70e7:1736530923', 'wss://relay.primal.net'],
        ['p', developerPubkey, '', 'plebsvszombies'],
        ['t', 'PlebsVsZombies'],
        ['t', 'nostr'],
        ['t', 'zombiehunting']
      ];
    },
    reviewNote() {
      // Mutable-style preview step: nothing is signed or published until
      // the user confirms in the modal.
      if (this.posting || this.posted) return;
      this.noteReview = { show: true, tags: [], error: null };
      this.noteTags().then((tags) => {
        this.noteReview.tags = tags;
      }).catch(() => {
        this.noteReview.show = false;
        this.showStatusModal('Error', 'Could not prepare the note. Try again.', 'error');
      });
    },
    async confirmNoteReview() {
      if (!this.noteReview.show || this.noteReview.posting) return;
      this.noteReview.error = null;
      try {
        await this.postToNostr();
        if (this.posted) {
          this.noteReview.show = false;
        } else {
          // postToNostr reported the failure through its status modal
          // (behind this one) — mirror it inline so the modal explains
          // why it is still open.
          this.noteReview.error = 'Posting failed — you can retry, or copy the message to post manually.';
        }
      } catch (_) {
        this.noteReview.error = 'Posting failed — you can retry, or copy the message to post manually.';
      } finally {
        this.noteReview.posting = false;
      }
    },
    async postToNostr() {
      this.posting = true;
      
      try {
        // Ensure signing is ready
        if (!nostrService.isSigningReady()) {
          if (nostrService.signingMethod === 'nip07') {
            await nostrService.connectExtension();
          } else if (!nostrService.isSigningReady()) {
            throw new Error('No signing method available. Please reconnect.');
          }
        }

        // Create note event
        const event = {
          kind: 1, // Note
          created_at: Math.floor(Date.now() / 1000),
          tags: await this.noteTags(),
          content: this.shareMessage
        };

        // Sign and publish the event
        const signedEvent = await nostrService.signEventWithCurrentMethod(event);
        
        // Publish via our service using user's preferred relays
        await nostrService.initialize();
        
        // Ensure user's relay list is loaded for optimal publishing
        if (!nostrService.userRelayList) {
          await nostrService.fetchUserRelayList();
        }
        
        const publishResults = await nostrService.publishEventToRelays(signedEvent);
        
        if (publishResults.successful > 0) {
          this.posted = true;
          // Build an nevent (id + author + relay hints) so the note can be
          // opened in any client. Prefer the relays that actually accepted it
          // (available post publish-reliability fix); fall back to the
          // configured publish relays.
          try {
            const relayHints = (
              publishResults.accepted && publishResults.accepted.length > 0
                ? publishResults.accepted
                : nostrService.getPublishRelays()
            ).slice(0, 3);
            this.postedNevent = nip19.neventEncode({
              id: signedEvent.id,
              author: signedEvent.pubkey,
              relays: relayHints,
            });
          } catch (encodeError) {
            console.warn('Could not build nevent, falling back to note id:', encodeError);
            try {
              this.postedNevent = nip19.noteEncode(signedEvent.id);
            } catch (_) {
              this.postedNevent = null;
            }
          }
          this.showStatusModal('Success!', `🎉 Posted successfully to ${publishResults.successful} relays! Your zombie hunting victory is now public!`, 'success');
        } else {
          throw new Error('Failed to publish to any relays');
        }
        
      } catch (error) {
        console.error('Failed to post to Nostr:', error);
        let errorMessage = 'Failed to post to Nostr: ' + error.message;
        
        if (error.message.includes('rejected')) {
          errorMessage = 'Posting was cancelled. You can still copy the message to post manually.';
        } else if (error.message.includes('timeout')) {
          errorMessage = 'Posting timed out. Please try again or copy the message to post manually.';
        }
        
        this.showStatusModal('Error', errorMessage, 'error');
      } finally {
        this.posting = false;
      }
    },
    
    async copyToClipboard() {
      try {
        await navigator.clipboard.writeText(this.shareMessage);
        this.copied = true;
        
        setTimeout(() => {
          this.copied = false;
        }, 3000);
      } catch (error) {
        console.error('Failed to copy to clipboard:', error);
        // Fallback for older browsers
        const textArea = document.createElement('textarea');
        textArea.value = this.shareMessage;
        document.body.appendChild(textArea);
        textArea.select();
        try {
          document.execCommand('copy');
          this.copied = true;
          setTimeout(() => { this.copied = false; }, 3000);
        } catch (e) {
          this.showStatusModal('Error', 'Unable to copy to clipboard. Please copy the message manually.', 'error');
        }
        document.body.removeChild(textArea);
      }
    },

    async copyEventId() {
      if (!this.postedNevent) return;
      try {
        await navigator.clipboard.writeText(this.postedNevent);
      } catch (error) {
        // Fallback for older browsers
        const textArea = document.createElement('textarea');
        textArea.value = this.postedNevent;
        document.body.appendChild(textArea);
        textArea.select();
        try {
          document.execCommand('copy');
        } catch (e) {
          this.showStatusModal('Error', 'Unable to copy the event ID. Please copy it manually.', 'error');
        }
        document.body.removeChild(textArea);
      }
      this.copiedEventId = true;
      setTimeout(() => { this.copiedEventId = false; }, 2000);
    },

    followDeveloper() {
      // Open GitHub repository in new tab
      const githubUrl = 'https://github.com/dmnyc/plebs-vs-zombies';
      window.open(githubUrl, '_blank');
    },

    showZapModal() {
      // Generate QR code for the Lightning address
      this.generateQRCode();
      this.zapModal.show = true;
    },

    closeZapModal() {
      this.zapModal.show = false;
    },

    generateQRCode() {
      // Generate QR code URL using a QR service
      const lightningAddress = this.zapModal.lightningAddress;
      this.zapModal.qrCode = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent('lightning:' + lightningAddress)}`;
    },

    copyLightningAddress() {
      navigator.clipboard.writeText(this.zapModal.lightningAddress)
        .then(() => {
          // Show brief success feedback
          const button = event.target;
          const originalText = button.innerHTML;
          button.innerHTML = '✅';
          setTimeout(() => {
            button.innerHTML = originalText;
          }, 1500);
        })
        .catch(err => {
          console.error('Failed to copy Lightning address:', err);
        });
    },

    zapOnNostr() {
      const creatorNpub = 'npub1pvz2c9z4pau26xdwfya24d0qhn6ne8zp9vwjuyxw629wkj9vh5lsrrsd4h';
      
      // Use jumble.social consistently
      window.open(`https://jumble.social/users/${creatorNpub}`, '_blank');
    },

    showStatusModal(title, message, type = 'info') {
      this.statusModal.title = title;
      this.statusModal.message = message;
      this.statusModal.type = type;
      this.statusModal.show = true;
    },

    closeStatusModal() {
      this.statusModal.show = false;
    }
  },
  emits: ['close']
};
</script>

<style scoped>
/* Add some celebration animations */
@keyframes bounce {
  0%, 20%, 53%, 80%, 100% {
    transform: translateY(0);
  }
  40%, 43% {
    transform: translateY(-8px);
  }
  70% {
    transform: translateY(-4px);
  }
  90% {
    transform: translateY(-2px);
  }
}

.celebration-emoji {
  animation: bounce 2s infinite;
}

/* Glow effect for Post to Nostr button */
@keyframes glow-pulse {
  0%, 100% {
    box-shadow: 0 0 10px rgba(142, 48, 235, 0.5),
                0 0 20px rgba(142, 48, 235, 0.3),
                0 0 30px rgba(142, 48, 235, 0.2);
  }
  50% {
    box-shadow: 0 0 15px rgba(142, 48, 235, 0.7),
                0 0 30px rgba(142, 48, 235, 0.5),
                0 0 45px rgba(142, 48, 235, 0.3);
  }
}

.post-to-nostr-glow {
  animation: glow-pulse 2s ease-in-out infinite;
  transition: all 0.3s ease;
}

.post-to-nostr-glow:hover {
  animation: glow-pulse 1s ease-in-out infinite;
}
</style>