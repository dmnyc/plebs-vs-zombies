<template>
  <!-- Teleported to <body>: same reasoning as ConfirmModal — a caller inside
       a .card would make backdrop-filter size the fixed overlay to the card. -->
  <Teleport to="body">
    <Transition name="modal" :duration="300">
      <div
        v-if="show"
        class="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4"
        @click="handleBackdrop"
      >
        <div
          class="bg-zombie-dark border border-gray-700 rounded-lg p-4 sm:p-6 max-w-md w-full max-h-[85vh] overflow-y-auto"
          @click.stop
        >
          <p class="text-xs text-gray-500 mb-3">Nothing posts until you confirm.</p>

          <!-- The note as a client will show it: renders the same text that
               gets signed, so what people confirm is what gets posted. -->
          <NotePreview
            :content="content"
            :tags="tags"
            :subject-npub="subjectNpub"
            :subject-name="subjectName"
            :mention-names="mentionNames"
            :author-name="authorName"
            :author-picture="authorPicture"
            :preview-image-url="previewImageUrl"
            :footnote="footnote"
          />

          <p
            v-if="error"
            class="mt-3 p-3 bg-red-900/30 border border-red-700 rounded-lg text-sm text-red-300"
          >
            {{ error }}
          </p>

          <div class="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3 mt-4">
            <button
              type="button"
              :disabled="posting"
              class="btn-tertiary flex-1 flex items-center justify-center gap-2"
              @click="$emit('back')"
            >
              ← Back
            </button>
            <button
              type="button"
              :disabled="posting"
              class="btn-primary flex-1 flex items-center justify-center gap-2"
              @click="$emit('confirm')"
            >
              <span v-if="posting" class="spinner-sm inline-block"></span>
              <span>{{ posting ? (postingLabel || 'Posting…') : (confirmLabel || 'Post to Nostr') }}</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script>
import NotePreview from './NotePreview.vue';

// Port of Mutable's NoteReview/NotePreview confirm step: the exact note text
// that will be signed, drawn the way a client shows it (mentions, hashtags,
// URLs, attached image), a summary of what rides along, and Back / Post.
// Nothing is signed or published until the host acts on `confirm`.
export default {
  name: 'NoteReviewModal',
  components: { NotePreview },
  props: {
    show: { type: Boolean, default: false },
    content: { type: String, required: true },
    tags: { type: Array, default: () => [] },
    // Display name for the note's nostr: mention; unknown mentions fall
    // back to a shortened key.
    subjectNpub: { type: String, default: '' },
    subjectName: { type: String, default: '' },
    // Names for nostr:npub mentions found in the content; unknown ones fall
    // back to a shortened key.
    mentionNames: { type: Object, default: () => ({}) },
    authorName: { type: String, default: 'You' },
    authorPicture: { type: String, default: '' },
    // Local preview of the note's attached image; the real upload happens
    // on publish, so this never changes what gets signed.
    previewImageUrl: { type: String, default: '' },
    posting: { type: Boolean, default: false },
    postingLabel: { type: String, default: 'Posting…' },
    confirmLabel: { type: String, default: 'Post to Nostr' },
    footnote: { type: String, default: '' },
    error: { type: String, default: '' },
  },
  emits: ['back', 'confirm'],
  methods: {
    handleBackdrop() {
      if (!this.posting) this.$emit('back');
    },
  },
};
</script>
