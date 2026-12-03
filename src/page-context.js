// AI Studio Git Sync — MAIN World Page Context Script
// Strictly communicates with content.js via CustomEvents on window.
// Never references or exposes chrome.* extension APIs.

(function initAiStudioPageContext() {
  if (window.__AI_STUDIO_GIT_SYNC_MAIN_LOADED__) return;
  window.__AI_STUDIO_GIT_SYNC_MAIN_LOADED__ = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /**
   * Normalizes a Monaco model URI or relative path for comparison.
   * @param {string} raw
   * @returns {string}
   */
  function normalizePath(raw) {
    if (!raw) return '';
    return String(raw)
      .replace(/^file:\/\//i, '')
      .replace(/^inmemory:\/\/model\/?/i, '')
      .replace(/^\/+/, '')
      .replace(/\\/g, '/');
  }

  /**
   * Checks whether a Monaco model URI matches the target relative filePath or fileName.
   * @param {string} modelUri
   * @param {string} targetPath
   * @param {string} targetName
   * @returns {boolean}
   */
  function matchesTargetUri(modelUri, targetPath, targetName) {
    const normUri = normalizePath(modelUri);
    const normTarget = normalizePath(targetPath);
    if (!normUri) return false;
    if (normTarget && (normUri === normTarget || normUri.endsWith('/' + normTarget))) {
      return true;
    }
    if (targetName) {
      const base = normUri.split('/').pop();
      if (base === targetName && !normTarget.includes('/')) {
        return true;
      }
    }
    return false;
  }

  /**
   * Finds the currently focused or primary visible Monaco editor instance.
   */
  function getActiveMonacoEditor() {
    const monaco = window.monaco;
    if (!monaco?.editor?.getEditors) return null;
    const editors = monaco.editor.getEditors() || [];
    if (editors.length === 0) return null;

    const focused = editors.find((ed) => typeof ed.hasTextFocus === 'function' && ed.hasTextFocus());
    if (focused) return focused;

    const visible = editors.find((ed) => {
      const node = typeof ed.getDomNode === 'function' ? ed.getDomNode() : null;
      return node && node.offsetParent !== null && ed.getModel();
    });
    return visible || editors.find((ed) => ed.getModel()) || editors[0];
  }

  /**
   * Dispatches Ctrl+S / Cmd+S on the active Monaco editor's textarea.
   * @param {any} editor
   */
  function triggerEditorSaveShortcut(editor) {
    const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
    const domNode = typeof editor?.getDomNode === 'function' ? editor.getDomNode() : null;
    const textarea = domNode?.querySelector('textarea') || document.activeElement || document.body;

    const eventInit = {
      key: 's',
      code: 'KeyS',
      keyCode: 83,
      which: 83,
      ctrlKey: !isMac,
      metaKey: isMac,
      bubbles: true,
      cancelable: true,
    };

    if (textarea && typeof textarea.dispatchEvent === 'function') {
      textarea.dispatchEvent(new KeyboardEvent('keydown', eventInit));
      textarea.dispatchEvent(new KeyboardEvent('keyup', eventInit));
    }
    document.dispatchEvent(new KeyboardEvent('keydown', eventInit));
  }

  /**
   * Decodes a base64 string into a Uint8Array in the MAIN world.
   * @param {string} base64
   * @returns {Uint8Array}
   */
  function base64ToUint8Array(base64) {
    const clean = (base64 || '').replace(/^data:[^;]+;base64,/, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  // 1. SyncFileToMonaco -> SyncFileToMonacoResult
  window.addEventListener('SyncFileToMonaco', async (event) => {
    const detail = event?.detail || {};
    const {requestId, filePath = '', fileName = '', fileText = '', autoSave = false} = detail;

    try {
      const monaco = window.monaco;
      if (!monaco?.editor?.getEditors) {
        window.dispatchEvent(
          new CustomEvent('SyncFileToMonacoResult', {
            detail: {requestId, success: false, error: 'Monaco editor API not found on page.'},
          }),
        );
        return;
      }

      const deadline = Date.now() + 3500;
      let matchedEditor = null;
      let matchedUri = '';

      while (Date.now() < deadline) {
        const editors = monaco.editor.getEditors() || [];
        for (const ed of editors) {
          const model = ed.getModel?.();
          const uri = model?.uri?.path || model?.uri?.toString?.() || '';
          if (uri && matchesTargetUri(uri, filePath, fileName)) {
            matchedEditor = ed;
            matchedUri = uri;
            break;
          }
        }
        if (matchedEditor) break;
        await sleep(100);
      }

      if (!matchedEditor) {
        // Fallback: check if any loaded model matches directly even if not currently focused
        const models = monaco.editor.getModels?.() || [];
        const model = models.find((m) =>
          matchesTargetUri(m.uri?.path || m.uri?.toString?.() || '', filePath, fileName),
        );
        if (model) {
          model.setValue(fileText);
          const activeEd = getActiveMonacoEditor();
          if (autoSave && activeEd) {
            triggerEditorSaveShortcut(activeEd);
          }
          window.dispatchEvent(
            new CustomEvent('SyncFileToMonacoResult', {
              detail: {
                requestId,
                success: true,
                matchedUri: model.uri?.path || model.uri?.toString?.() || '',
              },
            }),
          );
          return;
        }

        window.dispatchEvent(
          new CustomEvent('SyncFileToMonacoResult', {
            detail: {
              requestId,
              success: false,
              error: `Timed out waiting for Monaco editor model matching "${filePath || fileName}".`,
            },
          }),
        );
        return;
      }

      matchedEditor.setValue(fileText);

      if (autoSave) {
        await sleep(60);
        triggerEditorSaveShortcut(matchedEditor);
      }

      window.dispatchEvent(
        new CustomEvent('SyncFileToMonacoResult', {
          detail: {requestId, success: true, matchedUri},
        }),
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent('SyncFileToMonacoResult', {
          detail: {
            requestId,
            success: false,
            error: err instanceof Error ? err.message : String(err),
          },
        }),
      );
    }
  });

  // 2. GetMonacoModels -> GetMonacoModelsResult
  window.addEventListener('GetMonacoModels', (event) => {
    const {requestId} = event?.detail || {};
    try {
      const models = window.monaco?.editor?.getModels?.() || [];
      const payload = models.map((model) => {
        const uriStr = model.uri?.toString?.() || '';
        const pathStr = normalizePath(model.uri?.path || uriStr);
        return {
          uri: uriStr,
          path: pathStr,
          value: typeof model.getValue === 'function' ? model.getValue() : '',
        };
      });
      window.dispatchEvent(
        new CustomEvent('GetMonacoModelsResult', {
          detail: {requestId, success: true, models: payload},
        }),
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent('GetMonacoModelsResult', {
          detail: {
            requestId,
            success: false,
            models: [],
            error: err instanceof Error ? err.message : String(err),
          },
        }),
      );
    }
  });

  // 3. GetActiveModelUri -> GetActiveModelUriResult
  window.addEventListener('GetActiveModelUri', (event) => {
    const {requestId} = event?.detail || {};
    try {
      const editor = getActiveMonacoEditor();
      const model = editor?.getModel?.();
      const uri = model?.uri?.toString?.() || '';
      const path = normalizePath(model?.uri?.path || uri);
      window.dispatchEvent(
        new CustomEvent('GetActiveModelUriResult', {
          detail: {requestId, success: true, uri, path},
        }),
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent('GetActiveModelUriResult', {
          detail: {
            requestId,
            success: false,
            uri: '',
            path: '',
            error: err instanceof Error ? err.message : String(err),
          },
        }),
      );
    }
  });

  // 4. GetActiveModelContent -> GetActiveModelContentResult
  window.addEventListener('GetActiveModelContent', (event) => {
    const {requestId} = event?.detail || {};
    try {
      const editor = getActiveMonacoEditor();
      const model = editor?.getModel?.();
      const uri = model?.uri?.toString?.() || '';
      const path = normalizePath(model?.uri?.path || uri);
      const content = typeof model?.getValue === 'function' ? model.getValue() : '';
      window.dispatchEvent(
        new CustomEvent('GetActiveModelContentResult', {
          detail: {requestId, success: true, uri, path, content},
        }),
      );
    } catch (err) {
      window.dispatchEvent(
        new CustomEvent('GetActiveModelContentResult', {
          detail: {
            requestId,
            success: false,
            uri: '',
            path: '',
            content: '',
            error: err instanceof Error ? err.message : String(err),
          },
        }),
      );
    }
  });

  // 5. SimulateFileDropMainWorld -> SimulateFileDropMainWorldResult
  window.addEventListener('SimulateFileDropMainWorld', async (event) => {
    const detail = event?.detail || {};
    const {
      requestId,
      targetElementId,
      fileName,
      filePath,
      fileType = 'application/octet-stream',
      fileDataBase64 = '',
      cleanupTargetId = false,
    } = detail;

    const targetEl = targetElementId ? document.getElementById(targetElementId) : null;

    try {
      if (!targetEl) {
        throw new Error(`Drop target element "#${targetElementId}" not found.`);
      }

      const bytes = base64ToUint8Array(fileDataBase64);
      const file = new File([bytes], fileName, {
        type: fileType || 'application/octet-stream',
        lastModified: Date.now(),
      });

      const normalizedRelative = normalizePath(filePath || fileName);
      try {
        Object.defineProperty(file, 'webkitRelativePath', {
          value: normalizedRelative,
          writable: false,
          configurable: true,
        });
      } catch {
        // Ignore if runtime locks webkitRelativePath
      }

      const nativeDt = new DataTransfer();
      nativeDt.items.add(file);

      const fakeEntry = {
        isFile: true,
        isDirectory: false,
        name: fileName,
        fullPath: '/' + normalizedRelative,
        filesystem: {name: 'aistudio-git-sync'},
        file: (successCb) => {
          if (typeof successCb === 'function') successCb(file);
        },
        getMetadata: (successCb) => {
          if (typeof successCb === 'function') {
            successCb({modificationTime: new Date(), size: file.size});
          }
        },
      };

      const fakeItem = {
        kind: 'file',
        type: file.type,
        getAsFile: () => file,
        webkitGetAsEntry: () => fakeEntry,
        getAsString: (cb) => {
          if (typeof cb === 'function') cb(fileName);
        },
      };

      const fakeItems = [fakeItem];
      Object.defineProperty(fakeItems, 'item', {
        value: (index) => fakeItems[index] ?? null,
      });

      const mockedDataTransfer = {
        dropEffect: 'copy',
        effectAllowed: 'all',
        types: ['Files'],
        files: nativeDt.files,
        items: fakeItems,
        getData: () => '',
        setData: () => {},
        clearData: () => {},
        setDragImage: () => {},
      };

      const rect = targetEl.getBoundingClientRect();
      const clientX = Math.round(rect.left + rect.width / 2);
      const clientY = Math.round(rect.top + rect.height / 2);

      const createDropEvent = (type) => {
        const evt = new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          clientX,
          clientY,
        });
        Object.defineProperty(evt, 'dataTransfer', {
          value: mockedDataTransfer,
          configurable: true,
        });
        return evt;
      };

      targetEl.dispatchEvent(createDropEvent('dragenter'));
      await sleep(30);
      targetEl.dispatchEvent(createDropEvent('dragover'));
      await sleep(30);
      targetEl.dispatchEvent(createDropEvent('drop'));

      if (cleanupTargetId && targetEl.id === targetElementId) {
        targetEl.removeAttribute('id');
      }

      window.dispatchEvent(
        new CustomEvent('SimulateFileDropMainWorldResult', {
          detail: {requestId, success: true},
        }),
      );
    } catch (err) {
      if (cleanupTargetId && targetEl && targetEl.id === targetElementId) {
        targetEl.removeAttribute('id');
      }
      window.dispatchEvent(
        new CustomEvent('SimulateFileDropMainWorldResult', {
          detail: {
            requestId,
            success: false,
            error: err instanceof Error ? err.message : String(err),
          },
        }),
      );
    }
  });
})();
