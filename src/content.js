// AI Studio Git Sync — ISOLATED World Content Script
// Bridges the Side Panel with Google AI Studio's Angular Material file tree and MAIN world Monaco APIs.

(function initAiStudioContentScript() {
  if (window.__AI_STUDIO_GIT_SYNC_CONTENT_LOADED__) return;
  window.__AI_STUDIO_GIT_SYNC_CONTENT_LOADED__ = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let reqCounter = 0;

  function nextRequestId(prefix) {
    reqCounter += 1;
    return `${prefix}_${Date.now()}_${reqCounter}`;
  }

  /**
   * Sends a CustomEvent to page-context.js (MAIN world) and awaits the matching result event.
   */
  function callPageContext(requestEvent, resultEvent, payload = {}, timeoutMs = 6000) {
    return new Promise((resolve) => {
      const requestId = nextRequestId(requestEvent);
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        window.removeEventListener(resultEvent, handler);
        resolve({requestId, success: false, error: `Timeout waiting for ${resultEvent}`});
      }, timeoutMs);

      function handler(ev) {
        const detail = ev?.detail;
        if (!detail || detail.requestId !== requestId) return;
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener(resultEvent, handler);
        resolve(detail);
      }

      window.addEventListener(resultEvent, handler);
      window.dispatchEvent(
        new CustomEvent(requestEvent, {
          detail: {...payload, requestId},
        }),
      );
    });
  }

  function normalizePath(p) {
    return String(p || '')
      .replace(/^file:\/\//i, '')
      .replace(/^\/+/, '')
      .replace(/\\/g, '/');
  }

  /**
   * Extracts clean display name from a tree node by stripping icon elements.
   * @param {Element} node
   * @returns {string}
   */
  function getTreeNodeName(node) {
    const clone = node.cloneNode(true);
    clone
      .querySelectorAll('mat-icon, svg, [aria-hidden="true"], button[aria-label*="more" i], button[aria-label*="menu" i]')
      .forEach((el) => el.remove());
    return (clone.textContent || '').replace(/\s+/g, ' ').trim();
  }

  /**
   * Reads numeric aria-level for a tree node (defaults to 1).
   * @param {Element} node
   * @returns {number}
   */
  function getNodeLevel(node) {
    const raw = node.getAttribute('aria-level');
    const parsed = raw ? parseInt(raw, 10) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  }

  function getTreeNodes() {
    return Array.from(document.querySelectorAll('mat-tree-node, [role="treeitem"]'));
  }

  function getTreeContainer() {
    return (
      document.querySelector('mat-tree.cdk-drop-list') ||
      document.querySelector('mat-tree') ||
      document.querySelector('[role="tree"]')
    );
  }

  /**
   * Finds the clickable toggle button or node itself to expand/collapse a folder node.
   */
  function clickFolderToggle(node) {
    const toggleBtn =
      node.querySelector('button[matTreeNodeToggle]') ||
      node.querySelector('button[aria-label*="toggle" i]') ||
      node.querySelector('button');
    if (toggleBtn instanceof HTMLElement) {
      toggleBtn.click();
    } else if (node instanceof HTMLElement) {
      node.click();
    }
  }

  /**
   * Navigates through the file tree to locate the exact DOM node for a relative path
   * (expanding collapsed parent folders along the way).
   * @param {string} relativePath
   * @returns {Promise<Element | null>}
   */
  async function navigateToFolder(relativePath) {
    const segments = normalizePath(relativePath).split('/').filter(Boolean);
    if (segments.length === 0) return null;

    let searchStartIndex = 0;
    let baseLevel = null;
    let currentNode = null;

    for (let depth = 0; depth < segments.length; depth += 1) {
      const targetSegment = segments[depth];
      const nodes = getTreeNodes();
      if (nodes.length === 0) return null;

      if (baseLevel === null) {
        baseLevel = Math.min(...nodes.map(getNodeLevel));
      }

      const expectedLevel = baseLevel + depth;
      let foundIndex = -1;

      for (let i = searchStartIndex; i < nodes.length; i += 1) {
        const node = nodes[i];
        const level = getNodeLevel(node);
        // Stop scanning if we ascended out of the parent folder subtree
        if (depth > 0 && level < expectedLevel) {
          break;
        }
        if (level === expectedLevel && getTreeNodeName(node) === targetSegment) {
          foundIndex = i;
          break;
        }
      }

      if (foundIndex === -1) {
        return null;
      }

      currentNode = nodes[foundIndex];
      const isLast = depth === segments.length - 1;

      if (!isLast) {
        const expanded = currentNode.getAttribute('aria-expanded');
        if (expanded === 'false') {
          clickFolderToggle(currentNode);
          await sleep(180);
        }
        searchStartIndex = foundIndex + 1;
      }
    }

    return currentNode;
  }

  /**
   * Opens a file in AI Studio's file tree and polls Monaco until the active model matches.
   * @param {string} filePath
   * @returns {Promise<boolean>}
   */
  async function openFileInTree(filePath) {
    const normalized = normalizePath(filePath);
    const node = await navigateToFolder(normalized);
    if (!node || !(node instanceof HTMLElement)) {
      return false;
    }

    node.scrollIntoView({block: 'nearest'});
    node.click();

    const fileName = normalized.split('/').pop() || normalized;
    const deadline = Date.now() + 2500;

    while (Date.now() < deadline) {
      const active = await callPageContext('GetActiveModelUri', 'GetActiveModelUriResult', {}, 1200);
      const activePath = normalizePath(active.path || active.uri);
      if (
        activePath === normalized ||
        activePath.endsWith('/' + normalized) ||
        (!normalized.includes('/') && activePath.split('/').pop() === fileName)
      ) {
        return true;
      }
      await sleep(100);
    }

    return true;
  }

  /**
   * Polls for and clicks AI Studio's workspace Save button when Auto Save is enabled.
   */
  async function clickWorkspaceSaveButton() {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const buttons = Array.from(document.querySelectorAll('button'));
      const saveBtn = buttons.find((btn) => {
        if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') return false;
        const label = (btn.getAttribute('aria-label') || '').trim().toLowerCase();
        const text = (btn.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        return label === 'save' || label.includes('save app') || text === 'save';
      });
      if (saveBtn) {
        saveBtn.click();
        return true;
      }
      await sleep(150);
    }
    return false;
  }

  /**
   * Fallback editor update when Monaco direct setValue fails.
   */
  function updateTextareaFallback(fileText) {
    const textarea = document.querySelector('.monaco-editor textarea, textarea.inputarea');
    if (!(textarea instanceof HTMLTextAreaElement)) return false;
    textarea.focus();
    const nativeSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value',
    )?.set;
    if (nativeSetter) {
      nativeSetter.call(textarea, fileText);
    } else {
      textarea.value = fileText;
    }
    textarea.dispatchEvent(new Event('input', {bubbles: true}));
    textarea.dispatchEvent(new Event('change', {bubbles: true}));
    return true;
  }

  /**
   * Delegates a simulated file drop into the MAIN world targeting a specific DOM element.
   */
  async function dropFileOntoElement(targetEl, fileName, filePath, fileType, fileDataBase64) {
    let cleanupTargetId = false;
    let targetElementId = targetEl.id;
    if (!targetElementId) {
      targetElementId = nextRequestId('aistudio-sync-drop');
      targetEl.id = targetElementId;
      cleanupTargetId = true;
    }

    return callPageContext(
      'SimulateFileDropMainWorld',
      'SimulateFileDropMainWorldResult',
      {
        targetElementId,
        fileName,
        filePath,
        fileType,
        fileDataBase64,
        cleanupTargetId,
      },
      6000,
    );
  }

  /**
   * Main sync handler: updates existing text files via Monaco or uploads new/binary files via MAIN world drop.
   */
  async function handleSync(payload) {
    const {
      filePath,
      fileName,
      fileText,
      fileType = 'text/plain',
      fileDataBase64 = '',
      isBinary = false,
      autoSave = false,
    } = payload;

    const normalized = normalizePath(filePath || fileName);
    const resolvedName = fileName || normalized.split('/').pop() || normalized;

    // Existing text/code files: open in tree -> SyncFileToMonaco -> optional Save button
    if (!isBinary && typeof fileText === 'string') {
      const opened = await openFileInTree(normalized);
      if (opened) {
        const result = await callPageContext(
          'SyncFileToMonaco',
          'SyncFileToMonacoResult',
          {
            filePath: normalized,
            fileName: resolvedName,
            fileText,
            autoSave,
          },
          5000,
        );

        let updated = Boolean(result.success);
        if (!updated) {
          updated = updateTextareaFallback(fileText);
        }

        if (updated) {
          if (autoSave) {
            await sleep(120);
            await clickWorkspaceSaveButton();
          }
          return {success: true, method: result.success ? 'monaco' : 'textarea'};
        }
      }
    }

    // New files or binary files: delegate simulated drop to MAIN world targeting the main tree container
    const treeContainer = getTreeContainer();
    if (!treeContainer) {
      return {
        success: false,
        error: 'Could not locate AI Studio file tree container for upload.',
      };
    }

    const base64Payload =
      fileDataBase64 ||
      (typeof fileText === 'string'
        ? btoa(unescape(encodeURIComponent(fileText)))
        : '');

    const dropRes = await dropFileOntoElement(
      treeContainer,
      resolvedName,
      normalized,
      fileType,
      base64Payload,
    );

    if (dropRes.success && autoSave) {
      await sleep(300);
      await clickWorkspaceSaveButton();
    }

    return {
      success: Boolean(dropRes.success),
      method: 'drop',
      error: dropRes.error,
    };
  }

  /**
   * Injects a dismissible floating draggable widget in the bottom-right corner of AI Studio
   * allowing the user to manually drop a nested file directly onto its target folder node.
   */
  function createLocalDraggableWidget(fileName, filePath, fileType, fileDataBase64) {
    const existing = document.getElementById('aistudio-git-sync-drag-widget');
    if (existing) existing.remove();

    let isDraggingWidget = false;
    let highlightedNode = null;

    const clearHighlight = () => {
      if (highlightedNode instanceof HTMLElement) {
        highlightedNode.style.outline = '';
        highlightedNode.style.backgroundColor = '';
      }
      highlightedNode = null;
    };

    const cleanup = () => {
      clearHighlight();
      document.removeEventListener('dragenter', onDocDragEnter, true);
      document.removeEventListener('dragover', onDocDragOver, true);
      document.removeEventListener('drop', onDocDrop, true);
      widget.remove();
    };

    const widget = document.createElement('div');
    widget.id = 'aistudio-git-sync-drag-widget';
    widget.setAttribute('draggable', 'true');
    Object.assign(widget.style, {
      position: 'fixed',
      right: '24px',
      bottom: '24px',
      zIndex: '2147483647',
      width: '300px',
      padding: '14px 16px',
      borderRadius: '12px',
      background: '#1E222A',
      color: '#F8FAFC',
      border: '1px solid #EA580C',
      boxShadow: '0 14px 36px rgba(0, 0, 0, 0.35)',
      fontFamily: '"Outfit", system-ui, -apple-system, sans-serif',
      cursor: 'grab',
      userSelect: 'none',
    });

    const headerRow = document.createElement('div');
    Object.assign(headerRow.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '8px',
      marginBottom: '6px',
    });

    const titleEl = document.createElement('div');
    titleEl.textContent = `Upload: ${filePath}`;
    Object.assign(titleEl.style, {
      fontSize: '13px',
      fontWeight: '600',
      color: '#FDBA74',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Dismiss upload widget');
    Object.assign(closeBtn.style, {
      background: 'transparent',
      border: 'none',
      color: '#94A3B8',
      fontSize: '18px',
      lineHeight: '1',
      cursor: 'pointer',
      padding: '2px 4px',
    });
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      cleanup();
    });

    const descEl = document.createElement('div');
    descEl.textContent = 'Drag me onto your target folder in the file tree!';
    Object.assign(descEl.style, {
      fontSize: '12px',
      lineHeight: '1.4',
      color: '#E2E8F0',
    });

    headerRow.appendChild(titleEl);
    headerRow.appendChild(closeBtn);
    widget.appendChild(headerRow);
    widget.appendChild(descEl);

    widget.addEventListener('dragstart', (e) => {
      isDraggingWidget = true;
      widget.style.opacity = '0.75';
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('text/plain', filePath);
      }
    });

    widget.addEventListener('dragend', () => {
      isDraggingWidget = false;
      widget.style.opacity = '1';
      clearHighlight();
    });

    function findTreeTarget(target) {
      if (!(target instanceof Element)) return null;
      return target.closest('mat-tree-node, [role="treeitem"]');
    }

    function onDocDragEnter(e) {
      if (!isDraggingWidget) return;
      const node = findTreeTarget(e.target);
      if (node) {
        e.preventDefault();
        if (highlightedNode !== node) {
          clearHighlight();
          highlightedNode = node;
          if (highlightedNode instanceof HTMLElement) {
            highlightedNode.style.outline = '2px solid #EA580C';
            highlightedNode.style.backgroundColor = 'rgba(234, 88, 12, 0.14)';
          }
        }
      }
    }

    function onDocDragOver(e) {
      if (!isDraggingWidget) return;
      const node = findTreeTarget(e.target);
      if (node) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      }
    }

    async function onDocDrop(e) {
      if (!isDraggingWidget) return;
      const node = findTreeTarget(e.target);
      if (!node) return;
      e.preventDefault();
      e.stopPropagation();
      isDraggingWidget = false;
      cleanup();
      await dropFileOntoElement(node, fileName, filePath, fileType, fileDataBase64);
    }

    document.addEventListener('dragenter', onDocDragEnter, true);
    document.addEventListener('dragover', onDocDragOver, true);
    document.addEventListener('drop', onDocDrop, true);

    document.body.appendChild(widget);
    return {success: true};
  }

  /**
   * Scans visible text for "<owner>/<repo> on <branch>".
   */
  function scrapeGitInfoFromDom() {
    const bodyText = document.body?.innerText || '';
    const match = bodyText.match(/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\s+on\s+([A-Za-z0-9_./-]+)/);
    if (match) {
      return {repo: match[1], branch: match[2]};
    }
    return null;
  }

  function findTabElements() {
    const tabs = Array.from(
      document.querySelectorAll('[role="tab"], button[aria-label*="GitHub" i], button[aria-label*="Code" i], button[aria-label*="Files" i]'),
    );
    const activeTab =
      tabs.find((el) => el.getAttribute('aria-selected') === 'true' || el.classList.contains('active')) ||
      null;
    const githubTab =
      tabs.find((el) => {
        const text = `${el.getAttribute('aria-label') || ''} ${el.textContent || ''}`.toLowerCase();
        return text.includes('github') || text.includes('git');
      }) || null;
    return {activeTab, githubTab};
  }

  /**
   * Auto-detects GitHub repo and branch from AI Studio, temporarily toggling the GitHub tab if needed.
   */
  async function detectGitHubInfo() {
    const direct = scrapeGitInfoFromDom();
    if (direct) return {success: true, ...direct};

    const {activeTab, githubTab} = findTabElements();
    if (!githubTab || !(githubTab instanceof HTMLElement)) {
      return {success: false, error: 'GitHub repository info not found in AI Studio.'};
    }

    githubTab.click();
    await sleep(450);
    const scraped = scrapeGitInfoFromDom();

    if (activeTab && activeTab !== githubTab && activeTab instanceof HTMLElement) {
      activeTab.click();
      await sleep(150);
    }

    if (scraped) return {success: true, ...scraped};
    return {success: false, error: 'No connected GitHub repository detected in AI Studio.'};
  }

  /**
   * Scans AI Studio's GitHub changes pane for Modified/Added/Deleted/Untracked file statuses.
   */
  async function getGitModifiedFiles() {
    const {activeTab, githubTab} = findTabElements();
    let switched = false;
    if (githubTab && githubTab !== activeTab && githubTab instanceof HTMLElement) {
      githubTab.click();
      switched = true;
      await sleep(450);
    }

    const statusRegex = /\b(Modified|Added|Deleted|Untracked)\b/i;
    const found = [];
    const seen = new Set();

    const candidates = Array.from(
      document.querySelectorAll('[role="listitem"], .mat-mdc-list-item, li, tr, div'),
    );
    for (const el of candidates) {
      if (el.children.length > 6) continue;
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 180) continue;
      const statusMatch = text.match(statusRegex);
      if (!statusMatch) continue;
      const pathMatch = text.match(/([A-Za-z0-9_./-]+\.[A-Za-z0-9]+)/);
      if (!pathMatch) continue;
      const path = normalizePath(pathMatch[1]);
      if (!seen.has(path)) {
        seen.add(path);
        found.push({path, status: statusMatch[1].toLowerCase()});
      }
    }

    if (switched && activeTab instanceof HTMLElement) {
      activeTab.click();
      await sleep(150);
    }

    return {success: true, files: found};
  }

  /**
   * Iteratively expands all collapsed folders in the AI Studio tree.
   */
  async function expandAllTreeFolders() {
    for (let pass = 0; pass < 10; pass += 1) {
      const collapsed = getTreeNodes().filter(
        (node) => node.getAttribute('aria-expanded') === 'false',
      );
      if (collapsed.length === 0) break;
      for (const folder of collapsed) {
        clickFolderToggle(folder);
        await sleep(80);
      }
      await sleep(150);
    }
  }

  /**
   * Collapses all expanded folders that are not ancestors of the currently active file.
   * @param {string} activeFilePath
   */
  async function collapseAllTreeFolders(activeFilePath) {
    const keepSegments = normalizePath(activeFilePath).split('/').slice(0, -1);
    const keepPrefixes = new Set();
    let acc = '';
    for (const seg of keepSegments) {
      acc = acc ? `${acc}/${seg}` : seg;
      keepPrefixes.add(acc);
    }

    const nodes = getTreeNodes();
    if (nodes.length === 0) return;

    const baseLevel = Math.min(...nodes.map(getNodeLevel));
    const stack = [];
    const toCollapse = [];

    for (const node of nodes) {
      const level = getNodeLevel(node);
      const depth = Math.max(0, level - baseLevel);
      const name = getTreeNodeName(node);
      stack.length = depth;
      stack[depth] = name;
      const fullPath = stack.join('/');
      if (node.getAttribute('aria-expanded') === 'true' && !keepPrefixes.has(fullPath)) {
        toCollapse.push({node, depth});
      }
    }

    // Collapse deepest folders first so DOM shifts don't skip children
    toCollapse.sort((a, b) => b.depth - a.depth);
    for (const item of toCollapse) {
      if (item.node.getAttribute('aria-expanded') === 'true') {
        clickFolderToggle(item.node);
        await sleep(50);
      }
    }
  }

  /**
   * Collects all file paths currently present in AI Studio from both Monaco models and the expanded DOM tree.
   * @returns {Promise<string[]>}
   */
  async function getAllStudioFiles() {
    const fileSet = new Set();

    const monacoRes = await callPageContext('GetMonacoModels', 'GetMonacoModelsResult', {}, 3000);
    for (const model of monacoRes.models || []) {
      const p = normalizePath(model.path || model.uri);
      if (p && !p.startsWith('node_modules/')) {
        fileSet.add(p);
      }
    }

    const nodes = getTreeNodes();
    if (nodes.length > 0) {
      const baseLevel = Math.min(...nodes.map(getNodeLevel));
      const stack = [];
      for (const node of nodes) {
        const level = getNodeLevel(node);
        const depth = Math.max(0, level - baseLevel);
        const name = getTreeNodeName(node);
        if (!name) continue;
        stack.length = depth;
        stack[depth] = name;

        const isFolder = node.hasAttribute('aria-expanded');
        if (!isFolder) {
          fileSet.add(stack.join('/'));
        }
      }
    }

    return Array.from(fileSet).sort();
  }

  /**
   * Full Diff Scanner: expands all folders, reads every requested text file (preferring loaded
   * Monaco models, otherwise opening in tree), reports diffProgress, collects all studio files,
   * restores the originally active file, and collapses non-active folders.
   */
  async function compareAllFiles(requestedPaths) {
    const originalActive = await callPageContext(
      'GetActiveModelUri',
      'GetActiveModelUriResult',
      {},
      2000,
    );
    const originalPath = normalizePath(originalActive.path || originalActive.uri);

    await expandAllTreeFolders();
    const studioFiles = await getAllStudioFiles();

    const monacoRes = await callPageContext('GetMonacoModels', 'GetMonacoModelsResult', {}, 3000);
    const modelMap = new Map();
    for (const model of monacoRes.models || []) {
      const p = normalizePath(model.path || model.uri);
      if (p) modelMap.set(p, model.value);
    }

    const studioSet = new Set(studioFiles);
    const studioContents = {};
    const total = requestedPaths.length;

    for (let i = 0; i < total; i += 1) {
      const filePath = normalizePath(requestedPaths[i]);
      try {
        chrome.runtime.sendMessage({
          type: 'diffProgress',
          current: i + 1,
          total,
          filePath,
        });
      } catch {
        // Side panel may have closed
      }

      if (modelMap.has(filePath)) {
        studioContents[filePath] = modelMap.get(filePath);
        continue;
      }

      if (!studioSet.has(filePath)) {
        continue;
      }

      const opened = await openFileInTree(filePath);
      if (opened) {
        await sleep(90);
        const activeContent = await callPageContext(
          'GetActiveModelContent',
          'GetActiveModelContentResult',
          {},
          2500,
        );
        if (activeContent.success) {
          studioContents[filePath] = activeContent.content;
        }
      }
    }

    if (originalPath) {
      await openFileInTree(originalPath);
      await sleep(80);
    }
    await collapseAllTreeFolders(originalPath);

    return {
      success: true,
      studioContents,
      studioFiles,
    };
  }

  /**
   * Deletes a file from AI Studio via its tree node three-dot menu -> Delete -> Confirmation dialog.
   */
  async function deleteFileInTree(filePath) {
    const normalized = normalizePath(filePath);
    const node = await navigateToFolder(normalized);
    if (!node || !(node instanceof HTMLElement)) {
      return {success: false, error: `File "${normalized}" not found in AI Studio tree.`};
    }

    node.scrollIntoView({block: 'nearest'});
    node.dispatchEvent(new MouseEvent('mouseenter', {bubbles: true}));
    node.dispatchEvent(new MouseEvent('mouseover', {bubbles: true}));
    await sleep(120);

    const buttons = Array.from(node.querySelectorAll('button'));
    const menuBtn = buttons.find((btn) => {
      const label = (btn.getAttribute('aria-label') || '').toLowerCase();
      const text = (btn.textContent || '').toLowerCase();
      return (
        label.includes('more') ||
        label.includes('menu') ||
        label.includes('options') ||
        label.includes('actions') ||
        text.includes('more_vert') ||
        text.includes('more_horiz')
      );
    }) || buttons[buttons.length - 1];

    if (!menuBtn) {
      return {success: false, error: `Could not locate three-dot menu button for "${normalized}".`};
    }

    menuBtn.click();
    await sleep(220);

    const overlayItems = Array.from(
      document.querySelectorAll('.cdk-overlay-container [role="menuitem"], .cdk-overlay-container button'),
    );
    const deleteMenuItem = overlayItems.find((el) =>
      (el.textContent || '').trim().toLowerCase().includes('delete'),
    );

    if (!deleteMenuItem || !(deleteMenuItem instanceof HTMLElement)) {
      return {success: false, error: 'Could not find "Delete" option in overlay menu.'};
    }

    deleteMenuItem.click();
    await sleep(250);

    const dialogButtons = Array.from(
      document.querySelectorAll(
        '.cdk-overlay-container [role="dialog"] button, mat-dialog-container button',
      ),
    );
    const confirmBtn = dialogButtons.find((btn) => {
      const txt = (btn.textContent || '').trim().toLowerCase();
      return txt === 'delete' || txt === 'confirm' || txt === 'yes' || txt.includes('delete');
    });

    if (!confirmBtn || !(confirmBtn instanceof HTMLElement)) {
      return {success: false, error: 'Could not find confirmation button in delete dialog.'};
    }

    confirmBtn.click();
    await sleep(250);

    return {success: true};
  }

  // Register Chrome runtime message listener
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.type) return false;

    const handleAsync = async () => {
      switch (message.type) {
        case 'ping':
          return {ok: true};

        case 'syncFile':
          return handleSync(message.payload || message);

        case 'createDraggableWidget': {
          const {fileName, filePath, fileType, fileDataBase64} = message.payload || message;
          return createLocalDraggableWidget(fileName, filePath, fileType, fileDataBase64);
        }

        case 'detectGit':
          return detectGitHubInfo();

        case 'getMonacoModels':
          return callPageContext('GetMonacoModels', 'GetMonacoModelsResult', {}, 4000);

        case 'getGitModifiedFiles':
          return getGitModifiedFiles();

        case 'getFileContent': {
          const targetPath = normalizePath(message.filePath);
          const monacoRes = await callPageContext('GetMonacoModels', 'GetMonacoModelsResult', {}, 3000);
          const existing = (monacoRes.models || []).find(
            (m) => normalizePath(m.path || m.uri) === targetPath,
          );
          if (existing) {
            return {success: true, content: existing.value, exists: true};
          }
          const opened = await openFileInTree(targetPath);
          if (!opened) {
            return {success: true, content: null, exists: false};
          }
          await sleep(100);
          const active = await callPageContext(
            'GetActiveModelContent',
            'GetActiveModelContentResult',
            {},
            2500,
          );
          return {success: true, content: active.content ?? '', exists: true};
        }

        case 'compareAllFiles':
          return compareAllFiles(message.filePaths || []);

        case 'deleteFile':
          return deleteFileInTree(message.filePath);

        default:
          return {success: false, error: `Unknown message type: ${message.type}`};
      }
    };

    handleAsync()
      .then(sendResponse)
      .catch((err) =>
        sendResponse({
          success: false,
          error: err instanceof Error ? err.message : String(err),
        }),
      );

    return true; // Keep message channel open for async response
  });
})();
