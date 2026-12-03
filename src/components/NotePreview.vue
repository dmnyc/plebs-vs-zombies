<template>
  <div>
    <!-- The note as a Nostr client will show it: renders the exact text that
         gets signed (mentions, hashtags, URLs, attached image), so what people
         see here is what gets posted. -->
    <div :class="['rounded-xl border border-gray-700 p-3.5 sm:p-4 text-left', cardClass]">
      <div class="flex items-center gap-2.5 mb-2.5">
        <img
          v-if="authorPicture"
          :src="authorPicture"
          alt=""
          class="w-8 h-8 rounded-full object-cover bg-gray-700 flex-shrink-0"
          @error="$event.target.style.display = 'none'"
        />
        <div
          v-else
          class="w-8 h-8 rounded-full bg-gray-600 flex items-center justify-center text-gray-300 text-sm font-medium flex-shrink-0"
        >
          {{ (authorName || 'U').charAt(0).toUpperCase() }}
        </div>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-gray-200 truncate leading-tight">
            {{ authorName || 'You' }}
          </p>
          <p class="text-xs text-gray-500 leading-tight">now · via Plebs vs. Zombies</p>
        </div>
      </div>

      <div class="text-[15px] leading-relaxed text-gray-200 whitespace-pre-wrap break-words">
        <template v-for="(part, i) in contentParts" :key="i">
          <span v-if="part.type === 'mention'" class="text-zombie-green font-medium">{{ part.value }}</span>
          <span v-else-if="part.type === 'hashtag'" class="text-zombie-green">{{ part.value }}</span>
          <span v-else-if="part.type === 'url'" class="text-zombie-green underline break-all">{{ part.value }}</span>
          <span v-else>{{ part.value }}</span>
        </template>
      </div>

      <img
        v-if="previewImageUrl"
        :src="previewImageUrl"
        alt="Card attached to the note"
        class="mt-3 w-full rounded-lg border border-gray-700"
      />
    </div>

    <div v-if="hashtagChips.length || footnotes.length" class="mt-3 space-y-2 text-left">
      <div v-if="hashtagChips.length" class="flex flex-wrap gap-1.5">
        <span
          v-for="tag in hashtagChips"
          :key="tag"
          class="px-2 py-px rounded-full bg-zombie-green/15 text-xs font-semibold text-zombie-green"
        >
          {{ tag }}
        </span>
      </div>
      <p v-if="footnotes.length" class="text-xs text-gray-500">
        {{ footnotes.join(' ') }}
      </p>
    </div>
  </div>
</template>

<script>
const SEGMENT_RE = /(nostr:[a-zA-Z0-9]+|https?:\/\/[^\s]+|#[A-Za-z0-9_]+)/g;

export default {
  name: 'NotePreview',
  props: {
    content: { type: String, required: true },
    tags: { type: Array, default: () => [] },
    // Display name for a single subject nostr: mention; unknown mentions fall
    // back to a shortened key.
    subjectNpub: { type: String, default: '' },
    subjectName: { type: String, default: '' },
    // Map of npub -> display name for nostr:npub mentions found in content.
    mentionNames: { type: Object, default: () => ({}) },
    authorName: { type: String, default: 'You' },
    authorPicture: { type: String, default: '' },
    // Optional local preview of an attached image.
    previewImageUrl: { type: String, default: '' },
    footnote: { type: String, default: '' },
    showMentionNotice: { type: Boolean, default: true },
    cardClass: { type: String, default: 'bg-gray-800' },
  },
  computed: {
    contentParts() {
      const parts = [];
      let last = 0;
      let match;
      SEGMENT_RE.lastIndex = 0;
      while ((match = SEGMENT_RE.exec(this.content)) !== null) {
        if (match.index > last) {
          parts.push({ type: 'text', value: this.content.slice(last, match.index) });
        }
        const token = match[0];
        if (token.startsWith('nostr:')) {
          const ref = token.slice(6);
          const label =
            this.mentionNames[ref] ||
            (ref === this.subjectNpub && this.subjectName) ||
            `${ref.slice(0, 10)}…${ref.slice(-4)}`;
          parts.push({ type: 'mention', value: `@${label}` });
        } else if (token.startsWith('#')) {
          parts.push({ type: 'hashtag', value: token });
        } else {
          parts.push({ type: 'url', value: token });
        }
        last = match.index + token.length;
      }
      if (last < this.content.length) {
        parts.push({ type: 'text', value: this.content.slice(last) });
      }
      return parts;
    },
    hashtagChips() {
      const inlineTags = new Set(
        this.contentParts
          .filter((p) => p.type === 'hashtag')
          .map((p) => p.value.toLowerCase()),
      );
      return [...new Set(this.tags.filter((t) => t[0] === 't').map((t) => `#${t[1]}`))]
        .filter((chip) => !inlineTags.has(chip.toLowerCase()));
    },
    footnotes() {
      const lines = [];
      if (this.showMentionNotice && this.tags.some((t) => t[0] === 'p')) {
        lines.push('Notifies anyone mentioned.');
      }
      if (this.footnote) lines.push(this.footnote);
      return lines;
    },
  },
};
</script>
