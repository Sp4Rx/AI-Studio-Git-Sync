// AI Studio Git Sync — Manifest V3 Background Service Worker

const AI_STUDIO_HOST = 'aistudio.google.com';
const SIDE_PANEL_PATH = 'index.html';

/**
 * Checks whether a tab URL belongs to Google AI Studio.
 * @param {string | undefined} url
 * @returns {boolean}
 */
function isAiStudioUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.hostname === AI_STUDIO_HOST;
  } catch {
    return false;
  }
}

/**
 * Enables or disables the toolbar action and side panel for a given tab.
 * @param {number} tabId
 * @param {string | undefined} url
 */
async function updateTabExtensionState(tabId, url) {
  const allowed = isAiStudioUrl(url);
  try {
    if (allowed) {
      await chrome.action.enable(tabId);
      await chrome.sidePanel.setOptions({
        tabId,
        path: SIDE_PANEL_PATH,
        enabled: true,
      });
    } else {
      await chrome.action.disable(tabId);
      await chrome.sidePanel.setOptions({
        tabId,
        enabled: false,
      });
    }
  } catch (err) {
    console.warn('[AI Studio Git Sync] Failed to update tab state:', err);
  }
}

/**
 * Syncs action & side panel state across all currently open tabs.
 */
async function syncAllTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    await Promise.all(
      tabs
        .filter((tab) => typeof tab.id === 'number')
        .map((tab) => updateTabExtensionState(tab.id, tab.url)),
    );
  } catch (err) {
    console.warn('[AI Studio Git Sync] Failed to sync existing tabs:', err);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    // Disable action globally by default; only enable on aistudio.google.com tabs.
    await chrome.action.disable();
    await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true});
    await syncAllTabs();
  } catch (err) {
    console.warn('[AI Studio Git Sync] Initialization error:', err);
  }
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    await chrome.action.disable();
    await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true});
    await syncAllTabs();
  } catch (err) {
    console.warn('[AI Studio Git Sync] Startup error:', err);
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === 'complete' || changeInfo.status === 'loading') {
    updateTabExtensionState(tabId, changeInfo.url ?? tab.url);
  }
});

chrome.tabs.onActivated.addListener(async ({tabId}) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    await updateTabExtensionState(tabId, tab.url);
  } catch {
    // Tab may have closed before retrieval
  }
});
