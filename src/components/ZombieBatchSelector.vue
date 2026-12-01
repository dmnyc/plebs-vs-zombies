<template>
  <div class="card">
    <h3 class="section-title">{{ title }}</h3>
    <div class="zombie-selection-list">
      <div v-if="loading" class="text-center py-4">
        <div class="spinner-md"></div>
        <p class="mt-2 text-gray-400">Loading zombies...</p>
      </div>
      
      <div v-else-if="zombies.length === 0" class="text-center py-4">
        <p class="text-gray-400">No zombies found in this category</p>
        <p class="text-xs text-gray-500 mt-1">They might all have zombie immunity 🛡️</p>
      </div>
      
      <div v-else class="space-y-4">
        <!-- Pagination Controls at Top -->
        <div v-if="availableZombies.length > itemsPerPage" class="space-y-3 p-3 sm:p-4 bg-gray-800 border border-gray-700 rounded-lg">
          <!-- Info Text (Full Width) -->
          <div class="text-xs sm:text-sm text-gray-400 text-center">
            Showing {{ ((currentPage - 1) * itemsPerPage) + 1 }}-{{ Math.min(currentPage * itemsPerPage, availableZombies.length) }} of {{ availableZombies.length }} zombies
          </div>
          
          <!-- Navigation Controls (Centered, Responsive) -->
          <div class="flex items-center justify-center">
            <div class="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              <button 
                @click="currentPage = 1" 
                :disabled="currentPage === 1"
                class="btn-secondary text-sm disabled:opacity-50 px-2.5 sm:px-3 py-2 min-w-[40px] sm:min-w-[44px] flex items-center justify-center"
                title="First page"
              >
                <span class="hidden sm:inline">⇤ First</span>
                <span class="sm:hidden">⇤</span>
              </button>
              <button 
                @click="previousPage" 
                :disabled="currentPage === 1"
                class="btn-secondary text-sm disabled:opacity-50 px-2.5 sm:px-3 py-2 min-w-[40px] sm:min-w-[44px] flex items-center justify-center"
                title="Previous page"
              >
                <span class="hidden sm:inline">← Prev</span>
                <span class="sm:hidden">←</span>
              </button>
              <span class="text-sm text-gray-300 px-3 sm:px-4 py-2 bg-gray-700 rounded whitespace-nowrap min-w-[54px] sm:min-w-[60px] text-center">
                {{ currentPage }}/{{ totalPages }}
              </span>
              <button 
                @click="nextPage" 
                :disabled="currentPage === totalPages"
                class="btn-secondary text-sm disabled:opacity-50 px-2.5 sm:px-3 py-2 min-w-[40px] sm:min-w-[44px] flex items-center justify-center"
                title="Next page"
              >
                <span class="hidden sm:inline">Next →</span>
                <span class="sm:hidden">→</span>
              </button>
              <button 
                @click="currentPage = totalPages" 
                :disabled="currentPage === totalPages"
                class="btn-secondary text-sm disabled:opacity-50 px-2.5 sm:px-3 py-2 min-w-[40px] sm:min-w-[44px] flex items-center justify-center"
                title="Last page"
              >
                <span class="hidden sm:inline">Last ⇥</span>
                <span class="sm:hidden">⇥</span>
              </button>
            </div>
          </div>
        </div>
        
        <!-- Zombie List -->
        <div class="space-y-2">
          <div
            v-for="(zombie, index) in paginatedZombies"
            :key="zombie.pubkey"
            class="p-3 border border-gray-700 rounded-lg hover:bg-gray-800 hover:border-zombie-green/40 transition-all duration-200 animate-fade-up"
            :class="`stagger-${Math.min((index % 10) + 1, 8)}`"
          >
            <!-- Top Row: Profile Picture + Name/Handle + Badge -->
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center min-w-0 flex-grow">
                <!-- Profile Picture -->
                <img 
                  :src="zombie.profile?.picture || '/default-avatar.svg'" 
                  :alt="getDisplayName(zombie)"
                  class="w-10 h-10 rounded-full mr-3 border-2 border-gray-600 flex-shrink-0 bg-gray-700"
                  @error="$event.target.src = '/default-avatar.svg'"
                />
                
                <div class="min-w-0">
                  <!-- Display Name -->
                  <div class="font-medium text-gray-100 truncate">
                    {{ getDisplayName(zombie) }}
                  </div>
                  <!-- Username -->
                  <div class="text-sm text-gray-400 truncate" v-if="zombie.profile?.name && zombie.profile.name !== getDisplayName(zombie)">
                    @{{ zombie.profile.name }}
                  </div>
                </div>
              </div>
              
              <!-- Zombie Type Badge -->
              <div class="flex flex-col items-end gap-1 flex-shrink-0">
                <span 
                  class="px-2 py-1 text-xs rounded-full whitespace-nowrap"
                  :class="{
                    'bg-red-700 text-red-100': zombie.type === 'burned',
                    'bg-yellow-600 text-yellow-100': zombie.type === 'fresh',
                    'bg-orange-600 text-orange-100': zombie.type === 'rotting',
                    'bg-red-600 text-red-100': zombie.type === 'ancient'
                  }"
                >
                  {{ zombie.type === 'burned' ? '🔥 burned' : zombie.type }} zombie
                </span>
              </div>
            </div>
            
            <!-- Npub: full width, runs beneath the avatar -->
            <div class="mt-1 font-mono text-xs text-gray-500 break-all flex items-center" :title="zombie.pubkey">
              {{ formatNpub(zombie.pubkey) }}
              <CopyButton :pubkey="zombie.pubkey" />
            </div>
            
            <!-- Bio/About Text (if available) -->
            <div v-if="zombie.profile?.about" class="mt-2 text-xs text-gray-400 line-clamp-2 break-words">
              {{ zombie.profile.about }}
            </div>
            
            <!-- Activity Info -->
            <div class="mt-2 text-sm text-gray-400">
              <div v-if="zombie.type === 'burned'" class="space-y-1">
                <div class="flex flex-wrap items-center justify-between gap-1">
                  <span class="text-red-300">🔥 Account marked as deleted</span>
                  <span v-if="zombie.deletionInfo" class="text-xs text-gray-500">
                    {{ Math.floor(zombie.deletionInfo.deletionAge / (24 * 60 * 60)) }} days ago
                  </span>
                </div>
                <div v-if="zombie.lastActivity" class="text-xs text-gray-500">
                  Last activity: {{ formatLastActivity(zombie.lastActivity) }} 
                  ({{ zombie.daysSinceActivity }} days ago)
                </div>
                <div v-if="zombie.deletionInfo && zombie.deletionInfo.profileUpdatesAfterDeletion > 0" class="text-xs text-orange-400">
                  ⚠️ {{ zombie.deletionInfo.profileUpdatesAfterDeletion }} profile updates after deletion
                </div>
              </div>
              <div v-else>
                Last activity: {{ formatLastActivity(zombie.lastActivity) }}
                <span v-if="zombie.daysSinceActivity" class="text-gray-500">
                  ({{ zombie.daysSinceActivity }} days ago)
                </span>
              </div>
            </div>
            
            <!-- Checkbox and Action Buttons Row: wraps cleanly on narrow mobile screens -->
            <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center min-w-0">
                <!-- Checkbox aligned with avatar -->
                <input 
                  type="checkbox" 
                  :id="zombie.pubkey" 
                  :value="zombie.pubkey" 
                  v-model="selectedZombies"
                  class="h-5 w-5 rounded text-zombie-green focus:ring-zombie-green mr-2 sm:mr-3 flex-shrink-0"
                />
                <!-- Label aligned with text above -->
                <label :for="zombie.pubkey" class="text-xs sm:text-sm text-gray-300">
                  Target for purging
                </label>
              </div>
              
              <div class="flex flex-wrap gap-2 flex-shrink-0">
                <button 
                  @click="viewProfile(zombie)" 
                  class="text-xs px-2.5 py-1.5 whitespace-nowrap bg-pleb-blue hover:bg-blue-600 rounded transition-colors"
                  title="View full profile"
                >
                  <span class="hidden sm:inline">View Profile</span><span class="sm:hidden">Profile</span>
                </button>
                <button 
                  @click="grantImmunity(zombie)" 
                  class="text-xs px-2.5 py-1.5 whitespace-nowrap bg-green-700 hover:bg-green-600 rounded transition-colors"
                  title="Grant zombie immunity (whitelist)"
                >
                  <span class="hidden sm:inline">🛡️ Grant Immunity</span><span class="sm:hidden">🛡️ Immunity</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        
        <!-- Bottom Pagination Controls (duplicate for convenience) -->
        <div v-if="availableZombies.length > itemsPerPage" class="mt-6 space-y-3 p-3 sm:p-4 bg-gray-800 border border-gray-700 rounded-lg">
          <!-- Info Text (Full Width) -->
          <div class="text-xs sm:text-sm text-gray-400 text-center">
            Page {{ currentPage }} of {{ totalPages }} ({{ availableZombies.length }} total zombies)
          </div>
          
          <!-- Navigation Controls (Centered, Responsive) -->
          <div class="flex items-center justify-center">
            <div class="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
              <button 
                @click="currentPage = 1" 
                :disabled="currentPage === 1"
                class="btn-secondary text-sm disabled:opacity-50 px-2.5 sm:px-3 py-2 min-w-[40px] sm:min-w-[44px] flex items-center justify-center"
                title="First page"
              >
                <span class="hidden sm:inline">⇤ First</span>
                <span class="sm:hidden">⇤</span>
              </button>
              <button 
                @click="previousPage" 
                :disabled="currentPage === 1"
                class="btn-secondary text-sm disabled:opacity-50 px-2.5 sm:px-3 py-2 min-w-[40px] sm:min-w-[44px] flex items-center justify-center"
                title="Previous page"
              >
                <span class="hidden sm:inline">← Prev</span>
                <span class="sm:hidden">←</span>
              </button>
              <span class="text-sm text-gray-300 px-3 sm:px-4 py-2 bg-gray-700 rounded whitespace-nowrap min-w-[54px] sm:min-w-[60px] text-center">
                {{ currentPage }}/{{ totalPages }}
              </span>
              <button 
                @click="nextPage" 
                :disabled="currentPage === totalPages"
                class="btn-secondary text-sm disabled:opacity-50 px-2.5 sm:px-3 py-2 min-w-[40px] sm:min-w-[44px] flex items-center justify-center"
                title="Next page"
              >
                <span class="hidden sm:inline">Next →</span>
                <span class="sm:hidden">→</span>
              </button>
              <button 
                @click="currentPage = totalPages" 
                :disabled="currentPage === totalPages"
                class="btn-secondary text-sm disabled:opacity-50 px-2.5 sm:px-3 py-2 min-w-[40px] sm:min-w-[44px] flex items-center justify-center"
                title="Last page"
              >
                <span class="hidden sm:inline">Last ⇥</span>
                <span class="sm:hidden">⇥</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    
    <div class="mt-6 space-y-4">
      <!-- Selection Summary -->
      <div class="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 p-3 bg-gray-800 rounded-lg">
        <div class="text-sm text-gray-300">
          <div class="font-medium">
            {{ totalSelectedCount }} of {{ availableZombies.length }} total selected
          </div>
          <div class="text-xs text-gray-400 mt-1">
            {{ currentPageSelectedCount }} of {{ paginatedZombies.length }} selected on this page
            <span v-if="immuneZombies.size > 0" class="ml-2 text-green-400">
              | {{ immuneZombies.size }} immune 🛡️
            </span>
          </div>
        </div>
      </div>
      
      <!-- Selection Controls -->
      <div class="flex flex-wrap justify-center sm:justify-between items-center gap-2">
        <!-- Current Page Controls -->
        <div class="flex flex-wrap gap-2">
          <button 
            v-if="!allCurrentPageSelected"
            @click="selectAll" 
            class="text-sm btn-secondary"
            :disabled="paginatedZombies.length === 0"
          >
            Select Page ({{ paginatedZombies.length }})
          </button>
          <button 
            v-if="allCurrentPageSelected && currentPageSelectedCount > 0"
            @click="deselectCurrentPage" 
            class="text-sm btn-secondary"
          >
            Deselect Page
          </button>
        </div>
        
        <!-- Global Controls -->
        <div class="flex flex-wrap gap-2">
          <button 
            @click="selectAllPages" 
            class="text-sm btn-primary"
            :disabled="availableZombies.length === 0 || totalSelectedCount === availableZombies.length"
          >
            Select All ({{ availableZombies.length }})
          </button>
          <button 
            @click="clearSelection" 
            class="text-sm btn-secondary"
            :disabled="selectedZombies.length === 0"
          >
            Clear All
          </button>
        </div>
      </div>
    </div>

    <div class="mt-6 border-t border-gray-700 pt-4">
      <!-- Warning for large batches -->
      <div v-if="totalSelectedCount > 50" class="mb-4 p-3 bg-yellow-900 border border-yellow-600 rounded-lg">
        <div class="text-yellow-200 text-sm">
          ⚠️ <strong>Large batch warning:</strong> You've selected {{ totalSelectedCount }} zombies.
        </div>
        <div class="text-yellow-300 text-xs mt-1">
          Large follow lists may cause signing issues. Consider unfollowing 10-30 zombies at a time for better reliability.
        </div>
      </div>
      
      <button 
        @click="confirmPurge" 
        class="btn-danger w-full flex flex-wrap justify-center items-center gap-x-2 gap-y-0.5 py-3 text-center"
        :disabled="totalSelectedCount === 0"
      >
        <span>Purge Selected Zombies</span>
        <span>({{ totalSelectedCount }} {{ totalSelectedCount === 1 ? 'target' : 'targets' }})</span>
      </button>
      
      <!-- Nuclear Option Button -->
      <button 
        @click="confirmNuclearOption" 
        class="btn-danger w-full flex flex-wrap justify-center items-center gap-x-2 gap-y-0.5 text-center text-black bg-gradient-to-r from-yellow-400 to-yellow-500 hover:from-yellow-300 hover:to-yellow-400 border-2 border-yellow-600 shadow-lg transition-all duration-200 transform hover:scale-105 mt-3"
        :disabled="availableZombies.length === 0"
        title="Nuclear Option: Remove ALL possible zombies at once"
      >
        <span class="text-xl sm:text-2xl">☢️</span>
        <span class="font-bold">THE NUCLEAR OPTION</span>
        <span class="text-sm font-bold">({{ availableZombies.length }} {{ availableZombies.length === 1 ? 'target' : 'targets' }})</span>
      </button>

      <!-- Export Controls -->
      <div class="bg-gray-800 p-4 rounded-lg mt-4">
        <h4 class="text-lg font-semibold mb-3 flex items-center gap-2">
          📥 Export Zombie List
        </h4>
        <div class="flex flex-wrap justify-center items-center gap-2">
          <button
            @click="exportAsJSON"
            class="text-sm btn-secondary flex items-center gap-1"
            :disabled="availableZombies.length === 0"
            title="Export zombie list as JSON file"
          >
            <span>📄</span> JSON
          </button>
          <button
            @click="exportAsTXT"
            class="text-sm btn-secondary flex items-center gap-1"
            :disabled="availableZombies.length === 0"
            title="Export zombie list as TXT file"
          >
            <span>📝</span> TXT
          </button>
        </div>
      </div>
    </div>

    <!-- Alert Modal. Teleported to <body>: this component's root is a .card,
         whose backdrop-filter makes it the containing block for fixed
         descendants — without the teleport, "fixed inset-0" spans the card
         instead of the viewport and the dialog renders mid-document.
         :duration keeps dismissal on a timer, so a lost transitionend can
         never strand the backdrop either. -->
    <Teleport to="body">
    <Transition name="modal" :duration="250">
    <div
      v-if="alertModal.show"
      class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
      @click="closeAlert"
    >
      <div class="modal-panel bg-zombie-dark border border-gray-700 rounded-lg p-6 max-w-md w-full mx-4" @click.stop>
        <div class="flex items-center mb-4">
          <div 
            class="w-8 h-8 rounded-full flex items-center justify-center mr-3"
            :class="{
              'bg-blue-600': alertModal.type === 'info',
              'bg-red-600': alertModal.type === 'error',
              'bg-zombie-green': alertModal.type === 'success',
              'bg-yellow-600': alertModal.type === 'warning'
            }"
          >
            <span v-if="alertModal.type === 'info'">ℹ️</span>
            <span v-else-if="alertModal.type === 'error'">❌</span>
            <span v-else-if="alertModal.type === 'success'">✅</span>
            <span v-else-if="alertModal.type === 'warning'">⚠️</span>
          </div>
          <h3 
            class="text-lg font-medium"
            :class="{
              'text-blue-400': alertModal.type === 'info',
              'text-red-400': alertModal.type === 'error',
              'text-zombie-green': alertModal.type === 'success',
              'text-yellow-400': alertModal.type === 'warning'
            }"
          >
            {{ alertModal.title }}
          </h3>
        </div>
        
        <p class="text-gray-300 mb-6 whitespace-pre-wrap">{{ alertModal.message }}</p>
        
        <div class="flex justify-end">
          <button 
            @click="closeAlert"
            class="px-4 py-2 rounded transition-colors"
            :class="{
              'bg-blue-600 hover:bg-blue-500 text-white': alertModal.type === 'info',
              'bg-red-600 hover:bg-red-500 text-white': alertModal.type === 'error',
              'bg-zombie-green hover:bg-green-500 text-zombie-dark': alertModal.type === 'success',
              'bg-yellow-600 hover:bg-yellow-500 text-black': alertModal.type === 'warning'
            }"
          >
            OK
          </button>
        </div>
      </div>
    </div>
    </Transition>
    </Teleport>
  </div>
</template>

<script>
import { formatDistanceToNow } from 'date-fns';
import { nip19 } from 'nostr-tools';
import immunityService from '../services/immunityService';
import CopyButton from './CopyButton.vue';

export default {
  name: 'ZombieBatchSelector',
  components: {
    CopyButton
  },
  props: {
    title: {
      type: String,
      default: 'Select Zombies to Purge'
    },
    zombies: {
      type: Array,
      default: () => []
    },
    loading: {
      type: Boolean,
      default: false
    },
    batchSize: {
      type: Number,
      default: 25
    }
  },
  data() {
    return {
      selectedZombies: [], // Tracks selected pubkeys across all pages
      currentPage: 1,
      immuneZombies: new Set(), // Track zombies that have been granted immunity in this session
      alertModal: {
        show: false,
        title: '',
        message: '',
        type: 'info'
      }
    };
  },
  computed: {
    // Use batchSize as itemsPerPage for consistent UX
    itemsPerPage() {
      return this.batchSize;
    },
    // Filter out zombies that have been granted immunity in this session
    availableZombies() {
      return this.zombies.filter(zombie => !this.immuneZombies.has(zombie.pubkey));
    },
    totalPages() {
      return Math.ceil(this.availableZombies.length / this.itemsPerPage);
    },
    paginatedZombies() {
      const start = (this.currentPage - 1) * this.itemsPerPage;
      return this.availableZombies.slice(start, start + this.itemsPerPage);
    },
    // Count total selections across all pages
    totalSelectedCount() {
      return this.selectedZombies.filter(pubkey => 
        this.availableZombies.some(zombie => zombie.pubkey === pubkey)
      ).length;
    },
    // Count selections on current page only
    currentPageSelectedCount() {
      return this.selectedZombies.filter(pubkey => 
        this.paginatedZombies.some(zombie => zombie.pubkey === pubkey)
      ).length;
    },
    // Check if all zombies on current page are selected
    allCurrentPageSelected() {
      return this.paginatedZombies.length > 0 && 
             this.paginatedZombies.every(zombie => this.selectedZombies.includes(zombie.pubkey));
    }
  },
  methods: {
    // Alert Modal Methods
    showAlert(title, message, type = 'info') {
      this.alertModal = {
        show: true,
        title,
        message,
        type
      };
    },
    closeAlert() {
      this.alertModal.show = false;
    },
    formatPubkey(pubkey) {
      if (!pubkey) return '';
      return pubkey.substring(0, 8) + '...' + pubkey.substring(pubkey.length - 8);
    },
    formatNpub(pubkey) {
      if (!pubkey) return '';
      try {
        const npub = nip19.npubEncode(pubkey);
        return npub.substring(0, 12) + '...' + npub.substring(npub.length - 8);
      } catch (error) {
        console.error('Failed to encode npub:', error);
        return this.formatPubkey(pubkey);
      }
    },
    formatLastActivity(timestamp) {
      if (!timestamp) {
        return 'Unknown';
      }
      
      try {
        const date = new Date(timestamp * 1000);
        return `${formatDistanceToNow(date, { addSuffix: true })}`;
      } catch (error) {
        console.error('formatLastActivity error:', error);
        return 'Unknown';
      }
    },
    getDisplayName(zombie) {
      const profile = zombie.profile;
      if (!profile) return this.formatNpub(zombie.pubkey);
      
      return profile.display_name || profile.name || this.formatNpub(zombie.pubkey);
    },
    selectAll() {
      // Add all zombies from current page to selection
      const currentPagePubkeys = this.paginatedZombies.map(zombie => zombie.pubkey);
      currentPagePubkeys.forEach(pubkey => {
        if (!this.selectedZombies.includes(pubkey)) {
          this.selectedZombies.push(pubkey);
        }
      });
    },
    selectAllPages() {
      // Select ALL zombies across all pages
      this.selectedZombies = [...this.availableZombies.map(zombie => zombie.pubkey)];
    },
    deselectCurrentPage() {
      // Remove current page selections
      const currentPagePubkeys = this.paginatedZombies.map(zombie => zombie.pubkey);
      this.selectedZombies = this.selectedZombies.filter(pubkey => !currentPagePubkeys.includes(pubkey));
    },
    clearSelection() {
      this.selectedZombies = [];
    },
    previousPage() {
      if (this.currentPage > 1) {
        this.currentPage--;
      }
    },
    nextPage() {
      if (this.currentPage < this.totalPages) {
        this.currentPage++;
      }
    },
    viewProfile(zombie) {
      // Validate pubkey format first
      if (!zombie.pubkey || typeof zombie.pubkey !== 'string' || zombie.pubkey.length !== 64 || !/^[0-9a-fA-F]+$/i.test(zombie.pubkey)) {
        console.error('Invalid pubkey format:', zombie.pubkey, 'length:', zombie.pubkey?.length);
        this.showAlert('Error', 'Cannot view profile: Invalid pubkey format', 'error');
        return;
      }
      
      try {
        const npub = nip19.npubEncode(zombie.pubkey);
        const profileUrl = `https://jumble.social/${npub}`;
        window.open(profileUrl, '_blank');
      } catch (error) {
        console.error('Failed to generate profile URL:', error);
        this.showAlert('Error', `Cannot view profile: ${error.message}`, 'error');
      }
    },
    async grantImmunity(zombie) {
      const displayName = this.getDisplayName(zombie);
      // For now, use a default reason (TODO: Create input modal for custom reasons)
      const reason = 'Manual immunity grant - flagged as active user';
      
      if (reason) {
        try {
          await immunityService.grantImmunity(zombie.pubkey, reason || 'Manual immunity grant');
          
          // Track this zombie as immune in this session (prevents reappearance until reload)
          this.immuneZombies.add(zombie.pubkey);
          
          // Remove from selection if selected
          const index = this.selectedZombies.indexOf(zombie.pubkey);
          if (index > -1) {
            this.selectedZombies.splice(index, 1);
          }
          
          // Adjust current page if we're now on a page beyond available pages
          const newTotalPages = Math.ceil(this.availableZombies.length / this.itemsPerPage);
          if (this.currentPage > newTotalPages && newTotalPages > 0) {
            this.currentPage = newTotalPages;
          }
          
          // Emit event to parent to update statistics
          this.$emit('immunity-granted', zombie.pubkey);
          
          this.showAlert('Success', `${displayName} has been granted zombie immunity! 🛡️`, 'success');
        } catch (error) {
          console.error('Failed to grant immunity:', error);
          this.showAlert('Error', 'Failed to grant immunity. See console for details.', 'error');
        }
      }
    },
    async confirmPurge() {
      // Additional warning for very large batches
      if (this.totalSelectedCount > 50) {
        this.$emit('confirm-purge', {
          title: 'WARNING: Large Batch Purge',
          message: `⚠️ WARNING: You're about to unfollow ${this.totalSelectedCount} accounts.\n\nLarge batches may fail due to Nostr extension limitations.\n\nRecommendation: Try 10-30 accounts at a time for better success rates.\n\nContinue with ${this.totalSelectedCount} accounts anyway?`,
          type: 'warning',
          confirmText: 'Continue',
          cancelText: 'Cancel',
          zombies: this.selectedZombies
        });
        return;
      }
      
      this.$emit('purge', this.selectedZombies);
    },
    confirmNuclearOption() {
      // Emit nuclear option event to parent to handle the confirmation
      this.$emit('nuclear-option', {
        totalTargets: this.availableZombies.length,
        allZombies: this.availableZombies
      });
    },
    /**
     * Get zombies sorted by ranking (from most zombie to least zombie/most pleb)
     * Order: burned > ancient > rotting > fresh
     */
    getSortedZombiesForExport() {
      const typeOrder = { burned: 0, ancient: 1, rotting: 2, fresh: 3 };
      
      return [...this.availableZombies].sort((a, b) => {
        // First sort by zombie type (most zombie first)
        const typeComparison = (typeOrder[a.type] ?? 4) - (typeOrder[b.type] ?? 4);
        if (typeComparison !== 0) return typeComparison;
        
        // Within the same type, sort by days since activity (most inactive first)
        const daysA = a.daysSinceActivity ?? Infinity;
        const daysB = b.daysSinceActivity ?? Infinity;
        return daysB - daysA;
      });
    },
    /**
     * Export zombie list as JSON file
     */
    exportAsJSON() {
      const sortedZombies = this.getSortedZombiesForExport();

      const exportData = {
        createdBy: 'Plebs vs. Zombies',
        website: 'https://plebsvszombies.cc',
        exportDate: new Date().toISOString(),
        totalZombies: sortedZombies.length,
        zombies: sortedZombies.map((zombie, index) => {
          let npub = '';
          try {
            npub = nip19.npubEncode(zombie.pubkey);
          } catch (e) {
            npub = 'invalid';
          }
          
          return {
            rank: index + 1,
            pubkey: zombie.pubkey,
            npub: npub,
            type: zombie.type,
            displayName: this.getDisplayName(zombie),
            username: zombie.profile?.name || null,
            daysSinceActivity: zombie.daysSinceActivity ?? null,
            lastActivity: zombie.lastActivity ? new Date(zombie.lastActivity * 1000).toISOString() : null,
            about: zombie.profile?.about || null,
            picture: zombie.profile?.picture || null
          };
        })
      };
      
      const jsonString = JSON.stringify(exportData, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const filename = `zombie-list-${new Date().toISOString().split('T')[0]}.json`;
      
      this.downloadFile(blob, filename);
      this.showAlert('Export Complete', `Exported ${sortedZombies.length} zombies to ${filename}`, 'success');
    },
    /**
     * Export zombie list as TXT file
     */
    exportAsTXT() {
      const sortedZombies = this.getSortedZombiesForExport();
      const exportDate = new Date().toISOString();
      
      let txtContent = `Zombie List Export\n`;
      txtContent += `==================\n`;
      txtContent += `Created by: Plebs vs. Zombies\n`;
      txtContent += `Website: https://plebsvszombies.cc\n`;
      txtContent += `Export Date: ${exportDate}\n`;
      txtContent += `Total Zombies: ${sortedZombies.length}\n`;
      txtContent += `Sorted by: Ranking (most zombie to least zombie)\n`;
      txtContent += `\n`;
      txtContent += `Legend: 🔥 burned | 💀 ancient | 🪦 rotting | ⚰️ fresh\n`;
      txtContent += `==================\n\n`;
      
      sortedZombies.forEach((zombie, index) => {
        let npub = '';
        try {
          npub = nip19.npubEncode(zombie.pubkey);
        } catch (e) {
          npub = 'invalid';
        }
        
        const typeEmoji = {
          burned: '🔥',
          ancient: '💀',
          rotting: '🪦',
          fresh: '⚰️'
        }[zombie.type] || '❓';
        
        const displayName = this.getDisplayName(zombie);
        const username = zombie.profile?.name ? `@${zombie.profile.name}` : '';
        const daysInactive = zombie.daysSinceActivity != null ? `${zombie.daysSinceActivity} days inactive` : 'Unknown activity';
        
        txtContent += `${index + 1}. ${typeEmoji} [${zombie.type.toUpperCase()}] ${displayName}\n`;
        if (username && username !== `@${displayName}`) {
          txtContent += `   Username: ${username}\n`;
        }
        txtContent += `   npub: ${npub}\n`;
        txtContent += `   pubkey: ${zombie.pubkey}\n`;
        txtContent += `   Activity: ${daysInactive}\n`;
        if (zombie.profile?.about) {
          const aboutTruncated = zombie.profile.about.length > 100 
            ? zombie.profile.about.substring(0, 100) + '...' 
            : zombie.profile.about;
          txtContent += `   Bio: ${aboutTruncated.replace(/\n/g, ' ')}\n`;
        }
        txtContent += `\n`;
      });
      
      const blob = new Blob([txtContent], { type: 'text/plain' });
      const filename = `zombie-list-${new Date().toISOString().split('T')[0]}.txt`;
      
      this.downloadFile(blob, filename);
      this.showAlert('Export Complete', `Exported ${sortedZombies.length} zombies to ${filename}`, 'success');
    },
    /**
     * Helper method to download a file
     */
    downloadFile(blob, filename) {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }
  },
  watch: {
    zombies(newZombies, oldZombies) {
      // Only clear selections if this is a brand new scan (not just immunity changes)
      const isNewScan = !oldZombies || 
                        oldZombies.length === 0 || 
                        Math.abs(newZombies.length - oldZombies.length) > 5; // Significant change suggests new scan
      
      if (isNewScan) {
        // New scan detected - reset everything
        this.selectedZombies = [];
        this.immuneZombies.clear();
        this.currentPage = 1;
      } else {
        // Minor changes (likely immunity grants) - preserve selections but clean up
        // Remove any selected zombies that are no longer in the list
        this.selectedZombies = this.selectedZombies.filter(pubkey => 
          newZombies.some(zombie => zombie.pubkey === pubkey)
        );
        
        // Adjust current page if it's now beyond the available pages
        const newTotalPages = Math.ceil(this.availableZombies.length / this.itemsPerPage);
        if (this.currentPage > newTotalPages && newTotalPages > 0) {
          this.currentPage = newTotalPages;
        }
      }
    }
  },
  emits: ['purge', 'confirm-purge', 'immunity-granted', 'nuclear-option']
};
</script>

<style scoped>
/* Removed max-height and overflow restrictions to allow natural page flow */
.zombie-selection-list {
  /* Let the list grow naturally and use browser's main scrollbar */
}
</style>