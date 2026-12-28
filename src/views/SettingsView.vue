<template>
  <div>
    <h2 class="page-title">Settings</h2>
    
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div class="card">
        <h3 class="section-title">Nostr Settings</h3>
        
        <!-- Account Status -->
        <div class="mb-6">
          <h4 class="text-lg mb-3">Account</h4>
          
          <div v-if="isConnected" class="space-y-4">
            <!-- Current Connection Status -->
            <div class="p-3.5 sm:p-4 bg-gray-800 border border-gray-600 rounded-lg">
              <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div class="flex items-center gap-3">
                  <div class="text-zombie-green">
                    <span class="w-3 h-3 bg-zombie-green rounded-full inline-block"></span>
                  </div>
                  <span class="text-gray-100 font-medium">Connected</span>
                </div>
                <span class="text-sm text-gray-400">
                  {{ signerDisplayLabel }}
                </span>
              </div>
              
              <!-- Public Key -->
              <div class="text-gray-300 mb-2">Your public key:</div>
              <div class="flex items-center min-w-0">
                <span class="font-mono text-xs sm:text-sm bg-gray-900 p-2.5 sm:p-3 rounded-l border border-gray-700 truncate flex-1 min-w-0">
                  {{ npub }}
                </span>
                <button
                  @click="copyToClipboard(npub)"
                  class="shrink-0 text-sm inline-flex items-center justify-center bg-gray-700 border border-l-0 border-gray-700 p-2.5 sm:p-3 rounded-r hover:bg-gray-600 transition-colors"
                  title="Copy to clipboard"
                >
                  📋
                </button>
              </div>
            </div>
            
            <!-- Hunt Zombies Quick Access -->
            <div class="mt-4 p-4 bg-gradient-to-br from-zombie-dark/50 to-gray-800/50 border border-zombie-green/30 rounded-lg">
              <div class="flex items-center gap-2 mb-2">
                <span class="text-2xl">🧟</span>
                <span class="font-semibold text-zombie-green">Ready to clean up your follows?</span>
              </div>
              <button
                @click="goToZombieHunting"
                class="btn-hunt w-full text-base py-2"
              >
                🎯 Hunt Zombies
              </button>
            </div>

            <!-- Logout Button -->
            <button
              @click="logout"
              class="btn-danger w-full mt-4"
            >
              Logout
            </button>
          </div>

          <!-- Not Connected State -->
          <div v-else class="p-4 bg-gray-800 border border-gray-600 rounded-lg text-center">
            <div class="text-gray-400 mb-2">Not connected</div>
            <p class="text-sm text-gray-500">You need to be logged in to access settings</p>
          </div>
        </div>
        
        
        <div class="border-t border-gray-700 pt-4">
          <h4 class="text-lg mb-3">Relay Configuration</h4>
          
          <!-- User's NIP-65 Relay List (editable) -->
          <div v-if="isConnected" class="mb-6 p-3 bg-gray-800 rounded-lg">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div class="text-green-400 flex items-center text-sm sm:text-base">
                <span class="mr-2">📡</span>
                Your Announced Relays (NIP-65)
              </div>
              <button
                @click="refreshNip65"
                :disabled="nip65Loading || nip65Busy"
                class="btn-secondary text-xs py-1 px-2.5 shrink-0"
                :class="{ 'opacity-50 cursor-not-allowed': nip65Loading || nip65Busy }"
                title="Re-fetch your relay list from relays"
              >
                {{ nip65Loading ? 'Refreshing…' : '↻ Refresh' }}
              </button>
            </div>

            <div v-if="userRelayList" class="text-xs text-gray-400 mb-3">
              Last updated: {{ new Date(userRelayList.lastUpdated * 1000).toLocaleString() }}
            </div>

            <p v-if="nip65Error" class="text-red-400 text-xs mb-2">{{ nip65Error }}</p>
            <p v-if="nip65Notice" class="text-zombie-green text-xs mb-2">{{ nip65Notice }}</p>

            <!-- Editable relay rows -->
            <div v-if="nip65Relays.length > 0" class="space-y-2 mb-3">
              <div
                v-for="item in nip65Relays"
                :key="item.url"
                class="flex flex-wrap sm:flex-nowrap items-center gap-2"
              >
                <span
                  class="text-xs font-mono text-gray-200 bg-gray-700 px-2 py-1.5 rounded flex-1 min-w-0 basis-full sm:basis-auto truncate"
                  :title="item.url"
                >{{ item.url }}</span>
                <select
                  :value="item.role"
                  @change="setNip65Role(item.url, $event.target.value)"
                  :disabled="nip65Busy"
                  class="input text-xs py-1.5 px-2 flex-1 sm:flex-none sm:w-28"
                >
                  <option value="both">Read & Write</option>
                  <option value="write">Write only</option>
                  <option value="read">Read only</option>
                </select>
                <button
                  @click="removeNip65Relay(item.url)"
                  :disabled="nip65Busy"
                  class="shrink-0 text-red-500 hover:text-red-400 text-sm px-2 py-1"
                  title="Remove from your NIP-65 list"
                >
                  ✕
                </button>
              </div>
            </div>

            <div
              v-else-if="!nip65Loading"
              class="text-xs text-yellow-200 bg-yellow-900/40 border border-yellow-700 rounded px-2 py-2 mb-3"
            >
              ℹ️ No NIP-65 relay list found yet. Add a relay below to publish one.
            </div>

            <!-- Add a relay to NIP-65 -->
            <div class="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                v-model="newNip65Relay"
                placeholder="wss://relay.example.com"
                :disabled="nip65Busy"
                class="input flex-1 min-w-0 text-xs"
              />
              <div class="flex items-center gap-2">
                <select v-model="newNip65Role" :disabled="nip65Busy" class="input text-xs py-1.5 px-2 flex-1 sm:w-28">
                  <option value="both">Read & Write</option>
                  <option value="write">Write only</option>
                  <option value="read">Read only</option>
                </select>
                <button
                  @click="addNip65Relay"
                  class="btn-secondary whitespace-nowrap text-xs shrink-0"
                  :disabled="!isValidNip65Relay || nip65Busy"
                >
                  {{ nip65Busy ? '…' : 'Add' }}
                </button>
              </div>
            </div>

            <div class="text-xs text-gray-500 mt-2">
              Your published relay list. Editing here signs and publishes an updated NIP-65 event to your relays.
            </div>
          </div>
          
          <!-- App connection relays (local to this device, not published) -->
          <div class="mb-4 p-3 bg-gray-800 rounded-lg">
            <div class="text-gray-300 mb-1">App connection relays</div>
            <div class="text-xs text-gray-500 mb-3">
              Relays this app connects to on this device. Separate from your published NIP-65 list above.
            </div>
            <div class="space-y-1.5 max-h-60 overflow-y-auto pr-1 sm:pr-2">
              <div 
                v-for="(relay, index) in relays" 
                :key="index" 
                class="flex items-center justify-between gap-2"
              >
                <span class="text-xs font-mono text-gray-200 bg-gray-700 px-2 py-1 rounded flex-1 min-w-0 truncate">{{ relay }}</span>
                <button 
                  @click="removeRelay(index)" 
                  class="shrink-0 text-red-500 hover:text-red-400 text-sm px-1.5"
                  title="Remove relay"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>
          
          <div class="flex flex-col sm:flex-row sm:items-center gap-2 mt-4">
            <input 
              v-model="newRelay" 
              placeholder="wss://relay.example.com" 
              class="input flex-1 min-w-0"
            />
            <button 
              @click="addRelay" 
              class="btn-secondary whitespace-nowrap w-full sm:w-auto"
              :disabled="!isValidRelay"
            >
              Add Relay
            </button>
          </div>
        </div>
      </div>
      
      <div class="card">
        <h3 class="section-title">Zombie Settings</h3>
        
        <div class="mb-6">
          <h4 class="text-lg mb-3">Zombie Classification</h4>
          
          <div class="space-y-4">
            <div>
              <label class="block text-gray-300 mb-2">
                Fresh Zombies (days inactive)
              </label>
              <input 
                type="number" 
                v-model.number="thresholds.fresh" 
                min="1" 
                max="365" 
                class="input w-full"
              />
            </div>
            
            <div>
              <label class="block text-gray-300 mb-2">
                Rotting Zombies (days inactive)
              </label>
              <input 
                type="number" 
                v-model.number="thresholds.rotting" 
                min="1" 
                max="365" 
                class="input w-full"
              />
            </div>
            
            <div>
              <label class="block text-gray-300 mb-2">
                Ancient Zombies (days inactive)
              </label>
              <input 
                type="number" 
                v-model.number="thresholds.ancient" 
                min="1" 
                max="1000" 
                class="input w-full"
              />
            </div>
          </div>
        </div>
        
        <div class="border-t border-gray-700 pt-4 mb-6">
          <h4 class="text-lg mb-3">Scan Settings</h4>
          
          <div class="mb-4">
            <label class="flex items-center gap-3">
              <input 
                type="checkbox" 
                v-model="autoBackupOnScan"
                class="h-5 w-5 rounded text-zombie-green focus:ring-zombie-green"
              />
              <span class="text-gray-300">Create backup before scanning</span>
            </label>
            <div class="text-xs text-gray-500 mt-1 ml-8">
              Automatically creates a safety backup of your follow list before each scan
            </div>
          </div>

          <!-- Enhanced scanning disabled due to poor results -->
          <!--
          <div class="mb-4">
            <label class="flex items-center gap-3">
              <input 
                type="checkbox" 
                v-model="useEnhancedScanning"
                class="h-5 w-5 rounded text-zombie-green focus:ring-zombie-green"
              />
              <span class="text-gray-300">Enhanced zombie detection (Recommended)</span>
            </label>
            <div class="text-xs text-gray-500 mt-1 ml-8">
              Uses parallel outbox/inbox relay scanning to reduce false positives and improve accuracy
            </div>
          </div>
          -->
        </div>

        <div class="border-t border-gray-700 pt-4">
          <h4 class="text-lg mb-3">Batch Settings</h4>
          
          <div>
            <label class="block text-gray-300 mb-2">Unfollow batch size</label>
            <div class="flex items-center">
              <input 
                type="range" 
                v-model.number="batchSize" 
                min="5" 
                max="100" 
                step="5" 
                class="w-full mr-3"
              />
              <span class="text-zombie-green font-bold min-w-8 text-center">{{ batchSize }}</span>
            </div>
            <p class="text-sm text-gray-400 mt-1">
              How many zombies to unfollow at once during purging (recommended: 30)
            </p>
          </div>
        </div>
        
        <div class="mt-6">
          <button @click="saveSettings" class="btn-primary">
            Save Settings
          </button>
        </div>
      </div>
    </div>
    
    <div class="mt-6 card">
      <h3 class="section-title">🛡️ Zombie Immunity List</h3>
      
      <div v-if="loading" class="text-center py-4">
        <div class="spinner-md"></div>
        <p class="mt-2 text-gray-400">Loading immunity records...</p>
      </div>
      
      <div v-else>
        <div class="mb-4">
          <p class="text-gray-300 mb-3">
            Manage accounts that have zombie immunity (whitelist).
          </p>
        </div>
        
        <div v-if="immunityRecords.length === 0" class="text-center py-8">
          <div class="text-4xl mb-4">🛡️</div>
          <p class="text-gray-400">No immunity records yet.</p>
          <p class="text-gray-500 text-sm mt-1">
            Use "Grant Immunity" in the zombie hunting interface to add accounts.
          </p>
        </div>
        
        <div v-else>
          <div class="mb-4 text-sm text-gray-400">
            {{ immunityRecords.length }} account{{ immunityRecords.length !== 1 ? 's' : '' }} with immunity
          </div>
          
          <!-- Profile Loading Progress -->
          <div v-if="profilesLoading" class="mb-4 p-3 bg-gray-800 rounded-lg border border-gray-600">
            <div class="flex items-center justify-between mb-2">
              <span class="text-sm font-medium text-gray-300">Loading profile data...</span>
              <span class="text-xs text-gray-400">{{ immunityRecords.length }} profiles</span>
            </div>
            <div class="w-full bg-gray-700 rounded-full h-2">
              <div class="bg-zombie-green h-2 rounded-full transition-all duration-300 w-1/3"></div>
            </div>
            <div class="text-xs text-gray-500 mt-1">
              Fetching names and avatars...
            </div>
          </div>
          
          <div class="space-y-2 max-h-96 overflow-y-auto pr-1 sm:pr-2">
            <div 
              v-for="record in immunityRecords" 
              :key="record.pubkey"
              class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 border border-gray-700 rounded-lg hover:bg-gray-800 transition-colors"
            >
              <div class="flex items-center flex-1 min-w-0">
                <div class="relative mr-3 shrink-0">
                  <img 
                    :src="getProfilePicture(record.pubkey)" 
                    :alt="getDisplayName(record.pubkey)"
                    class="w-10 h-10 rounded-full object-cover bg-gray-700"
                    @error="handleAvatarError"
                  />
                  <div class="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-green-700 flex items-center justify-center text-white text-xs border-2 border-gray-900">
                    🛡️
                  </div>
                </div>
                <div class="flex-1 min-w-0">
                  <div class="font-medium text-gray-200 truncate">
                    {{ getDisplayName(record.pubkey) }}
                  </div>
                  <div class="text-xs text-gray-400 font-mono truncate">
                    {{ formatPubkey(record.pubkey) }}
                  </div>
                  <div class="text-xs text-gray-400 mt-1 break-words">
                    {{ record.reason }}
                  </div>
                  <div v-if="record.timestamp" class="text-xs text-gray-500">
                    {{ formatDate(record.timestamp) }}
                  </div>
                </div>
              </div>
              <div class="flex flex-wrap gap-2 self-end sm:self-center shrink-0">
                <button 
                  @click="viewImmuneProfile(record.pubkey)" 
                  class="text-xs px-2.5 py-1.5 bg-pleb-blue hover:bg-blue-600 rounded transition-colors"
                  title="View profile"
                >
                  View
                </button>
                <button 
                  @click="revokeImmunity(record.pubkey)" 
                  class="text-xs px-2.5 py-1.5 bg-red-700 hover:bg-red-600 rounded transition-colors"
                  title="Revoke immunity"
                >
                  Revoke
                </button>
              </div>
            </div>
          </div>
          
          <div class="mt-4 p-3 bg-gray-800 rounded-lg border border-gray-700">
            <div class="flex flex-wrap gap-2 justify-between items-center">
              <div class="flex flex-wrap gap-2">
                <button @click="exportImmunityList" class="btn-secondary text-sm">
                  Export List
                </button>
                <input 
                  type="file" 
                  ref="immunityFileInput" 
                  accept=".json" 
                  class="hidden" 
                  @change="importImmunityList"
                />
                <button @click="$refs.immunityFileInput.click()" class="btn-secondary text-sm">
                  Import List
                </button>
              </div>
              <button 
                @click="clearAllImmunity" 
                class="btn-danger text-sm"
              >
                Clear All Immunity
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Relay Storage Sync Section -->
    <div id="relay-backup" v-if="isConnected" class="mt-6 card">
      <h3 class="section-title">☁️ Relay Storage & Sync</h3>

      <div class="mb-6">
        <p class="text-gray-300 mb-3">
          Your settings are automatically synchronized to Nostr relays for multi-device access.
        </p>

        <!-- Sync Status -->
        <div class="p-3.5 sm:p-4 bg-gray-800 border border-gray-600 rounded-lg mb-4">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div class="flex items-center gap-3">
              <div :class="syncStatus.isOnline ? 'text-zombie-green' : 'text-gray-500'">
                <span class="w-3 h-3 rounded-full inline-block" :class="syncStatus.isOnline ? 'bg-zombie-green' : 'bg-gray-500'"></span>
              </div>
              <span class="text-gray-100 font-medium">
                {{ syncStatus.isOnline ? 'Online' : 'Offline' }}
              </span>
            </div>
            <span class="text-xs sm:text-sm text-gray-400">
              Last synced: {{ lastSyncFormatted }}
            </span>
          </div>

          <div v-if="syncStatus.isSyncing" class="mb-3">
            <div class="flex items-center gap-2 text-sm text-gray-300">
              <div class="spinner-sm"></div>
              <span>Syncing...</span>
            </div>
          </div>

          <!-- Synced Services -->
          <div v-if="syncStatus.syncedServices && syncStatus.syncedServices.length > 0" class="mb-3">
            <div class="text-sm text-gray-400 mb-2">Synced Services:</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div v-for="service in syncStatus.syncedServices" :key="service" class="text-xs text-gray-300 flex items-center gap-1">
                <span class="text-zombie-green">✓</span>
                <span>{{ formatServiceName(service) }}</span>
              </div>
              <!-- Always show Follow Lists as synced if backups exist -->
              <div v-if="relayBackups.length > 0" class="text-xs text-gray-300 flex items-center gap-1">
                <span class="text-zombie-green">✓</span>
                <span>Follow Lists</span>
              </div>
            </div>
          </div>

          <!-- Sync Errors -->
          <div v-if="syncStatus.errors && syncStatus.errors.length > 0" class="mt-3 p-2 bg-red-900 border border-red-700 rounded">
            <div class="text-sm text-red-200 font-medium mb-1">Sync Errors:</div>
            <div v-for="(error, index) in syncStatus.errors" :key="index" class="text-xs text-red-300 break-words">
              {{ error.message }}
            </div>
          </div>

          <!-- Sync Actions -->
          <div class="flex flex-wrap gap-2 mt-4">
            <button
              @click="manualSync"
              :disabled="syncStatus.isSyncing"
              class="btn-primary text-sm"
              :class="{ 'opacity-50 cursor-not-allowed': syncStatus.isSyncing }"
            >
              {{ syncStatus.isSyncing ? 'Syncing...' : 'Sync Now' }}
            </button>
            <button
              @click="clearSyncErrors"
              v-if="syncStatus.errors && syncStatus.errors.length > 0"
              class="btn-secondary text-sm"
            >
              Clear Errors
            </button>
          </div>
        </div>

        <!-- Backup Management -->
        <div class="p-3.5 sm:p-4 bg-gray-800 border border-gray-600 rounded-lg">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h4 class="text-lg font-medium text-gray-200">📦 Encrypted Backups</h4>
            <span v-if="relayBackups.length > 0" class="text-sm text-gray-400">
              {{ relayBackups.length }} backup{{ relayBackups.length !== 1 ? 's' : '' }} available
            </span>
          </div>

          <p class="text-sm text-gray-400 mb-4">
            Encrypted snapshots of all your settings, immunity list, and follow list stored on Nostr relays. Up to 3 most recent backups are kept.
          </p>

          <!-- Loading Backups -->
          <div v-if="loadingBackups" class="text-center py-4">
            <div class="spinner h-6 w-6"></div>
            <p class="text-sm text-gray-400 mt-2">Loading backups...</p>
          </div>

          <!-- Backup List -->
          <div v-else-if="relayBackups.length > 0" class="space-y-2 mb-4">
            <div
              v-for="backup in relayBackups"
              :key="backup.dTag"
              class="p-3 border rounded-lg transition-all"
              :class="restoringBackup === backup.dTag
                ? 'border-zombie-green bg-green-900/20 shadow-lg shadow-zombie-green/20'
                : 'bg-gray-700 border-gray-600'"
            >
              <!-- Restoring Indicator -->
              <div v-if="restoringBackup === backup.dTag" class="mb-3 p-3 bg-zombie-green/10 border border-zombie-green/30 rounded-lg">
                <div class="flex items-center gap-3">
                  <div class="spinner h-5 w-5 shrink-0"></div>
                  <div>
                    <div class="text-zombie-green font-semibold">Restoring Backup...</div>
                    <div class="text-xs text-gray-400 mt-1">This may take a moment. Please wait.</div>
                  </div>
                </div>
              </div>

              <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div class="flex-1 min-w-0">
                  <div class="text-sm font-medium text-gray-200">
                    {{ formatBackupDate(backup.timestamp) }}
                  </div>
                  <div class="text-xs text-gray-400 mt-1 break-words">
                    {{ backup.metadata?.deviceInfo || 'Unknown device' }} ·
                    {{ backup.metadata?.backupReason || 'manual' }}
                    <span v-if="backup.metadata?.followCount" class="ml-1">
                      · {{ backup.metadata.followCount }} follows
                    </span>
                  </div>
                  <div class="text-xs text-gray-500 mt-1">
                    {{ formatBackupAge(backup.timestamp) }}
                  </div>
                </div>
                <div class="flex flex-wrap gap-2 shrink-0">
                  <button
                    @click="restoreBackup(backup.dTag)"
                    class="text-xs px-3 py-1.5 rounded transition-colors font-medium"
                    :class="restoringBackup === backup.dTag
                      ? 'bg-zombie-green/20 text-zombie-green border border-zombie-green/50 cursor-wait'
                      : restoringBackup
                        ? 'bg-gray-600 text-gray-400 cursor-not-allowed'
                        : 'bg-zombie-green hover:bg-green-600 text-black'"
                    :disabled="restoringBackup"
                    title="Restore this backup"
                  >
                    {{ restoringBackup === backup.dTag ? '⏳ Restoring...' : 'Restore' }}
                  </button>
                  <button
                    @click="deleteBackup(backup.dTag)"
                    class="text-xs px-3 py-1.5 bg-red-700 hover:bg-red-600 rounded transition-colors"
                    :class="{ 'opacity-50 cursor-not-allowed': restoringBackup }"
                    :disabled="restoringBackup"
                    title="Delete this backup"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- No Backups -->
          <div v-else class="text-center py-6 text-gray-400">
            <div class="text-3xl mb-2">📦</div>
            <p class="text-sm">No backups found on relay</p>
            <p class="text-xs text-gray-500 mt-1">Create your first backup below</p>
          </div>

          <!-- Backup Actions -->
          <div class="flex flex-wrap items-center gap-2">
            <button
              @click="createManualBackup"
              :disabled="creatingBackup"
              class="btn-primary text-sm"
              :class="{ 'opacity-50 cursor-not-allowed': creatingBackup }"
            >
              {{ creatingBackup ? 'Creating...' : 'Create Backup' }}
            </button>
            <button
              @click="refreshBackups"
              class="btn-secondary text-sm"
            >
              Refresh List
            </button>
            <button
              @click="deleteAllRelayData"
              class="btn-danger text-sm sm:ml-auto"
            >
              Delete All Relay Data
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="mt-6 card">
      <h3 class="section-title">App Information</h3>
      
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-sm">
        <div>
          <h4 class="text-base mb-2">About Plebs vs. Zombies</h4>
          <p class="text-gray-300 mb-2">
            Version: {{ appVersion }}
          </p>
          <p class="text-gray-300 mb-2">
            A utility for Nostr users to manage their follow lists by identifying and removing dormant accounts.
          </p>
          <p class="text-gray-400">
            Made with 🧠 for the Nostr community
          </p>
        </div>

        <div>
          <h4 class="text-base mb-2">Privacy & Data</h4>
          <p class="text-gray-300 mb-2">
            All data is stored locally in your browser.
          </p>
          <p class="text-gray-300 mb-2">
            No data is sent to any servers beyond standard Nostr relay communication.
          </p>
          <p class="text-gray-300">
            Your keys remain secure in your Nostr signer.
          </p>
        </div>

        <div>
          <h4 class="text-base mb-2">Support the Creator</h4>
          <p class="text-gray-300 mb-3">
            Like this app? Show your support!
          </p>
          <div class="space-y-2">
            <a
              href="https://jumble.social/users/npub1pvz2c9z4pau26xdwfya24d0qhn6ne8zp9vwjuyxw629wkj9vh5lsrrsd4h"
              target="_blank"
              class="flex items-center gap-2 text-xs px-3 py-2 bg-black/40 hover:bg-black/60 text-pleb-purple border border-pleb-purple/30 rounded transition-colors"
            >
              🤙 Follow on Nostr
            </a>
            <button
              @click="showZapModal"
              class="flex items-center gap-2 text-xs px-3 py-2 bg-black/40 hover:bg-black/60 text-pleb-gold border border-pleb-gold/30 rounded transition-colors w-full"
            >
              ⚡ Zap the Creator
            </button>
            <a
              href="https://github.com/dmnyc/plebs-vs-zombies"
              target="_blank"
              class="flex items-center gap-2 text-xs px-3 py-2 bg-black/40 hover:bg-black/60 text-gray-300 border border-white/15 rounded transition-colors"
            >
              🤓 View on GitHub
            </a>
          </div>
        </div>
      </div>
    </div>

    <!-- Zap Modal -->
    <Transition name="modal">
    <div
      v-if="zapModal.show"
      class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      @click="closeZapModal"
    >
      <div class="modal-panel bg-zombie-dark border border-gray-700 rounded-lg p-5 sm:p-6 max-w-md w-full max-h-[90vh] overflow-y-auto" @click.stop>
        <div class="flex items-center justify-between gap-2 mb-4">
          <h3 class="text-lg font-medium text-yellow-400 flex items-center gap-2">
            ⚡ Zap the Creator
          </h3>
          <button 
            @click="closeZapModal"
            class="w-9 h-9 grid place-items-center rounded-lg text-gray-400 hover:text-gray-200 hover:bg-white/5 text-xl"
            aria-label="Close"
          >
            ×
          </button>
        </div>
        
        <div class="text-center space-y-4">
          <div class="text-gray-300">
            Show your appreciation for Plebs vs Zombies!
          </div>
          
          <!-- QR Code -->
          <div class="flex justify-center">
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
              <code class="bg-gray-800 px-3 py-2 rounded text-yellow-400 text-xs sm:text-sm flex-1 min-w-0 break-all text-center">
                {{ zapModal.lightningAddress }}
              </code>
              <button 
                @click="copyLightningAddress"
                class="shrink-0 bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded"
                title="Copy Lightning Address"
              >
                📋
              </button>
            </div>
          </div>
          
          <!-- Action Buttons -->
          <div class="flex flex-wrap sm:flex-nowrap gap-3 mt-6">
            <button 
              @click="zapOnNostr"
              class="flex-1 bg-purple-700 hover:bg-purple-600 text-white px-4 py-2.5 rounded transition-colors whitespace-nowrap"
            >
              Zap on Nostr
            </button>
            <button 
              @click="closeZapModal"
              class="flex-1 bg-gray-700 hover:bg-gray-600 text-gray-300 px-4 py-2.5 rounded transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
    </Transition>
  </div>
</template>

<script>
import nostrService from '../services/nostrService';
import zombieService from '../services/zombieService';
import immunityService from '../services/immunityService';
import { format, formatDistanceToNow } from 'date-fns';
import { nip19 } from 'nostr-tools';
import { getVersionSync } from '../utils/version';
import Nip46Connection from '../components/Nip46Connection.vue';
import { useRelaySync } from '../composables/useRelaySync';
import relayBackupService from '../services/settings/relayBackupService';
import syncManager from '../services/syncManager';
import { getSignerDisplayLabel } from '../utils/signerEnvironment';

export default {
  name: 'SettingsView',
  components: {
    Nip46Connection
  },
  setup() {
    // Use relay sync composable
    const {
      syncStatus,
      lastSyncFormatted,
      syncAll,
      clearErrors
    } = useRelaySync();

    return {
      syncStatus,
      lastSyncFormatted,
      syncAll,
      clearSyncErrors: clearErrors
    };
  },
  data() {
    return {
      isConnected: false,
      pubkey: null,
      npub: null,
      relays: [],
      newRelay: '',
      newNip65Relay: '',
      newNip65Role: 'both',
      nip65Loading: false,
      nip65Busy: false,
      nip65Error: null,
      nip65Notice: null,
      thresholds: {
        fresh: 180,
        rotting: 365,
        ancient: 730
      },
      batchSize: 30,
      autoBackupOnScan: true,
      useEnhancedScanning: false,
      loading: false,
      immunityRecords: [],
      profilesLoading: false,
      profileData: new Map(),
      userRelayList: null,
      signingMethod: nostrService.getSigningMethod() || 'nip07', // Track current signing method
      isBunkerConnected: false, // Track NIP-46 connection status
      zapModal: {
        show: false,
        lightningAddress: 'plebsvszombies@rizful.com',
        qrCode: ''
      },
      // Relay sync data
      relayBackups: [],
      loadingBackups: false,
      creatingBackup: false,
      restoringBackup: null // Track which backup is being restored (dTag)
    };
  },
  computed: {
    signerDisplayLabel() {
      return getSignerDisplayLabel(this.signingMethod) || 'Nostr Signer';
    },
    isValidRelay() {
      if (!this.newRelay) return false;

      try {
        const url = new URL(this.newRelay);
        return url.protocol === 'wss:' || url.protocol === 'ws:';
      } catch (error) {
        return false;
      }
    },
    isValidNip65Relay() {
      if (!this.newNip65Relay) return false;
      try {
        const url = new URL(this.newNip65Relay.trim());
        return url.protocol === 'wss:' || url.protocol === 'ws:';
      } catch (error) {
        return false;
      }
    },
    nip65Relays() {
      const list = this.userRelayList;
      if (!list) return [];
      const rows = [];
      (list.bothRelays || []).forEach((url) => rows.push({ url, role: 'both' }));
      (list.writeRelays || []).forEach((url) => rows.push({ url, role: 'write' }));
      (list.readRelays || []).forEach((url) => rows.push({ url, role: 'read' }));
      return rows;
    },
    appVersion() {
      return getVersionSync();
    }
  },
  watch: {
    // When a relay sync completes, thresholds/batch size may have just been
    // pulled from the relay into the underlying services. The form snapshots
    // those values once at mount, so on a fresh device it can briefly show
    // defaults until the async sync lands. Re-read just those display fields
    // when a sync finishes — scoped narrowly so we never clobber an unsaved
    // relay-list edit or other in-progress form input.
    'syncStatus.isSyncing'(isSyncing, wasSyncing) {
      if (wasSyncing && !isSyncing) {
        this.thresholds = {
          fresh: zombieService.zombieThresholds.fresh,
          rotting: zombieService.zombieThresholds.rotting,
          ancient: zombieService.zombieThresholds.ancient
        };
        this.batchSize = zombieService.batchSize;
      }
    }
  },
  methods: {
    goToZombieHunting() {
      this.$router.push('/hunt');
    },

    updateConnectionStatus() {
      // Get the current signing method from nostrService (source of truth)
      this.signingMethod = nostrService.getSigningMethod();
      
      console.log('🔍 Settings updateConnectionStatus:', {
        signingMethod: this.signingMethod,
        hasPubkey: !!nostrService.pubkey,
        extensionConnected: nostrService.extensionConnected,
        nip46Connected: nostrService.nip46Service?.isConnected()
      });
      
      // Get connection status from nostrService
      this.isConnected = !!(nostrService.pubkey && 
        ((nostrService.getSigningMethod() === 'nip07' && nostrService.extensionConnected) ||
         (nostrService.getSigningMethod() === 'nip46' && nostrService.nip46Service.isConnected())));
      
      console.log('✅ Settings connection status result:', this.isConnected);
      
      // Get pubkey and npub from nostrService if connected
      if (this.isConnected && nostrService.pubkey) {
        this.pubkey = nostrService.pubkey;
        this.npub = nostrService.hexToNpub(this.pubkey);
      } else {
        this.pubkey = null;
        this.npub = null;
      }
      
      // Update bunker connection status
      if (this.signingMethod === 'nip07') {
        this.isBunkerConnected = false;
      } else if (this.signingMethod === 'nip46') {
        this.isBunkerConnected = nostrService.isBunkerReady();
      }
      
      console.log('🔄 Settings connection status updated:', {
        signingMethod: this.signingMethod,
        isConnected: this.isConnected,
        hasPubkey: !!this.pubkey
      });
    },

    logout() {
      // Call the proper logout function from nostrService
      nostrService.logout();
      
      // Update local state
      this.isConnected = false;
      this.pubkey = null;
      this.npub = null;
      this.isBunkerConnected = false;
      
      // Update connection status to reflect logout
      this.updateConnectionStatus();
      
      // Emit logout event to parent App component to handle navigation
      this.$emit('logout');
      
      console.log('✅ Logged out completely from Settings');
    },
    copyToClipboard(text) {
      navigator.clipboard.writeText(text)
        .then(() => {
          alert('Copied to clipboard!');
        })
        .catch(err => {
          console.error('Failed to copy text:', err);
        });
    },
    addRelay() {
      if (!this.isValidRelay) return;
      
      if (!this.relays.includes(this.newRelay)) {
        this.relays.push(this.newRelay);
        this.newRelay = '';
      }
    },
    removeRelay(index) {
      this.relays.splice(index, 1);
    },
    roleToFlags(role) {
      if (role === 'read') return { read: true, write: false };
      if (role === 'write') return { read: false, write: true };
      return { read: true, write: true };
    },
    async refreshNip65() {
      this.nip65Error = null;
      this.nip65Notice = null;
      this.nip65Loading = true;
      try {
        await nostrService.fetchUserRelayList();
        this.userRelayList = nostrService.userRelayList;
        this.nip65Notice = this.userRelayList
          ? 'Relay list refreshed.'
          : 'No relay list found on your relays.';
      } catch (error) {
        this.nip65Error = error?.message || 'Failed to refresh relay list.';
      } finally {
        this.nip65Loading = false;
      }
    },
    async addNip65Relay() {
      if (!this.isValidNip65Relay || this.nip65Busy) return;
      this.nip65Error = null;
      this.nip65Notice = null;
      this.nip65Busy = true;
      try {
        const result = await nostrService.addRelayToNip65(
          this.newNip65Relay.trim(),
          this.roleToFlags(this.newNip65Role)
        );
        this.userRelayList = result.relayList || nostrService.userRelayList;
        this.nip65Notice = `Published to ${result.publishedToRelays} relay(s).`;
        this.newNip65Relay = '';
      } catch (error) {
        this.nip65Error = error?.message || 'Failed to add relay.';
      } finally {
        this.nip65Busy = false;
      }
    },
    async removeNip65Relay(url) {
      if (this.nip65Busy) return;
      if (!confirm(`Remove ${url} from your published NIP-65 relay list?`)) return;
      this.nip65Error = null;
      this.nip65Notice = null;
      this.nip65Busy = true;
      try {
        const result = await nostrService.removeRelayFromNip65(url);
        this.userRelayList = result.relayList || nostrService.userRelayList;
        this.nip65Notice = `Published to ${result.publishedToRelays} relay(s).`;
      } catch (error) {
        this.nip65Error = error?.message || 'Failed to remove relay.';
      } finally {
        this.nip65Busy = false;
      }
    },
    async setNip65Role(url, role) {
      if (this.nip65Busy) return;
      this.nip65Error = null;
      this.nip65Notice = null;
      this.nip65Busy = true;
      try {
        const result = await nostrService.addRelayToNip65(url, this.roleToFlags(role));
        this.userRelayList = result.relayList || nostrService.userRelayList;
        this.nip65Notice = `Updated. Published to ${result.publishedToRelays} relay(s).`;
      } catch (error) {
        this.nip65Error = error?.message || 'Failed to update relay role.';
        // Force the <select> back to the source-of-truth value after a failure.
        this.userRelayList = nostrService.userRelayList
          ? { ...nostrService.userRelayList }
          : null;
      } finally {
        this.nip65Busy = false;
      }
    },
    formatDate(timestamp) {
      if (!timestamp) return 'Unknown';
      
      try {
        // Nostr timestamps are Unix timestamps in seconds
        // Convert to milliseconds for JavaScript Date
        const date = new Date(timestamp * 1000);
        return date.toLocaleString();
      } catch (error) {
        console.warn('Failed to format timestamp:', timestamp, error);
        return 'Invalid date';
      }
    },
    async saveSettings() {
      try {
        // Save zombie thresholds
        zombieService.setThresholds(
          this.thresholds.fresh,
          this.thresholds.rotting,
          this.thresholds.ancient
        );
        
        // Save batch size
        zombieService.setBatchSize(this.batchSize);
        
        // Save auto backup setting
        localStorage.setItem('autoBackupOnScan', JSON.stringify(this.autoBackupOnScan));
        
        // Save enhanced scanning setting
        localStorage.setItem('useEnhancedScanning', JSON.stringify(this.useEnhancedScanning));
        
        // Save relays
        nostrService.relays = [...this.relays];
        
        alert('Settings saved successfully!');
      } catch (error) {
        console.error('Failed to save settings:', error);
        alert('Failed to save settings. See console for details.');
      }
    },
    loadSettings() {
      // Load zombie thresholds
      this.thresholds = {
        fresh: zombieService.zombieThresholds.fresh,
        rotting: zombieService.zombieThresholds.rotting,
        ancient: zombieService.zombieThresholds.ancient
      };
      
      // Load batch size
      this.batchSize = zombieService.batchSize;
      
      // Load auto backup setting
      const autoBackupSetting = localStorage.getItem('autoBackupOnScan');
      this.autoBackupOnScan = autoBackupSetting !== null ? JSON.parse(autoBackupSetting) : true;
      
      // Load enhanced scanning setting
      const enhancedScanningSetting = localStorage.getItem('useEnhancedScanning');
      this.useEnhancedScanning = enhancedScanningSetting !== null ? JSON.parse(enhancedScanningSetting) : false;
      
      // Load relays
      this.relays = [...nostrService.relays];
      
      // Load user's NIP-65 relay list
      this.userRelayList = nostrService.userRelayList;
      
      // Check if connected
      this.isConnected = !!nostrService.pubkey;
      if (this.isConnected) {
        this.pubkey = nostrService.pubkey;
        this.npub = nostrService.hexToNpub(this.pubkey);
      }
    },
    async loadImmunityRecords() {
      this.loading = true;
      try {
        await immunityService.init();
        this.immunityRecords = await immunityService.getAllImmunityRecords();
        
        // Fetch profile data for immunity records
        if (this.immunityRecords.length > 0) {
          this.fetchImmunityProfiles();
        }
      } catch (error) {
        console.error('Failed to load immunity records:', error);
      } finally {
        this.loading = false;
      }
    },
    
    async fetchImmunityProfiles() {
      if (this.immunityRecords.length === 0) return;
      
      this.profilesLoading = true;
      try {
        const pubkeys = this.immunityRecords.map(record => record.pubkey);
        console.log(`Fetching profiles for ${pubkeys.length} immunity records...`);
        
        this.profileData = await nostrService.getProfileMetadata(pubkeys, (progress) => {
          // Optional: could add progress callback here
          console.log('Profile loading progress:', progress);
        });
        
        console.log(`Loaded ${this.profileData.size} profiles for immunity records`);
      } catch (error) {
        console.error('Failed to fetch immunity profiles:', error);
      } finally {
        this.profilesLoading = false;
      }
    },
    formatPubkey(pubkey) {
      if (!pubkey) return '';
      return pubkey.substring(0, 8) + '...' + pubkey.substring(pubkey.length - 8);
    },
    
    getProfileForPubkey(pubkey) {
      return this.profileData.get(pubkey) || null;
    },
    
    getDisplayName(pubkey) {
      const profile = this.getProfileForPubkey(pubkey);
      if (profile && (profile.display_name || profile.name)) {
        return profile.display_name || profile.name;
      }
      return this.formatPubkey(pubkey);
    },
    
    getProfilePicture(pubkey) {
      const profile = this.getProfileForPubkey(pubkey);
      return profile?.picture || '/default-avatar.svg';
    },
    
    handleAvatarError(event) {
      event.target.src = '/default-avatar.svg';
    },
    formatDate(timestamp) {
      if (!timestamp) return '';
      return format(new Date(timestamp), 'MMM d, yyyy');
    },
    viewImmuneProfile(pubkey) {
      try {
        const npub = nip19.npubEncode(pubkey);
        const profileUrl = `https://primal.net/profile/${npub}`;
        window.open(profileUrl, '_blank');
      } catch (error) {
        console.error('Failed to generate profile URL:', error);
        navigator.clipboard.writeText(pubkey).then(() => {
          alert('Pubkey copied to clipboard');
        });
      }
    },
    async revokeImmunity(pubkey) {
      const record = this.immunityRecords.find(r => r.pubkey === pubkey);
      const displayPubkey = this.formatPubkey(pubkey);
      
      if (!confirm(`Revoke immunity for ${displayPubkey}?\n\nReason: ${record?.reason || 'Unknown'}\n\nThis account will appear in future zombie scans.`)) {
        return;
      }
      
      try {
        await immunityService.revokeImmunity(pubkey);
        await this.loadImmunityRecords();
        alert('Immunity revoked successfully!');
      } catch (error) {
        console.error('Failed to revoke immunity:', error);
        alert('Failed to revoke immunity. See console for details.');
      }
    },
    async clearAllImmunity() {
      if (!confirm(`Clear ALL immunity records?\n\nThis will remove immunity for ${this.immunityRecords.length} accounts.\n\nThis action cannot be undone!`)) {
        return;
      }
      
      if (!confirm('Are you absolutely sure? This will remove all whitelist entries.')) {
        return;
      }
      
      try {
        await immunityService.clearAllImmunity();
        await this.loadImmunityRecords();
        alert('All immunity records cleared!');
      } catch (error) {
        console.error('Failed to clear immunity records:', error);
        alert('Failed to clear immunity records. See console for details.');
      }
    },
    async exportImmunityList() {
      try {
        const result = await immunityService.exportImmunityList();
        if (result.success) {
          alert(`Immunity list exported as ${result.filename}`);
        } else {
          alert(`Failed to export: ${result.error}`);
        }
      } catch (error) {
        console.error('Failed to export immunity list:', error);
        alert('Failed to export immunity list. See console for details.');
      }
    },
    async importImmunityList(event) {
      const file = event.target.files[0];
      if (!file) return;
      
      try {
        const reader = new FileReader();
        reader.onload = async (e) => {
          try {
            const result = await immunityService.importImmunityList(e.target.result);
            if (result.success) {
              await this.loadImmunityRecords();
              alert(`Successfully imported ${result.imported} immunity records!`);
            } else {
              alert(`Failed to import: ${result.error}`);
            }
          } catch (error) {
            console.error('Failed to import immunity list:', error);
            alert('Failed to import immunity list. See console for details.');
          }
        };
        reader.readAsText(file);
      } catch (error) {
        console.error('Failed to read file:', error);
        alert('Failed to read file. See console for details.');
      }
      
      // Reset file input
      event.target.value = '';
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
      const nostrUrl = `https://jumble.social/users/${creatorNpub}`;
      window.open(nostrUrl, '_blank');
    },

    // Relay Sync Methods
    async manualSync() {
      try {
        const result = await this.syncAll();
        if (result.success) {
          alert(`Sync complete! Synced ${result.synced.length} services.`);
        } else {
          alert(`Sync failed: ${result.message || result.error}`);
        }
      } catch (error) {
        console.error('Manual sync failed:', error);
        alert(`Sync error: ${error.message}`);
      }
    },

    formatServiceName(serviceName) {
      const nameMap = {
        'zombieClassification': 'Zombie Classification',
        'scanSettings': 'Scan Settings',
        'batchSettings': 'Batch Settings',
        'relayConfig': 'Relay Configuration',
        'immunityList': 'Immunity List',
        'preferences': 'Preferences'
      };
      return nameMap[serviceName] || serviceName;
    },

    // Backup Methods
    async loadBackups() {
      this.loadingBackups = true;
      try {
        this.relayBackups = await relayBackupService.listBackups();
        console.log(`Loaded ${this.relayBackups.length} backups from relay`);
      } catch (error) {
        console.error('Failed to load backups:', error);
      } finally {
        this.loadingBackups = false;
      }
    },

    async refreshBackups() {
      await this.loadBackups();
    },

    async createManualBackup() {
      if (!confirm('Create a backup of all your settings?\n\nThis will be encrypted and stored on Nostr relays.')) {
        return;
      }

      this.creatingBackup = true;
      try {
        const result = await relayBackupService.createBackup('manual');
        if (result.success) {
          alert('Backup created successfully!');
          await this.loadBackups();
        } else {
          alert(`Failed to create backup: ${result.error}`);
        }
      } catch (error) {
        console.error('Failed to create backup:', error);
        alert(`Backup error: ${error.message}`);
      } finally {
        this.creatingBackup = false;
      }
    },

    async restoreBackup(dTag) {
      const backup = this.relayBackups.find(b => b.dTag === dTag);
      const backupDate = backup ? this.formatBackupDate(backup.timestamp) : dTag;
      const followCount = backup?.metadata?.followCount || 0;

      const confirmMessage = followCount > 0
        ? `Restore from backup?\n\nBackup: ${backupDate}\nFollows: ${followCount}\n\nThis will restore:\n- All settings\n- Immunity list\n- Follow list (${followCount} follows)\n\nYour current follow list will be replaced!`
        : `Restore settings from backup?\n\nBackup: ${backupDate}\n\nThis will restore all settings and immunity list.`;

      if (!confirm(confirmMessage)) {
        return;
      }

      this.restoringBackup = dTag;

      try {
        const result = await relayBackupService.restoreBackup(dTag, { publishFollowList: true });
        if (result.success) {
          const restoredItems = result.restored.join(', ');
          const followMessage = result.followListRestored
            ? `\n\nFollow list restored: ${result.followCount} follows`
            : '';

          alert(`Backup restored successfully!\n\nRestored: ${restoredItems}${followMessage}\n\nPlease reload the page to see the restored settings.`);

          // Reload settings
          this.loadSettings();
          await this.loadImmunityRecords();
        } else {
          alert(`Failed to restore backup: ${result.error}`);
        }
      } catch (error) {
        console.error('Failed to restore backup:', error);
        alert(`Restore error: ${error.message}`);
      } finally {
        this.restoringBackup = null;
      }
    },

    async deleteBackup(dTag) {
      const backup = this.relayBackups.find(b => b.dTag === dTag);
      const backupDate = backup ? this.formatBackupDate(backup.timestamp) : dTag;

      if (!confirm(`Delete this backup?\n\nBackup: ${backupDate}\n\nThis action cannot be undone.`)) {
        return;
      }

      try {
        const success = await relayBackupService.deleteBackup(dTag);
        if (success) {
          alert('Backup deleted successfully!');
          await this.loadBackups();
        } else {
          alert('Failed to delete backup.');
        }
      } catch (error) {
        console.error('Failed to delete backup:', error);
        alert(`Delete error: ${error.message}`);
      }
    },

    async deleteAllRelayData() {
      if (!confirm('Delete ALL data from Nostr relays?\n\nThis will remove:\n- All settings\n- All backups\n- Immunity list\n\nYour local settings will remain unchanged.\n\nThis action cannot be undone!')) {
        return;
      }

      if (!confirm('Are you absolutely sure?\n\nThis will delete everything from relays.')) {
        return;
      }

      try {
        const result = await syncManager.deleteAllData();
        if (result.success) {
          alert(`All relay data deleted.\n\nDeleted: ${result.deleted.join(', ')}`);
          await this.loadBackups();
        } else {
          alert(`Failed to delete all data: ${result.error}`);
        }
      } catch (error) {
        console.error('Failed to delete all relay data:', error);
        alert(`Delete error: ${error.message}`);
      }
    },

    formatBackupDate(timestamp) {
      if (!timestamp) return 'Unknown date';
      const date = new Date(timestamp * 1000);
      return format(date, 'MMM d, yyyy h:mm a');
    },

    formatBackupAge(timestamp) {
      if (!timestamp) return '';
      const date = new Date(timestamp * 1000);
      return formatDistanceToNow(date, { addSuffix: true });
    }
  },
  async mounted() {
    this.loadSettings();
    await this.loadImmunityRecords();

    // Update connection status from nostrService (single source of truth)
    this.updateConnectionStatus();

    // Load additional data if connected
    if (this.isConnected) {
      try {
        // Load relays
        this.relays = [...nostrService.relays];

        // Load user's NIP-65 relay list if available
        this.userRelayList = nostrService.userRelayList;
        console.log('📋 Initial userRelayList from nostrService:', !!this.userRelayList);

        // If we don't have relay list yet, try to fetch it
        if (!this.userRelayList && nostrService.pubkey) {
          try {
            console.log('🔄 Settings: Fetching user relay list for pubkey:', nostrService.pubkey.substring(0, 8) + '...');
            console.log('📋 Settings: Before fetch - userRelayList:', !!this.userRelayList);
            await nostrService.fetchUserRelayList();
            this.userRelayList = nostrService.userRelayList;
            console.log('✅ Settings: After fetch - userRelayList:', !!this.userRelayList);
            if (this.userRelayList) {
              console.log('📋 Relay list details:', {
                readRelays: Object.keys(this.userRelayList).filter(url => this.userRelayList[url].read).length,
                writeRelays: Object.keys(this.userRelayList).filter(url => this.userRelayList[url].write).length
              });
            }
          } catch (relayError) {
            console.warn('⚠️ Could not load user relay list:', relayError);
          }
        } else if (!nostrService.pubkey) {
          console.warn('⚠️ Cannot fetch relay list - nostrService.pubkey not available');
        }

        // Load relay backups
        console.log('📦 Loading relay backups...');
        await this.loadBackups();
      } catch (error) {
        console.warn('Could not load settings data:', error);
      }
    }
  }
};
</script>