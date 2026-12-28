<template>
  <div>
    <!-- Page header (omitted when embedded inline on the landing page) -->
    <div v-if="!hideInput" class="flex items-center gap-4 flex-wrap">
      <div
        class="w-[52px] h-[52px] rounded-[14px] bg-gradient-to-br from-green-600 to-green-800 text-white flex items-center justify-center flex-none shadow-[0_10px_24px_-10px_rgb(2_6_23/0.6),inset_0_1px_0_rgb(255_255_255/0.25)] ring-1 ring-white/10"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20.44"
          height="26"
          viewBox="0 0 617.99 786.16"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M592.38,564.69c-.07-44.08-.49-196.65-3.08-253.06C580.79,126.58,431-12.18,268.92.85,106.84,13.89-18.84,174.81,2.33,358.82c4.97,43.28,20.37,142.81,30.36,206.05-13.49,1.86-23.88,13.43-23.88,27.42v193.84h19.41c-.09-5.12,2.5-10.28,8.36-12.78,45.64-19.48,93.75-34.3,143.72-43.85-6.4-31-18.08-60.05-34.17-86.15-8.75-14.19,6.04-31.13,21.1-23.97,25.25,11.99,48.7,27.08,69.96,44.73.26-3.1.5-6.19.72-9.29-31.1-56.48-70.53-108.68-117.53-154.62-10.45-10.2-16.84-23.73-17.82-38.3-1.72-25.32-8.67-50.04-20.38-72.52-3.47-6.67-7.03-35.24-5.36-42.56,5.79-25.35,6.22-51.8,1-77.5-3.03-14.93,9.4-29.05,24.3-25.89,14.7,3.12,27.64,12.41,33.45,27.18,6.05,15.36,16.41,47.01,18.51,63.37,2.99,23.51,1.34,38.74-3.24,40.75,8.85,13.06,15.51,27.37,19.77,42.47,4.7.94,9.72,1.88,14.98,2.85l-.79-1.85c-2.15-68.72-20.26-134.21-50.98-192.5-4.54-8.61-6.52-18.46-4.78-28.04,5.87-32.25,15.11-63.14,27.36-92.31,3-7.16,9.19-12.71,16.73-14.57,13.71-3.36,26.74-8.67,38.76-15.6,18.57-10.73,38.63,11.33,26.99,29.34-8.56,13.22-20.19,24.58-34.37,32.88-2.66,22.39-3.75,44.82-3.28,67.15,10.75,18.1,20.23,36.98,28.3,56.55,1.92.48,3.89.8,5.86,1.12-4.98-27.18-7.71-54.62-7.99-82.04-.05-5.08.89-10.16,2.74-14.9,10.77-27.47,24.15-54.06,40.04-79.39,8.13-12.95,23.23-19.74,38.28-17.04,13.85,2.49,27.83,4.17,41.87,5.01,20.15,1.22,26.02,28.57,8.29,38.2-13.56,7.38-28.52,12.32-44.29,14.36-5.45,16.3-12.07,32.21-19.86,47.59.66,26.28,4.1,52.67,10.83,78.7,7.17,2.28,14.41,4.33,21.72,6.15,4.67-19.73,10.99-38.73,19.09-56.7,11.84-16.95,22.27-35.03,31.08-54.08,6.95-14.99,23.76-22.83,39.49-17.75,11.77,3.79,23.69,7.27,35.78,10.41,16.12,4.2,19.72,26.07,5.39,34.55-9.66,5.72-20.48,9.62-31.96,11.31-7.17,19.92-15.44,39.28-24.72,57.99-1.61,15.94-3.96,31.75-6.94,47.45,3.65,4.29,7.32,8.58,10.87,13,19.33-15.47,39.79-30.29,63.08-39,16.85-6.3,40.75-1.27,50.55,8.34s20.22,18.48,31.17,26.61c6.02,4.47,8.75,12.38,5.8,19.27-1.45,3.41-3.47,6.63-6.08,9.55-5.1,5.72-11.63,8.86-21.46,7.64-12.95-1.61-34.61-20.3-43.44-28.47-4.71,14.36-13.89,26.46-25.73,34.89-5.69,18.53-9.94,37.76-12.41,57.66,12.95,43.17,16.92,95.3,10.73,142.52-4.18,32-17.36,60.58-36.76,83.46-1.06,8.83-2.23,17.64-3.48,26.44,26.14-52.51,65.48-97.27,113.82-129.83,14.51-9.77,32.62,6.76,23.77,21.85-33.74,57.57-50.95,126-45.07,198.79.07.08.12.15.19.24,27.36,7.92,54.08,17.36,80.02,28.32,5.91,2.5,8.52,7.69,8.43,12.84h19.76v-193.84c0-14.6-11.31-26.57-25.66-27.61l.05-.02Z" />
        </svg>
      </div>
      <div class="min-w-0">
        <h2
          class="font-main font-bold text-3xl tracking-tight text-gray-50 leading-tight"
          style="text-shadow: none;"
        >
          Zombie Check
        </h2>
        <p class="text-sm text-gray-400 mt-0.5">
          Check whether any Nostr user is a zombie and see how long they've been gone. No login required.
        </p>
      </div>
    </div>

    <!-- Kept mounted even when hideInput: check() resolves names through
         this component's search machinery, it's just visually replaced by
         the host's own input. -->
    <section
      v-show="!hideInput"
      class="relative z-20 rounded-xl border border-white/10 bg-[#192130]/90 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] mt-6"
    >
      <div class="p-5">
        <div class="flex flex-col sm:flex-row sm:items-start gap-2.5">
          <div class="relative flex-1">
            <ProfileSearchInput
              ref="searchInput"
              placeholder="npub, NIP-05, name or hex pubkey"
              :disabled="checking"
              @profile-selected="onProfileSelected"
              @input-changed="onInputChanged"
            />
          </div>

          <button
            @click="check()"
            :disabled="!inputValue || checking"
            class="px-5 py-2.5 bg-gradient-to-b from-green-600 to-green-800 text-white rounded-[10px] font-semibold text-sm shadow-[0_4px_16px_-6px_rgb(22_163_74/0.55),inset_0_1px_0_rgb(255_255_255/0.25)] hover:brightness-105 transition-all disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <svg
              v-if="checking"
              class="w-[15px] h-[15px] animate-spin"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            </svg>
            <svg
              v-else
              class="w-[15px] h-[15px]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <span>Check for Zombie</span>
          </button>
        </div>

        <button
          v-if="signedInNpub && !checking && !result"
          type="button"
          @click="checkMe"
          class="mt-3 inline-flex items-center gap-2 text-sm font-medium text-gray-300 hover:text-white transition-colors"
        >
          <svg
            class="w-[14px] h-[14px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
          Check me
        </button>
      </div>
    </section>

    <!-- Progress -->
    <p v-if="checking && progress" class="mt-6 text-sm text-gray-400 flex items-center gap-2">
      <svg
        class="w-[14px] h-[14px] animate-spin flex-none"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      </svg>
      <span class="truncate">{{ progress }}</span>
    </p>

    <p v-if="error && !checking" role="alert" class="mt-6 text-sm text-red-400 [overflow-wrap:anywhere]">
      {{ error }}
    </p>

    <!-- Result -->
    <div v-if="result" class="mt-5 space-y-4">
      <div
        ref="resultCard"
        class="rounded-xl border-2 p-6 font-inter"
        :class="result.borderClass"
      >
        <div class="flex items-center gap-4">
          <img
            :src="result.profile.picture || '/default-avatar.svg'"
            :alt="result.displayName"
            class="w-12 h-12 rounded-full object-cover bg-white/10 flex-none"
            @error="onAvatarError"
          />
          <div class="min-w-0">
            <p class="font-semibold text-gray-50 truncate">{{ result.displayName }}</p>
            <a
              :href="`https://jumble.social/users/${result.profile.npub}`"
              target="_blank"
              rel="noopener noreferrer"
              class="font-mono text-xs text-gray-400 hover:text-gray-200 truncate block"
            >
              {{ shortNpub(result.profile.npub) }}
            </a>
          </div>
        </div>

        <div class="text-center py-4">
          <div class="text-5xl leading-none" :class="{ 'animate-heartbeat': result.beat }">
            <img
              v-if="result.iconSrc"
              :src="result.iconSrc"
              :alt="result.label"
              width="48"
              height="48"
              class="inline-block align-middle"
            />
            <template v-else>{{ result.emoji }}</template>
          </div>
          <p class="font-display font-bold text-2xl mt-2" :class="result.textClass">{{ result.label }}</p>
          <p class="text-sm font-medium text-gray-50 mt-2">{{ result.detail }}</p>
          <p v-if="result.lastSeenDate" class="text-xs text-gray-400 mt-1">
            Last activity: {{ result.lastSeenDate }}
          </p>
          <p class="text-xs mt-2 text-gray-300">
            {{ result.deletionStatus.icon }} {{ result.deletionStatus.text }}
          </p>
        </div>

        <!-- Inline flow with vertical-align: middle on the logo — flex
             centering is what html2canvas gets wrong, so the shared image's
             byline stays honest only if the live card uses the same inline
             layout. -->
        <div class="text-center mt-4 pt-4 border-t border-white/10">
          <span class="text-xs text-gray-400 mr-2">by</span>
          <span class="inline text-xs font-semibold text-green-400">
            <img
              src="/logo.svg"
              alt=""
              width="14"
              height="14"
              class="inline-block align-middle mr-1.5"
            />Plebs vs. Zombies
          </span>
        </div>
      </div>

      <!-- Share actions: capture the card above as an image, upload it to
           Blossom, and hand the user a finished note / download / link.
           Share as Note is for signed-in users; everyone else gets the
           copy-and-post-yourself path. -->
      <div class="grid grid-cols-2 gap-2">
        <button
          @click="shareAsNote"
          :disabled="shareBusy || !canPublishNotes"
          class="px-4 py-2 bg-gradient-to-b from-green-600 to-green-800 text-white rounded-[10px] text-sm font-semibold shadow-[0_4px_16px_-6px_rgb(22_163_74/0.55),inset_0_1px_0_rgb(255_255_255/0.25)] hover:brightness-105 transition-all disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2"
        >
          <svg
            v-if="shareBusy"
            class="w-[15px] h-[15px] animate-spin"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
          <svg
            v-else
            class="w-[15px] h-[15px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          <span>Preview &amp; Share as Note</span>
        </button>
        <button
          @click="copyNoteText"
          :disabled="shareBusy"
          class="px-4 py-2 bg-[#111827]/90 border border-white/10 text-gray-300 hover:text-white hover:border-white/25 rounded-[10px] text-sm font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2"
        >
          <svg
            v-if="copiedNoteText"
            class="w-[15px] h-[15px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <svg
            v-else
            class="w-[15px] h-[15px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
          </svg>
          <span>{{ copiedNoteText ? 'Copied!' : 'Copy Note Text' }}</span>
        </button>
        <button
          @click="downloadImage"
          :disabled="shareBusy"
          class="px-4 py-2 bg-[#111827]/90 border border-white/10 text-gray-300 hover:text-white hover:border-white/25 rounded-[10px] text-sm font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2"
        >
          <svg
            class="w-[15px] h-[15px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" x2="12" y1="15" y2="3" />
          </svg>
          <span>Download Image</span>
        </button>
        <button
          @click="copyImageLink"
          :disabled="shareBusy"
          class="px-4 py-2 bg-[#111827]/90 border border-white/10 text-gray-300 hover:text-white hover:border-white/25 rounded-[10px] text-sm font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2"
        >
          <svg
            v-if="copiedImageLink"
            class="w-[15px] h-[15px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <svg
            v-else
            class="w-[15px] h-[15px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M9 17H7A5 5 0 0 1 7 7h2" />
            <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
            <line x1="8" x2="16" y1="12" y2="12" />
          </svg>
          <span>{{ copiedImageLink ? 'Link Copied!' : 'Copy Image Link' }}</span>
        </button>
      </div>

      <label
        class="flex items-center justify-center gap-2 text-xs text-gray-400 cursor-pointer select-none"
      >
        <input v-model="shareIncludeImage" type="checkbox" class="accent-green-600" />
        Include image link in note
      </label>

      <p
        v-if="!canPublishNotes"
        class="text-xs text-center text-gray-400"
      >
        Publishing needs a Nostr signer. Copy the note text to post it
        yourself — tick "Include image link" and the card image attaches
        at the end.
      </p>

      <p
        v-if="shareStatus"
        class="text-xs text-center"
        :class="shareStatusKind === 'error' ? 'text-red-400' : 'text-green-400'"
      >
        {{ shareStatus }}
      </p>

      <a
        v-if="publishedNoteId"
        :href="`https://jumble.social/notes/${publishedNoteId}`"
        target="_blank"
        rel="noopener noreferrer"
        class="block text-xs text-center text-green-400 hover:underline"
      >
        View your note ↗
      </a>

      <!-- Copyable deep link straight back to this exact check (the route
           auto-runs it on load) -->
      <div class="flex items-center gap-2">
        <input
          :value="directLink"
          readonly
          class="flex-1 min-w-0 px-3 py-2 bg-[#111827]/90 border border-white/15 rounded-[10px] text-gray-300 text-xs font-mono"
          @focus="$event.target.select()"
        />
        <button
          @click="copyDirectLink"
          class="px-3 py-2 bg-[#111827]/90 border border-white/10 text-gray-300 hover:text-white hover:border-white/25 rounded-[10px] text-[13px] font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5"
        >
          <svg
            v-if="copiedDirectLink"
            class="w-[14px] h-[14px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <svg
            v-else
            class="w-[14px] h-[14px]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M9 17H7A5 5 0 0 1 7 7h2" />
            <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
            <line x1="8" x2="16" y1="12" y2="12" />
          </svg>
          <span>{{ copiedDirectLink ? 'Copied!' : 'Copy Link' }}</span>
        </button>
      </div>

      <div class="flex items-center justify-between gap-3 flex-wrap">
        <p v-if="result.relaysQueried" class="text-xs text-gray-400">
          Checked {{ result.relaysQueried }}
          {{ result.relaysQueried === 1 ? 'relay' : 'relays' }}.
        </p>
        <button
          @click="reset"
          class="ml-auto px-3.5 py-2 bg-[#111827]/90 border border-white/10 text-gray-300 hover:text-white hover:border-white/25 rounded-[10px] text-[13px] font-semibold transition-colors"
        >
          Check another user
        </button>
      </div>
    </div>

    <!-- Mutable-style review gate: the exact note, previewed before it can
         be signed or published. -->
    <NoteReviewModal
      :show="noteReview.show"
      :content="noteReview.content"
      :tags="noteReview.tags"
      :subject-npub="noteReview.subjectNpub"
      :subject-name="noteReview.subjectName"
      :author-name="noteReviewAuthorName"
      :author-picture="noteReviewAuthorPicture"
      :preview-image-url="noteReview.previewImageUrl || ''"
      :posting="noteReview.posting"
      posting-label="Publishing…"
      :footnote="shareIncludeImage ? 'Image uploads to Blossom on post.' : ''"
      :error="noteReview.error || ''"
      @back="closeNoteReview"
      @confirm="confirmShareNote"
    />

    <!-- Off-screen share frame: the opaque outer shell that only exists for
         the shared PNG (html2canvas can't capture display:none elements, so it
         parks at -10000px). The visible result card above stays as-is; at
         capture time the card is cloned into the verdict slot. Mirrors
         #share-frame in public/zombiecheck.html. -->
    <div
      aria-hidden="true"
      style="position: absolute; top: -10000px; left: -10000px; width: 540px;"
    >
      <div
        ref="shareFrameCard"
        class="rounded-3xl overflow-hidden flex flex-col justify-between font-inter"
        style="width: 540px; height: 540px; box-sizing: border-box; border: 1px solid rgba(255, 255, 255, 0.14); background: radial-gradient(600px 420px at 12% 0%, rgba(34, 197, 94, 0.10), transparent 60%), radial-gradient(560px 400px at 100% 10%, rgba(220, 38, 38, 0.08), transparent 60%), linear-gradient(180deg, #14161d 0%, #0e0f14 100%);"
      >
        <div class="flex items-center justify-center px-8 pt-6 pb-1">
          <img
            ref="shareWordmark"
            src="/zombie_check_wordmark.svg"
            alt="Zombie Check"
            class="w-[320px] max-w-full"
          />
        </div>
        <div ref="shareVerdict" class="flex-1 flex flex-col justify-center px-6 py-2"></div>
        <div class="px-8 pt-1 pb-6 text-center">
          <span class="text-sm text-gray-500 font-mono">plebsvszombies.cc/zombiecheck</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { format } from 'date-fns';
import html2canvas from 'html2canvas';
import { nip19 } from 'nostr-tools';
import nostrService from '../services/nostrService';
import profileSearchService from '../services/profileSearchService';
import zombieService from '../services/zombieService';
import {
  uploadImageToBlossom,
  canvasToBlob,
  loadImageAsBase64,
} from '../services/imageUpload';
import { buildShareNote } from '../lib/sharing/noteText';
import ProfileSearchInput from './ProfileSearchInput.vue';
import NoteReviewModal from './NoteReviewModal.vue';

// Verdict artwork and colors, matching Mutable's Zombie Check.
// The "Alive!" heart is rendered unconditionally with the Noto anatomical
// heart SVG (/heart-anatomical.svg) so every platform sees identical artwork
// instead of betting on the OS emoji font (Windows 10 never got Emoji 13.0).
const CATEGORY_DISPLAY = {
  active: {
    emoji: '🫀',
    icon: '/heart-anatomical.svg',
    label: 'Alive!',
    borderClass: 'border-green-500/40 bg-green-500/10',
    textClass: 'text-green-400',
    beat: true,
  },
  infected: {
    emoji: '💛',
    label: 'Possible Infection',
    borderClass: 'border-yellow-500/50 bg-yellow-500/10',
    textClass: 'text-yellow-300',
  },
  fresh: {
    emoji: '⚰️',
    label: 'Fresh Zombie',
    borderClass: 'border-yellow-600/50 bg-yellow-500/10',
    textClass: 'text-yellow-400',
  },
  rotting: {
    emoji: '🪦',
    label: 'Rotting Zombie',
    borderClass: 'border-orange-600/50 bg-orange-500/10',
    textClass: 'text-orange-400',
  },
  ancient: {
    emoji: '💀',
    label: 'Ancient Zombie',
    borderClass: 'border-red-700/50 bg-red-500/10',
    textClass: 'text-red-400',
  },
  burned: {
    emoji: '🔥',
    label: 'Burned',
    borderClass: 'border-gray-500/50 bg-gray-500/10',
    textClass: 'text-gray-300',
  },
};

// Deletion-request status is tracked independently of the zombie verdict
// above — an account marked deleted and then reactivated still lands
// outside the 'burned' bucket, so without this it would show no trace of
// the deletion request ever having happened.
const DELETION_STATUS_STYLE = {
  current: { icon: '⚠️', textClass: 'text-gray-300' },
  past: { icon: '🩹', textClass: 'text-gray-300' },
  none: { icon: '✅', textClass: 'text-gray-300' },
};

// html2canvas re-fetches every image itself and silently drops any that
// fail — a flaky same-origin re-fetch of an SVG cost captured PNGs their
// header art or byline logo. Fetch each SVG once as a data URL (and
// rasterize large SVGs to PNG via the browser's native renderer when
// needed) so the capture never depends on a second network round-trip.
const svgAssetCache = new Map();
async function sameOriginSvgDataUrl(path) {
  const cached = svgAssetCache.get(path);
  if (cached) return cached;
  try {
    const svg = await (await fetch(path)).text();
    const dataUrl =
      'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
    svgAssetCache.set(path, dataUrl);
    return dataUrl;
  } catch (_) {
    return null;
  }
}

async function svgToPngDataUrl(svgDataUrl, height) {
  const img = new Image();
  img.src = svgDataUrl;
  await img.decode();
  const ratio = (img.naturalWidth || 1) / (img.naturalHeight || 1);
  const canvas = document.createElement('canvas');
  canvas.height = height;
  canvas.width = Math.round(height * ratio);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

async function sameOriginRasterDataUrl(path, height) {
  const key = `${path}@${height}`;
  const cached = svgAssetCache.get(key);
  if (cached) return cached;
  const svgUrl = await sameOriginSvgDataUrl(path);
  if (!svgUrl) return null;
  try {
    const pngUrl = await svgToPngDataUrl(svgUrl, height);
    svgAssetCache.set(key, pngUrl);
    return pngUrl;
  } catch (_) {
    return svgUrl;
  }
}

// 268-byte fallback avatar, inlined — same failure class as the logo, and
// it's the face shown when a profile has no picture.
const DEFAULT_AVATAR_DATA_URL =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KICA8Y2lyY2xlIGN4PSIxNiIgY3k9IjE2IiByPSIxNiIgZmlsbD0iIzM3NDE1MSIvPgogIDxjaXJjbGUgY3g9IjE2IiBjeT0iMTIiIHI9IjUiIGZpbGw9IiM5Q0EzQUYiLz4KICA8cGF0aCBkPSJNNiAyNmMwLTUuNSA0LjUtMTAgMTAtMTBzMTAgNC41IDEwIDEwIiBmaWxsPSIjOUNBM0FGIi8+Cjwvc3ZnPg==';

// Clipboard writes must start inside the user-activation window. The
// capture+upload work between click and writeText can outlast it, and the
// browser then denies the write with a NotAllowedError about focus or
// "lack of user activation". Starting the write synchronously with a
// promise payload (ClipboardItem) keeps the activation alive for the slow
// path; writeText stays the fallback where ClipboardItem is missing.
function writeClipboardWhenReady(textPromise) {
  if (typeof ClipboardItem === 'undefined') {
    return textPromise.then((t) => navigator.clipboard.writeText(t));
  }
  return navigator.clipboard.write([
    new ClipboardItem({ 'text/plain': textPromise }),
  ]);
}

export default {
  name: 'ZombieCheck',
  components: { ProfileSearchInput, NoteReviewModal },
  props: {
    // When embedded (landing "Zombie Tools" block) the host owns the search
    // input; the component then only renders the Check button's outcome.
    hideInput: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      inputValue: '',
      selectedProfile: null,
      checking: false,
      progress: '',
      error: null,
      result: null,
      // Share flow state. uploadedImageUrl caches the Blossom URL for the
      // current result so repeated share actions don't re-upload.
      shareBusy: false,
      shareStatus: '',
      shareStatusKind: null, // 'success' | 'error' | null
      shareIncludeImage: true,
      // Mutable-style review step: the exact note is previewed and nothing
      // is signed until the user confirms in the modal.
      noteReview: {
        show: false,
        posting: false,
        error: null,
        content: '',
        tags: [],
        previewImageUrl: null,
        subjectNpub: '',
        subjectName: '',
      },
      copiedNoteText: false,
      copiedDirectLink: false,
      uploadedImageUrl: null,
      shareBlob: null,
      copiedImageLink: false,
      publishedNoteId: null,
    };
  },
  computed: {
    canPublishNotes() {
      // Either a signing method is already live, or a NIP-07 extension is
      // present and can be connected on demand by publishTextNote().
      return (
        nostrService.isSigningReady() ||
        (nostrService.signingMethod === 'nip07' &&
          typeof window.nostr !== 'undefined')
      );
    },
    signedInNpub() {
      const pk = nostrService.publicKey;
      if (!pk) return '';
      try {
        return nip19.npubEncode(pk);
      } catch (_) {
        return '';
      }
    },
    directLink() {
      const npub = this.result?.profile?.npub;
      return `https://plebsvszombies.cc/zombiecheck${npub ? `?npub=${npub}` : ''}`;
    },
    noteReviewAuthorName() {
      const p = nostrService.userProfile;
      return p?.display_name || p?.name || 'You';
    },
    noteReviewAuthorPicture() {
      return nostrService.userProfile?.picture || '';
    },
  },
  mounted() {
    // Deep link: /zombiecheck?npub=… (or ?q=…) pre-fills the search and
    // auto-runs the check, so a shared link replays the check live.
    const query = this.$route?.query || {};
    const shared = String(query.npub || query.q || '').trim();
    if (shared) {
      this.inputValue = shared;
      this.$refs.searchInput?.setValue(shared);
      this.check();
    }
  },
  methods: {
    checkMe() {
      if (!this.signedInNpub || this.checking) return;
      this.selectedProfile = null;
      this.inputValue = this.signedInNpub;
      this.$refs.searchInput?.setValue(this.signedInNpub);
      this.check();
    },
    onInputChanged(value) {
      this.inputValue = value;
      // Clear stale dropdown selection whenever the user edits or pastes a
      // different value, otherwise clicking Check silently re-checks the
      // previously selected profile.
      if (this.selectedProfile) {
        const selectedLabel = (
          this.selectedProfile.display_name ||
          this.selectedProfile.name ||
          this.selectedProfile.npub ||
          ''
        ).trim();
        if (value !== selectedLabel && value !== this.selectedProfile.npub) {
          this.selectedProfile = null;
        }
      }
    },
    pickBestUsernameMatch(raw, results) {
      if (!results || results.length === 0) return null;
      const q = raw.trim().toLowerCase().replace(/^@/, '');
      const nonBridged = results.filter(
        (p) => !(p.nip05 || '').toLowerCase().includes('mostr.pub'),
      );
      const pool = nonBridged.length > 0 ? nonBridged : results;
      const exact = pool.find((p) => {
        const name = (p.name || '').trim().toLowerCase();
        const displayName = (p.display_name || '').trim().toLowerCase();
        const nip05 = (p.nip05 || '').trim().toLowerCase();
        const nip05Local = nip05.split('@')[0];
        return (
          name === q ||
          displayName === q ||
          nip05 === q ||
          (nip05Local && nip05Local === q)
        );
      });
      return exact || pool[0];
    },
    // Programmatic entry point for embedded use (landing Zombie Tools):
    // resolves via the host-selected profile and runs the full check.
    async runCheckOn(profile) {
      this.selectedProfile = profile;
      await this.check(profile);
    },
    async runCheckOnValue(value) {
      this.selectedProfile = null;
      this.$refs.searchInput?.setValue(value);
      await this.check();
    },
    onProfileSelected(profile) {
      this.selectedProfile = profile;
      // A dropdown selection is a deliberate pick — run the check immediately.
      this.check(profile);
    },
    async check(profileArg = null) {
      this.error = null;
      this.result = null;
      this.clearShareState();
      this.checking = true;
      this.progress = 'Resolving profile…';

      try {
        let profile = profileArg || this.selectedProfile;

        // No dropdown selection — validate/fetch from the raw input (npub paste).
        if (!profile) {
          const res = await this.$refs.searchInput.validateAndFetch();
          if (!res.valid) {
            // Plain username (the dashboard's More Tools box passes names
            // through ?q=, which can't use the dropdown) — resolve the best
            // profile-search match instead of bouncing the user.
            const raw = this.inputValue.trim();
            if (raw && !this.$refs.searchInput.looksLikeIdentifier(raw)) {
              const results = await profileSearchService.debouncedSearch(raw, 15);
              profile = this.pickBestUsernameMatch(raw, results);
            }
            if (!profile) {
              this.error = res.error;
              return;
            }
          }
          profile = profile || res.profile;
        }

        const hex = profile.pubkey;
        const relayHints = Array.isArray(profile.relayHints)
          ? profile.relayHints
          : [];
        this.progress = 'Scanning relays for activity…';

        const [activity, profileMap] = await Promise.all([
          nostrService.getProfileActivityDeep(
            hex,
            10,
            (stage) => {
              this.progress = stage;
            },
            { relayHints },
          ),
          nostrService.getProfileMetadata([hex]),
        ]);

        // No relay answered — that's a network failure, not a dead account.
        // Reporting a zombie here would be a false positive.
        if (!activity.reachable) {
          this.error =
            "Could not reach any relay to check this user. Check your connection and try again.";
          return;
        }

        // Prefer freshly-fetched metadata for display, fall back to search result.
        const meta = profileMap.get(hex) || {};

        // A verified kind-0 profile event fetched by getProfileMetadata is
        // itself a signed liveness event; fold it in if it's newer than what
        // the activity scan saw so a recent profile update is never missed.
        const events = [...(activity.events || [])];
        if (
          meta.lastSeen &&
          (!events.length || meta.lastSeen > (events[0].created_at || 0))
        ) {
          events.unshift({
            id: `profile:${hex}:${meta.lastSeen}`,
            kind: 0,
            created_at: meta.lastSeen,
            pubkey: hex,
          });
        }

        const activityMap = new Map([[hex, events]]);
        const zombies = zombieService.classifyZombies(activityMap, profileMap);

        // Find which bucket this pubkey landed in.
        let category = null;
        let info = null;
        for (const cat of ['burned', 'ancient', 'rotting', 'fresh', 'active']) {
          const entry = (zombies[cat] || []).find((z) => z.pubkey === hex);
          if (entry) {
            category = cat;
            info = entry;
            break;
          }
        }

        if (!category) {
          this.error = 'Could not classify this user. Try again.';
          return;
        }

        const displayProfile = {
          pubkey: hex,
          npub: profile.npub || meta.npub,
          picture: meta.picture || profile.picture,
          name: meta.name || profile.name,
          display_name: meta.display_name || profile.display_name,
        };

        const relaysQueried = Array.isArray(activity.relaysQueried)
          ? activity.relaysQueried.length
          : 0;

        this.result = this.buildResult(
          category,
          info,
          displayProfile,
          meta,
          relaysQueried,
        );
      } catch (e) {
        console.error('Zombie Check failed:', e);
        this.error = e?.message || 'Failed to check this user. Try again.';
      } finally {
        this.checking = false;
        this.progress = '';
      }
    },
    buildResult(category, info, profile, meta = {}, relaysQueried = 0) {
      const days = info.daysSinceActivity;

      // Display-only refinement: the core classifier (used by the hunt) lumps
      // everyone under 120 days into "active". For the wellness check we split
      // that bucket — anyone quiet for 2+ months gets a softer "possible
      // infection" warning rather than a clean bill of health. The underlying
      // zombie thresholds are untouched.
      let displayCategory = category;
      if (category === 'active' && days != null && days >= 60) {
        displayCategory = 'infected';
      }

      const display = CATEGORY_DISPLAY[displayCategory] || CATEGORY_DISPLAY.ancient;

      let detail;
      if (category === 'burned') {
        detail = 'This account has been marked as deleted.';
      } else if (displayCategory === 'infected') {
        detail = `Quiet for ${this.formatGone(days)}. Has anyone done a welfare check lately?`;
      } else if (category === 'active') {
        detail = days != null
          ? `Active — last seen ${this.formatGone(days)} ago.`
          : 'Active recently.';
      } else if (days == null) {
        // The lookup is no longer capped at a year, so this really does mean
        // nothing turned up anywhere we looked.
        detail = 'No activity found on any relay we checked.';
      } else {
        detail = `Gone for ${this.formatGone(days)}.`;
      }

      return {
        ...display,
        iconSrc: display.icon || null,
        detail,
        deletionStatus: this.buildDeletionStatus(meta),
        profile,
        displayName: profile.display_name || profile.name || 'Anonymous',
        lastSeenDate: info.lastActivity
          ? format(new Date(info.lastActivity * 1000), 'PP')
          : null,
        relaysQueried,
      };
    },
    buildDeletionStatus(meta) {
      if (meta.deleted) {
        const markedAt = meta.deletionTimeline?.markedDeletedAt ?? meta.firstMarkedDeletedAt;
        const deletedDays = markedAt != null
          ? Math.floor((Date.now() / 1000 - markedAt) / 86400)
          : null;
        return {
          ...DELETION_STATUS_STYLE.current,
          text: deletedDays != null
            ? `This profile is currently flagged as deleted (marked deleted ${this.formatGone(deletedDays)} ago).`
            : 'This profile is currently flagged as deleted.',
        };
      }
      if (meta.everMarkedDeleted) {
        return {
          ...DELETION_STATUS_STYLE.past,
          text: 'A past deletion request was found in this profile\'s history, but it looks like it has since been restored.',
        };
      }
      return {
        ...DELETION_STATUS_STYLE.none,
        text: 'No deletion request found.',
      };
    },
    formatGone(days) {
      if (days == null) return null;
      if (days < 1) return 'less than a day';
      if (days < 30) return `${days} day${days === 1 ? '' : 's'}`;
      if (days < 365) {
        const months = Math.floor(days / 30);
        return `${months} month${months === 1 ? '' : 's'}`;
      }
      const years = Math.floor(days / 365);
      const remMonths = Math.floor((days % 365) / 30);
      const yearStr = `${years} year${years === 1 ? '' : 's'}`;
      return remMonths > 0
        ? `${yearStr}, ${remMonths} month${remMonths === 1 ? '' : 's'}`
        : yearStr;
    },
    shortNpub(npub) {
      if (!npub) return '';
      return `${npub.slice(0, 12)}…${npub.slice(-6)}`;
    },
    onAvatarError(event) {
      event.target.src = '/default-avatar.svg';
    },
    clearShareState() {
      this.shareBusy = false;
      this.shareStatus = '';
      this.shareStatusKind = null;
      this.copiedNoteText = false;
      this.copiedDirectLink = false;
      this.uploadedImageUrl = null;
      this.shareBlob = null;
      this.copiedImageLink = false;
      this.publishedNoteId = null;
    },
    // The shared PNG is captured from an off-screen frame with its own opaque
    // background (html2canvas can't capture display:none elements, so it parks
    // at -10000px). The visible card is cloned into the verdict slot —
    // capture-hostile styling is fixed up on the clone: `truncate`
    // (overflow:hidden) clips text bottoms in html2canvas output, and the
    // byline logo is nudged down onto html2canvas's drawn text baseline.
    prepareCardClone() {
      const clone = this.$refs.resultCard.cloneNode(true);
      clone.removeAttribute('id');
      clone.classList.remove('mt-6');
      clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      clone.querySelectorAll('.truncate').forEach((n) => {
        n.classList.remove('truncate');
        n.style.overflow = 'visible';
        n.style.whiteSpace = 'normal';
        n.style.overflowWrap = 'anywhere';
      });
      const byline = clone.querySelector('.border-t');
      byline?.querySelectorAll('img').forEach((img) => {
        img.style.position = 'relative';
        img.style.top = '0.5em';
      });
      return clone;
    },
    async captureResultCard() {
      if (!this.$refs.resultCard) {
        throw new Error('Result card is not rendered.');
      }
      // Inline every SVG as a rasterized PNG/data URL so html2canvas never
      // drops them on a second network round-trip.
      const frameWordmark = this.$refs.shareWordmark;
      if (frameWordmark) {
        const wordmark = await sameOriginRasterDataUrl('/zombie_check_wordmark.svg', 160);
        if (wordmark) frameWordmark.src = wordmark;
      }
      const pvzLogo = await sameOriginRasterDataUrl('/logo.svg', 64);
      const heartSvg = await sameOriginRasterDataUrl('/heart-anatomical.svg', 128);
      const verdictSlot = this.$refs.shareVerdict;
      verdictSlot.innerHTML = '';
      const clone = this.prepareCardClone();
      // Proxied data-URL avatar: html2canvas cannot read pixels back from a
      // cross-origin image, and a tainted canvas would fail later at toBlob
      // with no useful error. Falls back to the inlined default avatar.
      const picture = this.result.profile.picture;
      const proxied = picture ? await loadImageAsBase64(picture) : null;
      clone.querySelectorAll('img').forEach((img) => {
        const src = img.getAttribute('src') || '';
        if (src.includes('logo.svg') && pvzLogo) {
          img.src = pvzLogo;
        } else if (src.includes('heart-anatomical.svg') && heartSvg) {
          img.src = heartSvg;
        } else if (!src.startsWith('data:')) {
          img.src = proxied || DEFAULT_AVATAR_DATA_URL;
        }
      });
      verdictSlot.appendChild(clone);
      // Let fonts, avatar decode, and layout settle before rasterizing.
      await this.$nextTick();
      if (document.fonts && document.fonts.ready) {
        try { await document.fonts.ready; } catch (_) {}
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      const canvas = await html2canvas(this.$refs.shareFrameCard, {
        width: 540,
        height: 540,
        scale: 2,
        useCORS: true,
        backgroundColor: null,
        logging: false,
      });
      return await canvasToBlob(canvas);
    },
    async getShareBlob() {
      if (!this.shareBlob) {
        this.shareBlob = await this.captureResultCard();
      }
      return this.shareBlob;
    },
    async ensureShareImage() {
      if (this.uploadedImageUrl) return this.uploadedImageUrl;
      const blob = await this.getShareBlob();
      const filename = `zombie-check-${(this.result.profile.npub || 'result').slice(0, 20)}.png`;
      // Sign the BUD-01 upload auth with the user's identity when one is
      // ready; otherwise upload anonymously with a throwaway key — either
      // way the visitor is prompted at most once.
      const signer = nostrService.isSigningReady()
        ? { signEvent: (e) => nostrService.signEventWithCurrentMethod(e) }
        : undefined;
      const res = await uploadImageToBlossom({ blob, filename, signer });
      this.uploadedImageUrl = res.url;
      return res.url;
    },
    async shareAsNote() {
      if (!this.result || this.shareBusy) return;
      // Publishing is signed-in territory; unsigned visitors have the hint
      // and the Copy Note Text button instead.
      if (!this.canPublishNotes) return;
      // Mutable-style review step: render the local card for the preview and
      // open the modal. Nothing is signed here — the image upload and the
      // publish happen only when the user confirms.
      this.shareBusy = true;
      this.shareStatus = this.shareIncludeImage ? 'Rendering preview…' : '';
      this.shareStatusKind = null;
      this.publishedNoteId = null;
      try {
        const blob = this.shareIncludeImage ? await this.getShareBlob() : null;
        const { content, tags } = buildShareNote(this.result, { imageUrl: null });
        this.noteReview = {
          show: true,
          posting: false,
          error: null,
          content,
          tags,
          previewImageUrl: blob ? URL.createObjectURL(blob) : null,
          subjectNpub: this.result.profile?.npub || '',
          subjectName: this.result.displayName || this.result.profile?.name || 'Anonymous',
        };
        this.shareStatus = '';
      } catch (e) {
        console.error('Note preview failed:', e);
        this.shareStatusKind = 'error';
        this.shareStatus = e?.message || 'Could not render the preview. Try again.';
      } finally {
        this.shareBusy = false;
      }
    },
    closeNoteReview() {
      if (this.noteReview.previewImageUrl) {
        URL.revokeObjectURL(this.noteReview.previewImageUrl);
      }
      this.noteReview = {
        show: false,
        posting: false,
        error: null,
        content: '',
        tags: [],
        previewImageUrl: null,
        subjectNpub: '',
        subjectName: '',
      };
    },
    async confirmShareNote() {
      if (!this.noteReview.show || this.noteReview.posting) return;
      this.noteReview.posting = true;
      this.noteReview.error = null;
      try {
        const imageUrl = this.shareIncludeImage ? await this.ensureShareImage() : null;
        const { content, tags } = buildShareNote(this.result, { imageUrl });

        const res = await nostrService.publishTextNote(content, tags);
        if (!res.success) {
          throw new Error('Failed to publish to any relays. Try again.');
        }
        this.publishedNoteId = nip19.noteEncode(res.eventId);
        this.shareStatusKind = 'success';
        this.shareStatus = `Note published to ${res.publishedToRelays} relay${res.publishedToRelays === 1 ? '' : 's'}!`;
        this.closeNoteReview();
      } catch (e) {
        console.error('Share as note failed:', e);
        // Stay in the modal with the reason; Back/Post remain available.
        this.noteReview.posting = false;
        this.noteReview.error = e?.message || 'Sharing failed. Try again.';
      }
    },
    async copyNoteText() {
      if (!this.result || this.shareBusy) return;
      // With "Include image link" on, the card is rendered, uploaded to
      // Blossom, and its URL attaches at the end of the text — so the pasted
      // note carries the image without any manual attaching. The upload is
      // cached and shared with the other share actions.
      this.shareBusy = true;
      this.shareStatusKind = null;
      this.publishedNoteId = null;
      if (this.shareIncludeImage) this.shareStatus = 'Uploading image…';
      try {
        // The clipboard write is initiated synchronously (see
        // writeClipboardWhenReady) — only the text resolution is async.
        const textPromise = (async () => {
          const imageUrl = this.shareIncludeImage ? await this.ensureShareImage() : null;
          return buildShareNote(this.result, { imageUrl }).content;
        })();
        await writeClipboardWhenReady(textPromise);
        this.copiedNoteText = true;
        this.shareStatus = '';
        setTimeout(() => {
          this.copiedNoteText = false;
        }, 2000);
      } catch (e) {
        console.error('Note text copy failed:', e);
        this.shareStatusKind = 'error';
        this.shareStatus = e?.message || 'Could not copy the note text. Try again.';
      } finally {
        this.shareBusy = false;
      }
    },
    async copyDirectLink() {
      try {
        await writeClipboardWhenReady(Promise.resolve(this.directLink));
        this.copiedDirectLink = true;
        setTimeout(() => {
          this.copiedDirectLink = false;
        }, 2000);
      } catch (_) {
        // Focus-fallback: select it so a manual Ctrl/Cmd-C still works.
      }
    },
    async downloadImage() {
      if (!this.result || this.shareBusy) return;
      this.shareBusy = true;
      this.shareStatus = 'Rendering image…';
      this.shareStatusKind = null;
      try {
        const blob = await this.getShareBlob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = `zombie-check-${(this.result.profile.npub || 'result').slice(0, 20)}.png`;
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
        this.shareStatus = '';
      } catch (e) {
        console.error('Image download failed:', e);
        this.shareStatusKind = 'error';
        this.shareStatus = e?.message || 'Could not render the image. Try again.';
      } finally {
        this.shareBusy = false;
      }
    },
    async copyImageLink() {
      if (!this.result || this.shareBusy) return;
      this.shareBusy = true;
      this.shareStatus = 'Uploading image…';
      this.shareStatusKind = null;
      try {
        // Same activation rule as copyNoteText: the upload is the async
        // part; the write itself starts at click time.
        await writeClipboardWhenReady(this.ensureShareImage());
        this.copiedImageLink = true;
        this.shareStatus = '';
        setTimeout(() => {
          this.copiedImageLink = false;
        }, 2000);
      } catch (e) {
        console.error('Image link copy failed:', e);
        this.shareStatusKind = 'error';
        this.shareStatus = e?.message || 'Upload failed. Try again.';
      } finally {
        this.shareBusy = false;
      }
    },
    reset() {
      this.result = null;
      this.error = null;
      this.selectedProfile = null;
      this.inputValue = '';
      this.clearShareState();
      this.$refs.searchInput?.clear();
    },
  },
};
</script>

<style scoped>
/* "lub-dub" heartbeat — two quick beats, then a rest */
@keyframes heartbeat {
  0%   { transform: scale(1); }
  14%  { transform: scale(1.12); }
  28%  { transform: scale(1); }
  42%  { transform: scale(1.12); }
  56%  { transform: scale(1); }
  100% { transform: scale(1); }
}
.animate-heartbeat {
  animation: heartbeat 1.5s ease-in-out infinite;
  transform-origin: center;
}
@media (prefers-reduced-motion: reduce) {
  .animate-heartbeat { animation: none; }
}
</style>
