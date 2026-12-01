<template>
  <div>
    <!-- Scout Mode Header -->
    <div class="card mb-6 bg-gradient-to-r from-yellow-900/20 to-orange-900/20 border-yellow-600/30 animate-fade-up">
      <!-- Header row with title and buttons -->
      <div class="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="text-3xl flex-shrink-0 animate-wobble-hover">👁️</div>
          <h2 class="page-title text-yellow-400 !mb-0 truncate">Scout Mode</h2>
        </div>
        <div class="flex items-center gap-3 sm:flex-shrink-0">
          <button 
            @click="showScoutNewUser" 
            class="btn-secondary text-sm w-full sm:w-auto whitespace-nowrap"
            :class="{'opacity-50 cursor-not-allowed': scanning}"
            :disabled="scanning"
          >
            {{ hasScoutTarget ? 'Scout Different User' : 'Scout a User' }}
          </button>
        </div>
      </div>
      
      <!-- User info section (only once a target is set) -->
      <div v-if="hasScoutTarget" class="flex items-center gap-3">
        <!-- Target User Avatar -->
        <div class="flex-shrink-0">
          <img 
            v-if="scoutTarget.picture" 
            :src="scoutTarget.picture" 
            :alt="targetUsername"
            class="w-8 h-8 rounded-full object-cover"
            @error="$event.target.style.display='none'"
          >
          <div 
            v-else 
            class="w-8 h-8 rounded-full bg-gray-600 flex items-center justify-center text-gray-300 text-xs font-medium"
          >
            {{ (targetUsername || 'U').charAt(0).toUpperCase() }}
          </div>
        </div>
        <!-- Analyzing text with username and link -->
        <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-gray-400 min-w-0">
          <span class="flex-shrink-0">Analyzing</span>
          <span class="font-bold text-white truncate max-w-full">{{ targetUsername || targetDisplay }}</span>
          <a 
            :href="getNostrProfileUrl(scoutTarget.pubkey)" 
            target="_blank" 
            class="text-purple-400 hover:text-purple-300 text-sm flex-shrink-0"
          >
            profile ↗
          </a>
        </div>
      </div>
    </div>

    <!-- Scout New User Modal -->
    <Transition name="modal">
    <div
      v-if="showNewUserModal"
      class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      @click="showNewUserModal = false"
    >
      <div class="modal-panel bg-zombie-dark border border-gray-700 rounded-lg p-5 sm:p-6 pb-8 sm:pb-10 max-w-md w-full max-h-[90vh] overflow-y-auto" @click.stop>
        <h3 class="text-lg font-medium text-yellow-400 mb-4">👁️ Scout New User</h3>
        
        <div class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-300 mb-2">
              Search for a user to scout:
            </label>
            <ProfileSearchInput
              ref="scoutInput"
              placeholder="Search by username or paste npub/nprofile/hex..."
              :auto-focus="true"
              @profile-selected="handleProfileSelected"
            />
          </div>

          <div class="flex flex-wrap sm:flex-nowrap gap-2">
            <button
              @click="showNewUserModal = false"
              class="btn-secondary flex-1"
            >
              Cancel
            </button>
            <button
              @click="scoutNewUser"
              :disabled="!selectedProfile || processingNewUser"
              class="btn-scout flex-1"
              :class="{'opacity-50 cursor-not-allowed': !selectedProfile || processingNewUser}"
            >
              <span v-if="processingNewUser">⏳ Processing...</span>
              <span v-else>Start Scouting</span>
            </button>
          </div>
        </div>
      </div>
    </div>
    </Transition>

    <!-- Scanning Progress -->
    <div v-if="scanning" class="card mb-6 p-4 sm:p-8 animate-fade-up">
      <div class="flex flex-col">
        <h3 class="text-xl sm:text-3xl mb-5 text-center text-yellow-400 flex items-center justify-center gap-2 flex-wrap">
          <span class="animate-lurch">👁️</span>
          <span class="break-words">Scouting {{ targetDisplay }}...</span>
        </h3>

        <!-- Progress Bar -->
        <div class="mb-6">
          <div class="flex justify-between items-center text-sm sm:text-lg text-gray-200 mb-3 gap-2">
            <span class="truncate flex-1 min-w-0">{{ scanProgress.stage || 'Initializing scout...' }}</span>
            <span class="flex-shrink-0 font-mono whitespace-nowrap">{{ scanProgress.processed || 0 }} / {{ scanProgress.total || 0 }}<span v-if="scanProgress.total > 0">&nbsp;·&nbsp;{{ Math.round((scanProgress.processed || 0) / scanProgress.total * 100) }}%</span></span>
          </div>
          <div class="w-full bg-gray-700 rounded-full h-4 sm:h-5 overflow-hidden">
            <div
              class="bg-yellow-400 h-4 sm:h-5 rounded-full transition-all duration-300 progress-animated shadow-[0_0_10px_rgba(250,204,21,0.45)]"
              :style="{ width: scanProgress.total > 0 ? Math.min(100, (scanProgress.processed / scanProgress.total * 100)) + '%' : '0%' }"
            ></div>
          </div>
          
          <!-- Follow count explanation -->
          <div class="text-right mt-2">
            <button 
              @click="showFollowCountModal = true"
              class="text-xs text-gray-400 hover:text-gray-300 underline cursor-pointer"
            >
              Follow count explanation
            </button>
          </div>
        </div>
        
        <!-- Current Processing Info -->
        <div class="flex flex-col justify-center space-y-4 mb-6">
          <div class="text-sm text-gray-300 break-all text-center min-h-[2.5rem] flex items-center justify-center">
            <span v-if="scanProgress.currentNpub">
              <span class="text-gray-400">Processing: </span>
              <span class="font-mono text-xs sm:text-sm">{{ formatPubkeyForProgress(scanProgress.currentNpub) }}</span>
            </span>
            <span v-else>&nbsp;</span>
          </div>
          
          <div class="text-center">
            <div class="spinner-md border-yellow-400"></div>
          </div>
        </div>
        
        <div class="text-center">
          <button 
            @click="stopScan" 
            class="btn-danger px-6 py-2"
          >
            Stop Scout
          </button>
        </div>
      </div>
    </div>



    <!-- Scout Results -->
    <div v-else-if="scoutComplete && scoutResults">
      <!-- Results Summary -->
      <div class="card mb-6">
        <h3 class="text-xl mb-4 text-yellow-400">🎯 Scout Report</h3>
        
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div class="bg-gray-800 p-4 rounded-lg text-center">
            <div class="text-2xl font-bold text-blue-400">{{ scoutResults.totalFollows }}</div>
            <div class="text-sm text-gray-400">Total Follows</div>
          </div>
          <div class="bg-gray-800 p-4 rounded-lg text-center">
            <div class="text-2xl font-bold text-red-400">{{ scoutResults.totalZombies }}</div>
            <div class="text-sm text-gray-400">Zombie Follows</div>
          </div>
          <div class="bg-gray-800 p-4 rounded-lg text-center">
            <div class="text-2xl font-bold text-green-400">{{ scoutResults.zombieScore }}%</div>
            <div class="text-sm text-gray-400">Zombie Score™</div>
          </div>
        </div>

        <!-- Zombie Score™ Visualization -->
        <div class="mb-6">
          <h4 class="text-lg font-semibold mb-3">Zombie Score™ Breakdown</h4>
          <div class="flex flex-wrap gap-1 mb-2">
            <span 
              v-for="(square, index) in scoreBarSquares" 
              :key="index" 
              class="text-sm"
              v-html="square"
            >
            </span>
          </div>
          <!-- Labels removed for clarity -->
        </div>

        <!-- Social Share -->
        <div class="bg-gray-800 p-4 rounded-lg">
          <h4 class="text-lg font-semibold mb-3 flex items-center gap-2">
            📢 Share Scout Report
          </h4>
          
          <div class="bg-gray-700 p-3 rounded text-sm font-mono mb-3 whitespace-pre-wrap break-long-strings" v-html="formattedShareMessage"></div>

          <!-- "This is me!" toggle with prominent callout -->
          <div class="mb-4 p-3 bg-yellow-900/20 border border-yellow-600/30 rounded-lg">
            <div class="text-yellow-400 text-sm font-medium mb-2">
              Sharing your own Zombie Score™? Check this box!
            </div>
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <div class="text-yellow-400 text-lg">👉</div>
              <input
                type="checkbox"
                v-model="isMyReport"
                class="w-4 h-4 text-yellow-600 bg-gray-700 border-gray-600 rounded focus:ring-yellow-500 focus:ring-2"
              >
              <span class="text-sm text-gray-300">This is me!</span>
            </label>
          </div>
          
          <div class="flex flex-col sm:flex-row gap-2">
            <!-- Post to Nostr button (only for authenticated users) -->
            <button 
              v-if="isLoggedIn"
              @click="reviewNote"
              :disabled="posting || posted"
              :class="posted ? 'btn-success' : 'btn-primary'"
              class="flex-1 flex items-center justify-center gap-2"
            >
              <span v-if="posting">⏳</span>
              <span v-else-if="posted">✅</span>
              <span v-else>📡</span>
              {{ posting ? 'Posting...' : posted ? 'Posted!' : 'Post to Nostr' }}
            </button>
            
            <!-- Copy button -->
            <button 
              @click="copyShareMessage"
              :class="[
                copied ? 'btn-success' : 'btn-secondary',
                isLoggedIn ? 'flex-1' : 'w-full'
              ]"
              class="flex items-center justify-center gap-2"
            >
              <span v-if="copied">✅</span>
              <span v-else>📋</span>
              {{ copied ? 'Copied!' : 'Copy Share Message' }}
            </button>
          </div>

          <p v-if="postError" class="mt-2 text-xs text-center text-red-400">{{ postError }}</p>
        </div>

        <!-- Export Controls -->
        <div class="bg-gray-800 p-4 rounded-lg mt-4">
          <h4 class="text-lg font-semibold mb-3 flex items-center gap-2">
            📥 Export Zombie List
          </h4>
          <div class="flex flex-wrap justify-center items-center gap-2">
            <button
              @click="exportAsJSON"
              class="text-sm btn-secondary flex items-center gap-1"
              :disabled="scoutResults.totalZombies === 0"
              title="Export zombie list as JSON file"
            >
              <span>📄</span> JSON
            </button>
            <button
              @click="exportAsTXT"
              class="text-sm btn-secondary flex items-center gap-1"
              :disabled="scoutResults.totalZombies === 0"
              title="Export zombie list as TXT file"
            >
              <span>📝</span> TXT
            </button>
          </div>
        </div>
      </div>

      <!-- Detailed Breakdown -->
      <div class="card">
        <h3 class="section-title">Zombie Breakdown</h3>
        
        <div class="space-y-3">
          <!-- Active Users section removed since they don't count as zombies -->

          <!-- Fresh Zombies -->
          <div v-if="scoutResults.breakdown.fresh > 0" class="border border-gray-600 rounded-lg">
            <button 
              @click="toggleSection('fresh')" 
              class="w-full flex justify-between items-center p-3 bg-yellow-800/20 rounded-lg hover:bg-yellow-800/30 transition-colors"
            >
              <span class="text-yellow-400">⚰️ Fresh (120+ days inactive)</span>
              <div class="flex items-center gap-2">
                <span class="font-bold text-lg">{{ scoutResults.breakdown.fresh }}</span>
                <span class="text-sm">{{ expandedSections.fresh ? '▼' : '▶' }}</span>
              </div>
            </button>
            <div v-if="expandedSections.fresh" class="p-3 border-t border-gray-600 bg-gray-800/30">
              <div class="text-sm text-gray-400 mb-2">Sample fresh zombie accounts:</div>
              <div class="space-y-2">
                <div v-for="user in scoutResults.analysisResults.fresh.slice(0, 10)" :key="user.pubkey" class="bg-gray-700 p-3 rounded-lg">
                  <div class="flex items-start gap-3">
                    <!-- Avatar -->
                    <div class="flex-shrink-0">
                      <img 
                        v-if="getUserAvatar(user)" 
                        :src="getUserAvatar(user)" 
                        :alt="getUserDisplayName(user)"
                        class="w-10 h-10 rounded-full object-cover"
                        @error="$event.target.style.display='none'"
                      >
                      <div 
                        v-else 
                        class="w-10 h-10 rounded-full bg-gray-600 flex items-center justify-center text-gray-300 text-sm font-medium"
                      >
                        {{ getUserDisplayName(user).charAt(0).toUpperCase() }}
                      </div>
                    </div>
                    <!-- User Info -->
                    <div class="flex-grow min-w-0">
                      <div class="flex items-center gap-2 mb-1">
                        <div class="font-medium text-white truncate">
                          {{ getUserDisplayName(user) }}
                        </div>
                        <a :href="getNostrProfileUrl(user.pubkey)" target="_blank" class="text-purple-400 hover:text-purple-300 text-xs">
                          profile ↗
                        </a>
                      </div>
                      <div class="font-mono text-xs text-gray-400 truncate">
                        {{ formatPubkeyForDisplay(user.pubkey) }}
                      </div>
                      <div v-if="user.lastActivity" class="text-xs text-yellow-400 mt-1">
                        Last active: {{ formatLastActivity(user.lastActivity) }} ({{ Math.round(user.daysSinceActivity) }} days ago)
                      </div>
                    </div>
                  </div>
                </div>
                <div v-if="scoutResults.analysisResults.fresh.length > 10" class="text-xs text-gray-500 text-center py-2">
                  ... and {{ scoutResults.analysisResults.fresh.length - 10 }} more
                </div>
              </div>
            </div>
          </div>

          <!-- Rotting Zombies -->
          <div v-if="scoutResults.breakdown.rotting > 0" class="border border-gray-600 rounded-lg">
            <button 
              @click="toggleSection('rotting')" 
              class="w-full flex justify-between items-center p-3 bg-orange-800/20 rounded-lg hover:bg-orange-800/30 transition-colors"
            >
              <span class="text-orange-400">🪦 Rotting (180+ days inactive)</span>
              <div class="flex items-center gap-2">
                <span class="font-bold text-lg">{{ scoutResults.breakdown.rotting }}</span>
                <span class="text-sm">{{ expandedSections.rotting ? '▼' : '▶' }}</span>
              </div>
            </button>
            <div v-if="expandedSections.rotting" class="p-3 border-t border-gray-600 bg-gray-800/30">
              <div class="text-sm text-gray-400 mb-2">Sample rotting zombie accounts:</div>
              <div class="space-y-2">
                <div v-for="user in scoutResults.analysisResults.rotting.slice(0, 10)" :key="user.pubkey" class="bg-gray-700 p-3 rounded-lg">
                  <div class="flex items-start justify-between">
                    <div class="flex-grow min-w-0">
                      <div class="flex items-center gap-2 mb-1">
                        <div class="font-medium text-white truncate">
                          {{ getUserDisplayName(user) }}
                        </div>
                        <a :href="getNostrProfileUrl(user.pubkey)" target="_blank" class="text-purple-400 hover:text-purple-300 text-xs">
                          profile ↗
                        </a>
                      </div>
                      <div class="font-mono text-xs text-gray-400 truncate">
                        {{ formatPubkeyForDisplay(user.pubkey) }}
                      </div>
                      <div v-if="user.lastActivity" class="text-xs text-orange-400 mt-1">
                        Last active: {{ formatLastActivity(user.lastActivity) }} ({{ Math.round(user.daysSinceActivity) }} days ago)
                      </div>
                    </div>
                  </div>
                </div>
                <div v-if="scoutResults.analysisResults.rotting.length > 10" class="text-xs text-gray-500 text-center py-2">
                  ... and {{ scoutResults.analysisResults.rotting.length - 10 }} more
                </div>
              </div>
            </div>
          </div>

          <!-- Ancient Zombies -->
          <div v-if="scoutResults.breakdown.ancient > 0" class="border border-gray-600 rounded-lg">
            <button 
              @click="toggleSection('ancient')" 
              class="w-full flex justify-between items-center p-3 bg-red-800/20 rounded-lg hover:bg-red-800/30 transition-colors"
            >
              <span class="text-red-400">💀 Ancient (365+ days inactive)</span>
              <div class="flex items-center gap-2">
                <span class="font-bold text-lg">{{ scoutResults.breakdown.ancient }}</span>
                <span class="text-sm">{{ expandedSections.ancient ? '▼' : '▶' }}</span>
              </div>
            </button>
            <div v-if="expandedSections.ancient" class="p-3 border-t border-gray-600 bg-gray-800/30">
              <div class="text-sm text-gray-400 mb-2">Sample ancient zombie accounts:</div>
              <div class="space-y-2">
                <div v-for="user in scoutResults.analysisResults.ancient.slice(0, 10)" :key="user.pubkey" class="bg-gray-700 p-3 rounded-lg">
                  <div class="flex items-start justify-between">
                    <div class="flex-grow min-w-0">
                      <div class="flex items-center gap-2 mb-1">
                        <div class="font-medium text-white truncate">
                          {{ getUserDisplayName(user) }}
                        </div>
                        <a :href="getNostrProfileUrl(user.pubkey)" target="_blank" class="text-purple-400 hover:text-purple-300 text-xs">
                          profile ↗
                        </a>
                      </div>
                      <div class="font-mono text-xs text-gray-400 truncate">
                        {{ formatPubkeyForDisplay(user.pubkey) }}
                      </div>
                      <div v-if="user.lastActivity" class="text-xs text-red-400 mt-1">
                        Last active: {{ formatLastActivity(user.lastActivity) }} ({{ Math.round(user.daysSinceActivity) }} days ago)
                      </div>
                      <div v-else class="text-xs text-red-400 mt-1">
                        No activity found in last 90 days
                      </div>
                    </div>
                  </div>
                </div>
                <div v-if="scoutResults.analysisResults.ancient.length > 10" class="text-xs text-gray-500 text-center py-2">
                  ... and {{ scoutResults.analysisResults.ancient.length - 10 }} more
                </div>
              </div>
            </div>
          </div>

          <!-- Burned Zombies -->
          <div v-if="scoutResults.breakdown.burned > 0" class="border border-gray-600 rounded-lg">
            <button 
              @click="toggleSection('burned')" 
              class="w-full flex justify-between items-center p-3 bg-red-900/20 rounded-lg hover:bg-red-900/30 transition-colors"
            >
              <span class="text-red-300">🔥 Burned (deleted accounts)</span>
              <div class="flex items-center gap-2">
                <span class="font-bold text-lg">{{ scoutResults.breakdown.burned }}</span>
                <span class="text-sm">{{ expandedSections.burned ? '▼' : '▶' }}</span>
              </div>
            </button>
            <div v-if="expandedSections.burned" class="p-3 border-t border-gray-600 bg-gray-800/30">
              <div class="text-sm text-gray-400 mb-2">Sample burned zombie accounts:</div>
              <div class="space-y-2">
                <div v-for="user in scoutResults.analysisResults.burned.slice(0, 10)" :key="user.pubkey" class="bg-gray-700 p-3 rounded-lg">
                  <div class="flex items-start justify-between">
                    <div class="flex-grow min-w-0">
                      <div class="flex items-center gap-2 mb-1">
                        <div class="font-medium text-white truncate">
                          {{ getUserDisplayName(user) }}
                        </div>
                        <a :href="getNostrProfileUrl(user.pubkey)" target="_blank" class="text-purple-400 hover:text-purple-300 text-xs">
                          profile ↗
                        </a>
                      </div>
                      <div class="font-mono text-xs text-gray-400 truncate">
                        {{ formatPubkeyForDisplay(user.pubkey) }}
                      </div>
                      <div class="text-xs text-red-300 mt-1">
                        🔥 Account deleted (found deletion event)
                      </div>
                    </div>
                  </div>
                </div>
                <div v-if="scoutResults.analysisResults.burned.length > 10" class="text-xs text-gray-500 text-center py-2">
                  ... and {{ scoutResults.analysisResults.burned.length - 10 }} more
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- No Results State -->
    <div v-else-if="scoutComplete && !scoutResults" class="card p-8 text-center">
      <div class="text-6xl mb-4">🤔</div>
      <h3 class="section-title">Unable to Scout User</h3>
      <p class="text-gray-400 mb-6">
        Could not analyze this user's follows. They may have a private profile or no follows to analyze.
      </p>
      <button @click="showScoutNewUser" class="btn-secondary">
        Try Different User
      </button>
    </div>

    <!-- Initial State -->
    <div v-else-if="!scanning && !scoutComplete" class="card p-8 text-center">
      <div class="text-6xl mb-4">👁️</div>
      <h3 class="section-title">Ready to Scout</h3>
      <p class="text-gray-400 mb-6">
        Scout mode will analyze {{ targetDisplay }}'s zombie follows.
      </p>
      <button @click="startScout" class="btn-scout">
        👁️ Begin Scouting
      </button>
    </div>

    <!-- Post Success Modal -->
    <Transition name="modal">
    <div
      v-if="showPostModal"
      class="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50"
      @click.self="showPostModal = false"
    >
      <div class="modal-panel bg-gray-800 border border-gray-600 rounded-lg shadow-2xl max-w-md w-full mx-4">
        <!-- Header -->
        <div class="p-6 border-b border-gray-700">
          <div class="flex items-center justify-between">
            <h2 class="text-2xl font-bold text-purple-400 flex items-center gap-2">
              📡 Scout Report Posted!
            </h2>
            <button
              @click="showPostModal = false"
              class="text-gray-400 hover:text-gray-200 text-2xl"
            >
              ×
            </button>
          </div>
        </div>

        <!-- Content -->
        <div class="p-6 space-y-4">
          <div class="text-center space-y-2">
            <div class="text-4xl">🎯</div>
            <h3 class="text-xl font-bold text-gray-100">
              Successfully shared your Scout report!
            </h3>
            <p class="text-gray-400">
              Your {{ isMyReport ? 'personal' : 'Scout' }} zombie analysis has been posted to Nostr
            </p>
          </div>

          <div class="bg-gray-900 rounded-lg p-4">
            <h4 class="text-lg font-semibold mb-3 text-gray-200">Report Summary:</h4>
            <div class="space-y-2 text-sm">
              <div class="flex justify-between items-center">
                <span class="text-blue-300">Total Follows:</span>
                <span class="font-bold text-lg">{{ scoutResults?.totalFollows || 0 }}</span>
              </div>
              <div class="flex justify-between items-center">
                <span class="text-red-300">Zombies Found:</span>
                <span class="font-bold text-lg">{{ scoutResults?.totalZombies || 0 }}</span>
              </div>
              <div class="flex justify-between items-center">
                <span class="text-green-300">Zombie Score™:</span>
                <span class="font-bold text-lg">{{ scoutResults?.zombieScore || 0 }}%</span>
              </div>
            </div>
          </div>

          <div v-if="posted && postedNevent" class="pt-3 border-t border-gray-700">
            <div class="text-xs text-gray-400 text-center mb-2">View your post on Nostr:</div>
            <div class="flex items-center justify-center gap-4">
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

          <div class="flex justify-center">
            <button 
              @click="showPostModal = false" 
              class="btn-primary px-6"
            >
              Awesome! 🎉
            </button>
          </div>
        </div>
      </div>
    </div>
    </Transition>

    <!-- Follow Count Explanation Modal -->
    <Transition name="modal">
    <div
      v-if="showFollowCountModal"
      class="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50"
      @click.self="showFollowCountModal = false"
    >
      <div class="modal-panel bg-gray-800 border border-gray-600 rounded-lg shadow-2xl max-w-md w-full mx-4">
        <!-- Header -->
        <div class="p-6 border-b border-gray-700">
          <div class="flex items-center justify-between">
            <h2 class="text-xl font-bold text-yellow-400 flex items-center gap-2">
              📊 Follow Count Explanation
            </h2>
            <button 
              @click="showFollowCountModal = false"
              class="text-gray-400 hover:text-gray-200 text-2xl"
            >
              ×
            </button>
          </div>
        </div>

        <!-- Content -->
        <div class="p-6 space-y-4">
          <div class="text-gray-300">
            <p class="mb-4">
              <strong class="text-yellow-400">Why might the follow count be different?</strong>
            </p>
            
            <div class="space-y-3 text-sm">
              <div class="flex items-start gap-2">
                <span class="text-blue-400 text-lg">📡</span>
                <div>
                  <strong class="text-gray-200">Relay Distribution:</strong> Your follow list may be stored across different Nostr relays, and we might not have access to all of them.
                </div>
              </div>
              
              <div class="flex items-start gap-2">
                <span class="text-green-400 text-lg">📅</span>
                <div>
                  <strong class="text-gray-200">Multiple Versions:</strong> You may have updated your follows recently, and older versions exist on some relays.
                </div>
              </div>
              
              <div class="flex items-start gap-2">
                <span class="text-purple-400 text-lg">🔒</span>
                <div>
                  <strong class="text-gray-200">Network Limits:</strong> Some relays may be temporarily unavailable or have connection limits.
                </div>
              </div>
              
              <div class="flex items-start gap-2">
                <span class="text-orange-400 text-lg">🔄</span>
                <div>
                  <strong class="text-gray-200">Batch Processing:</strong> Scout Mode analyzes follows in batches to determine zombie status. When network issues occur, it retries with smaller batches. Some follows may be skipped if they consistently fail analysis across multiple retry attempts.
                </div>
              </div>
            </div>
            
            <div class="mt-4 p-3 bg-gray-900 rounded-lg">
              <p class="text-xs text-gray-400 mb-2">
                <strong class="text-yellow-400">Why counts vary between scans:</strong>
              </p>
              <ul class="text-xs text-gray-400 space-y-1 ml-2">
                <li>• Batch processing may skip some follows due to network failures</li>
                <li>• Relay timeouts can prevent analysis of certain accounts</li>
                <li>• Retry attempts with smaller batches may not recover all data</li>
                <li>• The scan analyzes only the accounts it can successfully reach</li>
              </ul>
            </div>
            
            <div class="mt-3 p-3 bg-gray-900 rounded-lg">
              <p class="text-xs text-gray-400">
                <strong class="text-yellow-400">Note:</strong> Scout Mode shows the most complete follow list we can access from available relays. The zombie analysis is performed on the follows we found.
              </p>
            </div>
          </div>

          <div class="flex justify-center">
            <button 
              @click="showFollowCountModal = false" 
              class="btn-primary px-6"
            >
              Got it! 👍
            </button>
          </div>
        </div>
      </div>
    </div>
    </Transition>

    <!-- Mutable-style review gate: the exact scout report, previewed before
         it can be signed or published. -->
    <NoteReviewModal
      :show="noteReview.show"
      :content="shareMessage"
      :tags="noteReview.tags"
      :mention-names="noteMentionNames"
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
import scoutService from '../services/scoutService';
import scanManager, { scanState, isScoutJobFor } from '../services/scanManager';
import nostrService from '../services/nostrService';
import ProfileSearchInput from '../components/ProfileSearchInput.vue';
import NoteReviewModal from '../components/NoteReviewModal.vue';
import { nip19 } from 'nostr-tools';

export default {
  name: 'ScoutModeView',
  components: {
    ProfileSearchInput,
    NoteReviewModal
  },
  props: {
    // Required for the in-app rendering (App.vue passes it); the routed
    // /scout instance has no target and shows the new-user flow instead.
    scoutTarget: {
      type: Object,
      default: null
    },
    isLoggedIn: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      scoutComplete: false,
      scoutResults: null,
      showNewUserModal: false,
      selectedProfile: null,
      processingNewUser: false,
      copied: false,
      posting: false,
      posted: false,
      postError: '',
      postedNevent: null,
      copiedEventId: false,
      // Mutable-style review gate: the exact report is previewed and
      // nothing is signed until the user confirms in the modal.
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
      showPostModal: false,
      isMyReport: false,
      expandedSections: {
        active: false,
        fresh: false,
        rotting: false,
        ancient: false,
        burned: false
      },
      showFollowCountModal: false
    }
  },
  computed: {
    noteReviewAuthorName() {
      const p = nostrService.userProfile;
      return p?.display_name || p?.name || 'You';
    },
    noteReviewAuthorPicture() {
      return nostrService.userProfile?.picture || '';
    },
    // Names for the two nostr: mentions inside the report — the scouted
    // user and the app account — so the preview renders them the way a
    // client will instead of raw truncated npubs.
    noteMentionNames() {
      const names = {
        npub1pvz2c9z4pau26xdwfya24d0qhn6ne8zp9vwjuyxw629wkj9vh5lsrrsd4h: 'plebsvszombies',
      };
      if (this.scoutTarget?.npub && this.targetUsername) {
        names[this.scoutTarget.npub] = this.targetUsername;
      }
      return names;
    },
    // The scan itself lives in scanManager, so it keeps running (and can be
    // picked back up here) while the user is elsewhere in the app.
    scoutJob() {
      return isScoutJobFor(this.scoutTarget?.pubkey);
    },
    scanning() {
      return this.scoutJob && scanState.status === 'running';
    },
    scanProgress() {
      return this.scoutJob ? scanState.progress : { total: 0, processed: 0, currentNpub: '', stage: '' };
    },
    scoutStatus() {
      return this.scoutJob ? scanState.status : 'idle';
    },
    hasScoutTarget() {
      return !!(this.scoutTarget && this.scoutTarget.pubkey);
    },
    targetDisplay() {
      // Try to show a readable name if available, otherwise truncated npub
      if (!this.scoutTarget) return '';
      return this.scoutTarget.name || 
             this.scoutTarget.display_name || 
             ((this.scoutTarget.npub || '').substring(0, 12) + '...');
    },
    targetUsername() {
      // Return just the username (name or display_name) without falling back to npub
      if (!this.scoutTarget) return '';
      return this.scoutTarget.name || this.scoutTarget.display_name;
    },
    shareMessage() {
      if (!this.scoutResults) return '';
      
      const targetNpub = this.scoutTarget.npub;
      const zombieCount = this.scoutResults.totalZombies;
      const zombieScore = this.scoutResults.zombieScore;
      const breakdown = this.scoutResults.breakdown;
      const breakdownLines = [
        breakdown.fresh > 0 ? `⚰️ Fresh: ${breakdown.fresh}` : '',
        breakdown.rotting > 0 ? `🪦 Rotting: ${breakdown.rotting}` : '',
        breakdown.ancient > 0 ? `💀 Ancient: ${breakdown.ancient}` : '',
        breakdown.burned > 0 ? `🔥 Burned: ${breakdown.burned}` : ''
      ].filter(Boolean).join('\n');
      const breakdownSection = breakdownLines ? `\nZombie Breakdown:\n${breakdownLines}\n\n` : '\n';
      
      if (this.isMyReport) {
        return `I just scouted my follows with #PlebsVsZombies! 👁️🔍🧟‍♀🧟‍♀

My Zombie Count is: ${zombieCount}

My Zombie Score™ is ${zombieScore}%!
${this.scoreBarEmojis.join('')}
${breakdownSection}Follow nostr:npub1pvz2c9z4pau26xdwfya24d0qhn6ne8zp9vwjuyxw629wkj9vh5lsrrsd4h and join the hunt at: 🏹
https://plebsvszombies.cc`;
      } else {
        return `Hey nostr:${targetNpub} — I just scouted your follows with #PlebsVsZombies! 👁️🔍🧟‍♀🧟‍♀

Your Zombie Count is: ${zombieCount}

Your Zombie Score™ is ${zombieScore}%!
${this.scoreBarEmojis.join('')}
${breakdownSection}Follow nostr:npub1pvz2c9z4pau26xdwfya24d0qhn6ne8zp9vwjuyxw629wkj9vh5lsrrsd4h and join the hunt at: 🏹
https://plebsvszombies.cc`;
      }
    },
    formattedShareMessage() {
      // Format the share message for display with styled mentions
      // Replace the full npub with a styled @username for better UX
      if (!this.shareMessage) return '';

      const developerNpub = 'npub1pvz2c9z4pau26xdwfya24d0qhn6ne8zp9vwjuyxw629wkj9vh5lsrrsd4h';
      let formatted = this.shareMessage
        .replace(new RegExp(`nostr:${developerNpub}`, 'g'), '<span style="color: #c084fc; font-weight: 500;">@plebsvszombies</span>');

      // Also replace the target npub with their @username if this is not "my report"
      if (!this.isMyReport && this.scoutTarget?.npub && this.targetUsername) {
        formatted = formatted.replace(
          new RegExp(`nostr:${this.scoutTarget.npub}`, 'g'),
          `<span style="color: #c084fc; font-weight: 500;">@${this.targetUsername}</span>`
        );
      }

      return formatted.replace(/\n/g, '<br>');
    },
    scoreBarSquares() {
      if (!this.scoutResults) return [];
      
      const squares = [];
      const totalSquares = 14;
      const zombiePercentage = this.scoutResults.zombieScore;
      const healthySquares = Math.floor((100 - zombiePercentage) / 100 * totalSquares);
      const zombieSquares = totalSquares - healthySquares;
      
      for (let i = 0; i < healthySquares; i++) {
        squares.push('<span class="inline-block w-3 h-3 rounded-sm" style="background-color: #8e30eb;"></span>');
      }
      for (let i = 0; i < zombieSquares; i++) {
        squares.push('<span class="inline-block w-3 h-3 rounded-sm bg-green-400"></span>');
      }
      
      return squares;
    },
    scoreBarEmojis() {
      if (!this.scoutResults) return [];
      
      const bars = [];
      const totalBars = 14;
      const zombiePercentage = this.scoutResults.zombieScore;
      const healthyBars = Math.floor((100 - zombiePercentage) / 100 * totalBars);
      const zombieBars = totalBars - healthyBars;
      
      for (let i = 0; i < healthyBars; i++) bars.push('🟪');
      for (let i = 0; i < zombieBars; i++) bars.push('🟩');
      
      return bars;
    }
  },
  methods: {
    startScout() {
      this.scoutComplete = false;
      this.scoutResults = null;
      this.postError = '';
      console.log('🔍 Starting scout for:', this.scoutTarget);
      // App.vue (or scoutNewUser) has already cleared any other running scan.
      scanManager.startScout(this.scoutTarget);
    },
    applyScoutStatus(status) {
      if (status === 'done') {
        this.scoutResults = scanState.result;
        this.scoutComplete = true;
        scanManager.markSeen();
        console.log('✅ Scout completed successfully:', scanState.result);
      } else if (status === 'failed') {
        console.error('❌ Scout failed:', scanState.error);
        this.scoutResults = null;
        this.scoutComplete = true;
        scanManager.markSeen();
      }
    },
    async stopScan() {
      await scanManager.cancel();
      // Reset to initial state - don't show incomplete results
      this.scoutComplete = false;
      this.scoutResults = null;
      console.log('🛑 Scout scan stopped by user');
    },
    handleProfileSelected(profile) {
      console.log('📝 Profile selected in ScoutModeView:', profile);
      this.selectedProfile = profile;
    },
    showScoutNewUser() {
      this.showPostModal = false;
      this.showNewUserModal = true;
      this.selectedProfile = null;

      // Clear the input when modal opens
      this.$nextTick(() => {
        this.$refs.scoutInput?.clear();
      });
    },
    async scoutNewUser() {
      if (!this.selectedProfile?.pubkey) {
        console.log('❌ No usable profile selected, returning');
        return;
      }

      // Prevent multiple simultaneous calls
      if (this.processingNewUser) {
        console.log('⚠️ scoutNewUser already processing, ignoring duplicate call');
        return;
      }
      // Replacing this view's own scout is the point of this flow; any other
      // running scan (e.g. a Hunt) gets the one-at-a-time confirm first.
      if (!this.scoutJob && scanState.status === 'running') {
        const ok = await scanManager.requestStart('scout', this.selectedProfile);
        if (ok === false) return;
      }

      this.processingNewUser = true;

      try {
        console.log('🔄 Starting new user scout process...');
        
        // Stop any existing scan first with timeout
        if (this.scanning) {
          console.log('⏹️ Stopping existing scan...');
          await Promise.race([
            this.stopScan(),
            new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Stop scan timeout')), 5000)
            )
          ]);
        }
        
        // Force shutdown with timeout
        console.log('🔄 Shutting down scout service...');
        await Promise.race([
          scoutService.forceShutdown(),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Shutdown timeout')), 5000)
          )
        ]);
        
        // Reset service with timeout
        console.log('🔄 Resetting scout service...');
        await Promise.race([
          scoutService.reset(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Reset timeout')), 3000)
          )
        ]);

        // Use the profile data from ProfileSearchInput
        const newTarget = {
          npub: this.selectedProfile.npub,
          pubkey: this.selectedProfile.pubkey,
          name: this.selectedProfile.name,
          display_name: this.selectedProfile.display_name,
          picture: this.selectedProfile.picture
        };

        console.log('🔄 Switching scout target from', this.scoutTarget?.pubkey?.substring(0, 8) ?? '(none)', 'to', newTarget.pubkey.substring(0, 8));
        
        // Update the target and close modal
        this.$emit('update-target', newTarget);
        this.showNewUserModal = false;
        
        // Reset all component state
        this.scoutComplete = false;
        this.scoutResults = null;
        this.posted = false;
        this.postError = '';
        this.copied = false;
        this.isMyReport = false;
        this.showPostModal = false;
        this.expandedSections = {
          active: false,
          fresh: false,
          rotting: false,
          ancient: false,
          burned: false
        };
        
        // Wait for next tick to ensure the target is updated
        await this.$nextTick();
        console.log('✅ Target updated, starting scout for:', this.scoutTarget?.pubkey?.substring(0, 8));
        await this.startScout();
        
      } catch (error) {
        console.error('❌ Failed to scout new user:', error);
        const errorMessage = error.message.includes('timeout') ?
          'Operation timed out, please try again' :
          'Failed to process profile';
        alert(errorMessage);
      } finally {
        this.processingNewUser = false;
      }
    },
    exitScoutMode() {
      this.$emit('exit-scout');
    },
    formatPubkeyForProgress(pubkey) {
      if (!pubkey) return '';
      if (pubkey.length <= 16) return pubkey;
      return pubkey.substring(0, 8) + '...' + pubkey.substring(pubkey.length - 8);
    },
    formatPubkeyForDisplay(pubkey) {
      if (!pubkey) return '';
      // Convert hex pubkey to npub format
      try {
        const npub = nip19.npubEncode(pubkey);
        return npub.substring(0, 12) + '...' + npub.substring(npub.length - 8);
      } catch (error) {
        // Fallback to hex if conversion fails
        return pubkey.substring(0, 8) + '...' + pubkey.substring(pubkey.length - 8);
      }
    },
    toggleSection(section) {
      this.expandedSections[section] = !this.expandedSections[section];
    },
    getUserDisplayName(user) {
      if (user.display_name) return user.display_name;
      if (user.name) return user.name;
      return `${user.pubkey.substring(0, 8)}...${user.pubkey.substring(-8)}`;
    },
    getUserAvatar(user) {
      return user.profile?.picture || user.picture || '';
    },
    formatLastActivity(timestamp) {
      if (!timestamp) return 'Unknown';
      const date = new Date(timestamp * 1000);
      return date.toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric' 
      });
    },
    getNostrProfileUrl(pubkey) {
      // Use Jumble for profile viewing
      const npub = nip19.npubEncode(pubkey);
      return `https://jumble.social/${npub}`;
    },
    async copyShareMessage() {
      try {
        await navigator.clipboard.writeText(this.shareMessage);
        this.copied = true;
        
        setTimeout(() => {
          this.copied = false;
        }, 3000);
      } catch (error) {
        console.error('Failed to copy share message:', error);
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
          console.error('Copy fallback failed:', e);
        }
        document.body.removeChild(textArea);
      }
    },
    scoutNoteTags() {
      // Tags that ride with the report; also summarized in the review step
      // (NoteReviewModal).
      return [
        ['client', 'Plebs vs. Zombies', '31990:acd7818ead75a59d18a96ed87c8c0db56c98785c7df34eaeb9ab11fc7add70e7:1736530923', 'wss://relay.primal.net'],
        ['t', 'PlebsVsZombies']
      ];
    },
    reviewNote() {
      // Mutable-style preview step: nothing is signed or published until
      // the user confirms in the modal.
      if (!this.isLoggedIn || this.posting || this.posted) return;
      this.noteReview = { show: true, tags: this.scoutNoteTags(), error: null };
    },
    async confirmNoteReview() {
      if (!this.noteReview.show || this.noteReview.posting) return;
      this.noteReview.error = null;
      try {
        await this.postToNostr();
        if (this.posted) this.noteReview.show = false;
        else this.noteReview.error = this.postError || 'Failed to publish';
      } finally {
        this.noteReview.posting = false;
      }
    },
    async postToNostr() {
      if (!this.isLoggedIn) return;

      this.posting = true;
      this.postError = '';
      this.postedNevent = null;
      this.copiedEventId = false;
      
      try {
        console.log('📡 Posting scout report to Nostr...');
        
        // Create a note event
        const event = {
          kind: 1, // Text note
          created_at: Math.floor(Date.now() / 1000),
          tags: this.scoutNoteTags(),
          content: this.shareMessage
        };
        
        // Ensure appropriate signing method is ready
        if (!nostrService.isSigningReady()) {
          if (nostrService.signingMethod === 'nip07') {
            console.log('🔄 Extension not ready, attempting connection...');
            await nostrService.connectExtension();
          } else if (nostrService.signingMethod === 'nip46') {
            throw new Error('NIP-46 bunker not connected. Please connect your bunker first.');
          }
        }
        
        // Double-check connection is still valid
        if (!nostrService.isSigningReady()) {
          throw new Error(`Unable to establish connection with signing method: ${nostrService.signingMethod}`);
        }
        
        console.log('🔐 Starting signing process for scout report...');
        
        // Sign event using appropriate method
        let signedEvent;
        try {
          signedEvent = await nostrService.signEventWithCurrentMethod(event);
          console.log('✅ Event signed successfully:', signedEvent.id);
        } catch (signingError) {
          console.error('❌ Signing failed:', signingError);
          throw new Error(`Failed to sign event: ${signingError.message}`);
        }
        
        if (!signedEvent) {
          throw new Error('Failed to create or sign event');
        }
        
        // Ensure relay list is fresh for posting
        if (!nostrService.isConnected) {
          await nostrService.fetchUserRelayList();
        }
        
        const publishResults = await nostrService.publishEventToRelays(signedEvent);
        
        if (publishResults.successful > 0) {
          this.posted = true;
          // Build an nevent (id + author + relay hints) so the note can be
          // opened in any client. Prefer the relays that actually accepted it;
          // fall back to the configured publish relays.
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
          this.showPostModal = true;
          console.log(`✅ Scout report posted to ${publishResults.successful}/${nostrService.getPublishRelays().length} relays`);
        } else {
          throw new Error('Failed to publish to any relays');
        }
        
      } catch (error) {
        console.error('❌ Failed to post scout report:', error);
        // Failures must reach the UI — a silent catch here reads as
        // "nothing happened" when the user clicks Post.
        this.postError = this.describePostError(error);
      } finally {
        this.posting = false;
      }
    },
    describePostError(error) {
      const message = error?.message || String(error || '');
      if (/approve the signing request|signing timeout/i.test(message)) {
        return 'Signing timed out — approve the request in your extension, then try again.';
      }
      if (/connection timeout/i.test(message)) {
        return "Couldn't reach your extension — make sure it's installed and unlocked, then try again.";
      }
      if (/failed to sign/i.test(message)) {
        return "Couldn't sign the report — your signer rejected the request. Approve it or reconnect, then try again.";
      }
      if (/bunker|nip-?46/i.test(message)) {
        return 'Remote signer not connected — reconnect your bunker, then try again.';
      }
      if (/any relays|publish/i.test(message)) {
        return "Couldn't publish to any relays — check your connection, then try again.";
      }
      return message || 'Posting failed — please try again.';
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
          console.error('Unable to copy the event ID:', e);
        }
        document.body.removeChild(textArea);
      }
      this.copiedEventId = true;
      setTimeout(() => { this.copiedEventId = false; }, 2000);
    },
    /**
     * Get all zombies sorted by ranking (from most zombie to least zombie/most pleb)
     * Order: burned > ancient > rotting > fresh
     */
    getSortedZombiesForExport() {
      if (!this.scoutResults?.analysisResults) return [];

      const typeOrder = { burned: 0, ancient: 1, rotting: 2, fresh: 3 };
      const allZombies = [];

      // Collect all zombies from each category
      ['burned', 'ancient', 'rotting', 'fresh'].forEach(type => {
        const zombiesOfType = this.scoutResults.analysisResults[type] || [];
        zombiesOfType.forEach(zombie => {
          allZombies.push({
            ...zombie,
            type: type
          });
        });
      });

      // Sort by type, then by days inactive
      return allZombies.sort((a, b) => {
        const typeComparison = (typeOrder[a.type] ?? 4) - (typeOrder[b.type] ?? 4);
        if (typeComparison !== 0) return typeComparison;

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
        scoutedUser: {
          npub: this.scoutTarget.npub,
          pubkey: this.scoutTarget.pubkey,
          name: this.scoutTarget.name,
          display_name: this.scoutTarget.display_name
        },
        totalZombies: sortedZombies.length,
        totalFollows: this.scoutResults.totalFollows,
        zombieScore: this.scoutResults.zombieScore,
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
            displayName: this.getUserDisplayName(zombie),
            username: zombie.name || null,
            daysSinceActivity: zombie.daysSinceActivity ?? null,
            lastActivity: zombie.lastActivity ? new Date(zombie.lastActivity * 1000).toISOString() : null,
            about: zombie.profile?.about || zombie.about || null,
            picture: zombie.profile?.picture || zombie.picture || null
          };
        })
      };

      const jsonString = JSON.stringify(exportData, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const targetName = this.scoutTarget.name || this.scoutTarget.display_name || 'user';
      const filename = `scout-${targetName}-zombies-${new Date().toISOString().split('T')[0]}.json`;

      this.downloadFile(blob, filename);
      alert(`Exported ${sortedZombies.length} zombies to ${filename}`);
    },
    /**
     * Export zombie list as TXT file
     */
    exportAsTXT() {
      const sortedZombies = this.getSortedZombiesForExport();
      const exportDate = new Date().toISOString();
      const targetName = this.scoutTarget.name || this.scoutTarget.display_name || this.scoutTarget.npub;

      let txtContent = `Scout Report - Zombie List Export\n`;
      txtContent += `====================================\n`;
      txtContent += `Created by: Plebs vs. Zombies\n`;
      txtContent += `Website: https://plebsvszombies.cc\n`;
      txtContent += `Scouted User: ${targetName}\n`;
      txtContent += `User npub: ${this.scoutTarget.npub}\n`;
      txtContent += `Export Date: ${exportDate}\n`;
      txtContent += `Total Follows: ${this.scoutResults.totalFollows}\n`;
      txtContent += `Total Zombies: ${sortedZombies.length}\n`;
      txtContent += `Zombie Score™: ${this.scoutResults.zombieScore}%\n`;
      txtContent += `Sorted by: Ranking (most zombie to least zombie)\n`;
      txtContent += `\n`;
      txtContent += `Legend: 🔥 burned | 💀 ancient | 🪦 rotting | ⚰️ fresh\n`;
      txtContent += `====================================\n\n`;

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

        const displayName = this.getUserDisplayName(zombie);
        const username = zombie.name ? `@${zombie.name}` : '';
        const daysInactive = zombie.daysSinceActivity != null ? `${Math.round(zombie.daysSinceActivity)} days inactive` : 'Unknown activity';

        txtContent += `${index + 1}. ${typeEmoji} [${zombie.type.toUpperCase()}] ${displayName}\n`;
        if (username && username !== `@${displayName}`) {
          txtContent += `   Username: ${username}\n`;
        }
        txtContent += `   npub: ${npub}\n`;
        txtContent += `   pubkey: ${zombie.pubkey}\n`;
        txtContent += `   Activity: ${daysInactive}\n`;
        if (zombie.profile?.about || zombie.about) {
          const about = zombie.profile?.about || zombie.about;
          const aboutTruncated = about.length > 100
            ? about.substring(0, 100) + '...'
            : about;
          txtContent += `   Bio: ${aboutTruncated.replace(/\n/g, ' ')}\n`;
        }
        txtContent += `\n`;
      });

      const blob = new Blob([txtContent], { type: 'text/plain' });
      const targetNameClean = (this.scoutTarget.name || this.scoutTarget.display_name || 'user').replace(/[^a-zA-Z0-9]/g, '-');
      const filename = `scout-${targetNameClean}-zombies-${new Date().toISOString().split('T')[0]}.txt`;

      this.downloadFile(blob, filename);
      alert(`Exported ${sortedZombies.length} zombies to ${filename}`);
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
    scoutStatus(status) {
      this.applyScoutStatus(status);
    }
  },
  async mounted() {
    // The routed /scout instance has no scoutTarget (App.vue passes it only
    // for its own Scout Mode rendering) — nothing to auto-scan, so open the
    // new-user flow, applying any ?q= deep link. The in-app instance has a
    // target and auto-scans it as before.
    if (!this.hasScoutTarget) {
      const shared = String(this.$route?.query?.q || '').trim();
      this.showNewUserModal = true;
      if (shared) {
        // Same bounded wait as the landing prefill — the modal body mounts a
        // tick after the flag flips.
        let tries = 0;
        const prefill = () => {
          const comp = this.$refs.scoutInput;
          if (!comp && tries++ < 40) {
            setTimeout(prefill, 100);
            return;
          }
          if (comp) {
            comp.setValue(shared);
            // Run the search/validation so the dropdown offers the profile and
            // Start Scouting can enable.
            comp.handleInput();
          }
        };
        this.$nextTick(prefill);
      }
      return;
    }

    // Coming back to a scout that ran (or is still running) in the
    // background: pick it up instead of starting over.
    if (this.scoutJob) {
      this.applyScoutStatus(scanState.status);
      return;
    }

    // Auto-start scouting when component mounts
    const ok = await scanManager.requestStart('scout', this.scoutTarget);
    if (ok === true) this.startScout();
    else if (ok === false) this.exitScoutMode();
  }
}
</script>