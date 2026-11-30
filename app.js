/* ==========================================================
   Garden 🌱 — Main Application v3.0
   ✅ Fix: notificações desativam após disparo + sincronização de badges
   🚨 Novo: notificação barulhenta (!) com alarme e botão Desativar
   📧 Novo: salvamento direto e automático das notas no email
   ========================================================== */

(() => {
  'use strict';

  /* ========== STATE ========== */
  let notes = [];
  let currentNoteId = null;
  let isPreviewMode = false;
  let autoSaveTimer = null;
  let autoEmailTimer = null;
  let isSendingEmail = false;
  let deferredInstallPrompt = null;
  const notifManager = new NotificationManager();

  const AUTO_EMAIL_DEBOUNCE_MS = 45 * 1000;      // Wait 45s after user stops editing
  const AUTO_EMAIL_COOLDOWN_MS = 5 * 60 * 1000;  // At most 1 automatic email every 5 min

  /* ========== DOM REFERENCES ========== */
  const $ = id => document.getElementById(id);
  const dom = {
    app:                  $('app'),
    installBanner:        $('install-banner'),
    installBtn:           $('install-btn'),
    installDismiss:       $('install-dismiss'),
    installBtnSettings:   $('install-btn-settings'),
    installDesc:          $('install-desc'),
    installStatus:        $('install-status'),
    sidebar:              $('sidebar'),
    sidebarOverlay:       $('sidebar-overlay'),
    sidebarToggle:        $('sidebar-toggle'),
    sidebarClose:         $('sidebar-close'),
    searchInput:          $('search-input'),
    newNoteBtn:           $('new-note-btn'),
    emptyNewNoteBtn:      $('empty-new-note-btn'),
    notesList:            $('notes-list'),
    editorToolbar:        $('editor-toolbar'),
    editorContainer:      $('editor-container'),
    emptyState:           $('empty-state'),
    editorWrapper:        $('editor-wrapper'),
    noteTitle:            $('note-title'),
    noteContent:          $('note-content'),
    previewContent:       $('preview-content'),
    previewToggle:        $('preview-toggle'),
    editorFooter:         $('editor-footer'),
    noteInfo:             $('note-info'),
    emailSyncIndicator:   $('email-sync-indicator'),
    noteNotifCount:       $('note-notif-count'),
    deleteNoteBtn:        $('delete-note-btn'),
    notifToggle:          $('notification-toggle'),
    notifBadge:           $('notification-badge'),
    notifPanel:           $('notification-panel'),
    notifPanelClose:      $('notification-panel-close'),
    notifList:            $('notification-list'),
    clearFiredBtn:        $('clear-fired-btn'),
    settingsOverlay:      $('settings-overlay'),
    settingsClose:        $('settings-close'),
    settingsBtnSidebar:   $('settings-btn-sidebar'),
    helpBtnSidebar:       $('help-btn-sidebar'),
    helpOverlay:          $('help-overlay'),
    helpClose:            $('help-close'),
    themeToggleSidebar:   $('theme-toggle-sidebar'),
    emailInput:           $('email-input'),
    saveEmailBtn:         $('save-email-btn'),
    emailStatus:          $('email-status'),
    backupBtn:            $('backup-btn'),
    emailBackupBtn:       $('email-backup-btn'),
    emailMailtoBtn:       $('email-mailto-btn'),
    autoBackupToggle:     $('auto-backup-toggle'),
    restoreBtn:           $('restore-btn'),
    pasteRestoreBtn:      $('paste-restore-btn'),
    restoreInput:         $('restore-input'),
    backupStatus:         $('backup-status'),
    lastBackupDate:       $('last-backup-date'),
    pasteOverlay:         $('paste-restore-overlay'),
    pasteClose:           $('paste-restore-close'),
    pasteTextarea:        $('paste-restore-input'),
    pasteConfirmBtn:      $('paste-restore-confirm'),
    pasteStatus:          $('paste-restore-status'),
    enableNotifBtn:       $('enable-notif-btn'),
    testNotifBtn:         $('test-notif-btn'),
    testUrgentBtn:        $('test-urgent-btn'),
    notifPermStatus:      $('notif-permission-status'),
    notifProtocolWarn:    $('notif-protocol-warning'),
    notifStatus:          $('notif-status'),
    statsNotes:           $('stats-notes'),
    statsNotifications:   $('stats-notifications'),
    toastContainer:       $('toast-container'),
    permBanner:           $('notif-permission-banner'),
    permAllowBtn:         $('permission-allow-btn'),
    permDismissBtn:       $('permission-dismiss-btn'),
  };

  /* ========== INITIALIZATION ========== */
  function init() {
    loadNotes();
    loadEmail();
    loadTheme();
    renderNotesList();
    updateNotifBadge();
    updateNotifPermissionStatus();
    updateStats();
    updateAutoBackupUI();
    updateLastBackupDate();
    updateEmailSyncIndicator();

    bindEvents();
    notifManager.onUpdate = () => {
      updateNotifBadge();
      renderNotifPanel();
      updateNotifCountFooter();
      updateStats();
      renderNotesList(dom.searchInput ? dom.searchInput.value : '');
    };
    notifManager.startChecking();

    registerSW();
    setupPWAInstall();
    checkNotifPermissionBanner();
    checkBackupReminder();

    // If auto-email had pending unsent changes from last visit, schedule sync
    if (localStorage.getItem('garden_email_dirty') === '1') {
      scheduleAutoEmailSave(8000);
    }

    console.log('🌱 Garden v3.0 initialized');
  }

  function registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(err => {
        console.warn('SW registration failed:', err);
      });
    }
  }

  /* ========== PWA INSTALL ========== */
  function setupPWAInstall() {
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (dom.installBanner) dom.installBanner.style.display = 'flex';
      if (dom.installBtnSettings) dom.installBtnSettings.style.display = 'inline-flex';
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (dom.installBanner) dom.installBanner.style.display = 'none';
      if (dom.installBtnSettings) dom.installBtnSettings.style.display = 'none';
      if (dom.installDesc) dom.installDesc.textContent = '✅ Garden já está instalado!';
      showToast('📲 Garden instalado com sucesso!', 'success');
    });

    if (window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone === true) {
      if (dom.installDesc) dom.installDesc.textContent = '✅ Garden já está instalado como app!';
    }
  }

  async function triggerInstall() {
    if (!deferredInstallPrompt) {
      showToast('💡 Use o menu do navegador para instalar, ou acesse via localhost/HTTPS.', 'info', 6000);
      return;
    }
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      showToast('📲 Instalando Garden...', 'success');
    }
    deferredInstallPrompt = null;
  }

  /* ========== NOTIFICATION PERMISSION BANNER ========== */
  function checkNotifPermissionBanner() {
    const status = notifManager.getPermissionStatus();
    const dismissed = localStorage.getItem('garden_notif_banner_dismissed');

    if (status === 'default' && !dismissed) {
      setTimeout(() => {
        if (dom.permBanner) dom.permBanner.style.display = 'flex';
      }, 3000);
    }
  }

  /* ========== EVENT BINDING ========== */
  function bindEvents() {
    if (dom.installBtn) dom.installBtn.addEventListener('click', triggerInstall);
    if (dom.installBtnSettings) dom.installBtnSettings.addEventListener('click', triggerInstall);
    if (dom.installDismiss) dom.installDismiss.addEventListener('click', () => {
      dom.installBanner.style.display = 'none';
    });

    if (dom.permAllowBtn) dom.permAllowBtn.addEventListener('click', async () => {
      const status = await notifManager.requestPermission();
      updateNotifPermissionStatus();
      if (dom.permBanner) dom.permBanner.style.display = 'none';
      if (status === 'granted') {
        showToast('🔔 Notificações ativadas!', 'success');
      } else if (status === 'denied') {
        showToast('❌ Permissão negada. Altere nas configurações do navegador.', 'error', 6000);
      } else if (status === 'file_protocol') {
        showToast('⚠️ Notificações não funcionam via file://. Rode via localhost ou HTTPS.', 'warning', 6000);
      }
    });
    if (dom.permDismissBtn) dom.permDismissBtn.addEventListener('click', () => {
      dom.permBanner.style.display = 'none';
      localStorage.setItem('garden_notif_banner_dismissed', '1');
    });

    // Sidebar
    dom.sidebarToggle.addEventListener('click', toggleSidebar);
    dom.sidebarClose.addEventListener('click', closeSidebar);
    dom.sidebarOverlay.addEventListener('click', closeSidebar);

    // Notes
    dom.newNoteBtn.addEventListener('click', createNote);
    dom.emptyNewNoteBtn.addEventListener('click', createNote);
    dom.searchInput.addEventListener('input', e => renderNotesList(e.target.value));
    dom.deleteNoteBtn.addEventListener('click', () => deleteNote(currentNoteId));

    // Editor
    dom.noteTitle.addEventListener('input', scheduleAutoSave);
    dom.noteContent.addEventListener('input', scheduleAutoSave);
    dom.previewToggle.addEventListener('click', togglePreview);

    // Toolbar formatting buttons
    document.querySelectorAll('.toolbar-btn[data-action]').forEach(btn => {
      btn.addEventListener('click', () => handleToolbarAction(btn.dataset.action));
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', handleKeyboard);

    // Notification panel
    dom.notifToggle.addEventListener('click', toggleNotifPanel);
    dom.notifPanelClose.addEventListener('click', closeNotifPanel);
    dom.clearFiredBtn.addEventListener('click', () => {
      notifManager.clearFired();
      showToast('🧹 Notificações concluídas removidas', 'success');
    });

    // Settings
    dom.settingsBtnSidebar.addEventListener('click', openSettings);
    dom.settingsClose.addEventListener('click', closeSettings);
    dom.settingsOverlay.addEventListener('click', e => {
      if (e.target === dom.settingsOverlay) closeSettings();
    });

    // Help
    dom.helpBtnSidebar.addEventListener('click', openHelp);
    dom.helpClose.addEventListener('click', closeHelp);
    dom.helpOverlay.addEventListener('click', e => {
      if (e.target === dom.helpOverlay) closeHelp();
    });

    // Paste Restore Modal
    if (dom.pasteRestoreBtn) dom.pasteRestoreBtn.addEventListener('click', openPasteRestore);
    if (dom.pasteClose) dom.pasteClose.addEventListener('click', closePasteRestore);
    if (dom.pasteOverlay) dom.pasteOverlay.addEventListener('click', e => {
      if (e.target === dom.pasteOverlay) closePasteRestore();
    });
    if (dom.pasteConfirmBtn) dom.pasteConfirmBtn.addEventListener('click', handlePasteRestore);

    // Email & Backup
    dom.saveEmailBtn.addEventListener('click', saveEmail);
    dom.emailInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') saveEmail();
    });
    dom.backupBtn.addEventListener('click', downloadBackup);
    dom.emailBackupBtn.addEventListener('click', () => sendNotesToEmail({ manual: true }));
    if (dom.emailMailtoBtn) {
      dom.emailMailtoBtn.addEventListener('click', openMailtoFallback);
    }
    if (dom.autoBackupToggle) {
      dom.autoBackupToggle.addEventListener('change', toggleAutoBackup);
    }
    dom.restoreBtn.addEventListener('click', () => dom.restoreInput.click());
    dom.restoreInput.addEventListener('change', handleRestore);

    // Theme
    dom.themeToggleSidebar.addEventListener('click', toggleTheme);
    document.querySelectorAll('.theme-option').forEach(btn => {
      btn.addEventListener('click', () => setTheme(btn.dataset.theme));
    });

    // Notification permission & tests
    dom.enableNotifBtn.addEventListener('click', async () => {
      const status = await notifManager.requestPermission();
      updateNotifPermissionStatus();
      if (status === 'granted') {
        showToast('🔔 Notificações ativadas!', 'success');
        showStatus(dom.notifStatus, '✅ Notificações ativadas com sucesso!', 'success');
      } else if (status === 'denied') {
        showToast('❌ Permissão de notificação negada.', 'error');
        showStatus(dom.notifStatus, '❌ Bloqueada. Acesse as configurações do navegador para alterar.', 'error');
      } else if (status === 'file_protocol') {
        showStatus(dom.notifStatus, '⚠️ Abra via HTTPS ou localhost para ativar notificações.', 'error');
      }
    });

    dom.testNotifBtn.addEventListener('click', () => {
      const result = notifManager.sendTestNotification('normal');
      showStatus(dom.notifStatus, result.message, result.success ? 'success' : 'error');
      if (result.success) {
        showToast('🔔 Notificação normal testada!', 'success');
      }
    });

    if (dom.testUrgentBtn) {
      dom.testUrgentBtn.addEventListener('click', () => {
        const result = notifManager.sendTestNotification('urgent');
        showStatus(dom.notifStatus, result.message, result.success ? 'success' : 'error');
      });
    }

    // Flush unsaved auto-email when tab goes to background
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && localStorage.getItem('garden_email_dirty') === '1') {
        maybeAutoSendEmail({ keepalive: true });
      }
    });

    // Cross-tab sync for notes
    window.addEventListener('storage', e => {
      if (e.key === 'garden_notes') {
        loadNotes();
        renderNotesList(dom.searchInput ? dom.searchInput.value : '');
        updateStats();
      }
    });
  }

  /* ========== NOTES CRUD ========== */
  function loadNotes() {
    try {
      notes = JSON.parse(localStorage.getItem('garden_notes') || '[]');
    } catch {
      notes = [];
    }
  }

  function saveNotes(markDirty = true) {
    localStorage.setItem('garden_notes', JSON.stringify(notes));
    updateStats();
    if (markDirty) {
      localStorage.setItem('garden_email_dirty', '1');
      updateEmailSyncIndicator();
      scheduleAutoEmailSave();
    }
  }

  function createNote() {
    const note = {
      id: uid(),
      title: '',
      content: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    notes.unshift(note);
    saveNotes(false);
    selectNote(note.id);
    renderNotesList();
    dom.noteTitle.focus();
    closeSidebar();
  }

  function selectNote(id) {
    currentNoteId = id;
    const note = notes.find(n => n.id === id);
    if (!note) return;

    dom.emptyState.style.display = 'none';
    dom.editorWrapper.style.display = 'flex';
    dom.editorFooter.style.display = 'flex';
    dom.deleteNoteBtn.style.display = 'flex';

    dom.noteTitle.value = note.title;
    dom.noteContent.value = note.content;

    if (isPreviewMode) togglePreview();

    updateNoteInfo(note);
    updateNotifCountFooter();
    renderNotesList(dom.searchInput.value);
  }

  function deleteNote(id) {
    if (!id) return;
    const note = notes.find(n => n.id === id);
    const name = note?.title || 'Nota sem título';
    if (!confirm(`Deletar "${name}"?`)) return;

    notes = notes.filter(n => n.id !== id);
    notifManager.removeForNote(id);
    saveNotes(true);

    if (currentNoteId === id) {
      currentNoteId = null;
      showEmptyState();
    }

    renderNotesList(dom.searchInput.value);
    showToast(`🗑️ "${name}" deletada`, 'warning');
  }

  function showEmptyState() {
    dom.emptyState.style.display = 'flex';
    dom.editorWrapper.style.display = 'none';
    dom.editorFooter.style.display = 'none';
    dom.deleteNoteBtn.style.display = 'none';
  }

  function scheduleAutoSave() {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(saveCurrentNote, 300);
  }

  function saveCurrentNote() {
    if (!currentNoteId) return;
    const note = notes.find(n => n.id === currentNoteId);
    if (!note) return;

    const newTitle = dom.noteTitle.value;
    const newContent = dom.noteContent.value;

    if (note.title === newTitle && note.content === newContent) return;

    note.title = newTitle;
    note.content = newContent;
    note.updatedAt = new Date().toISOString();

    saveNotes(true);
    notifManager.syncWithNote(currentNoteId, newContent);
    renderNotesList(dom.searchInput.value);
    updateNoteInfo(note);
    updateNotifCountFooter();
  }

  /* ========== RENDER NOTES LIST ========== */
  function renderNotesList(searchQuery = '') {
    if (!dom.notesList) return;
    const query = (searchQuery || '').toLowerCase().trim();
    let filtered = notes;

    if (query) {
      filtered = notes.filter(n =>
        (n.title || '').toLowerCase().includes(query) ||
        (n.content || '').toLowerCase().includes(query)
      );
    }

    if (filtered.length === 0) {
      dom.notesList.innerHTML = `
        <div style="text-align:center; padding:32px 16px; color:var(--text-muted); font-size:0.85rem;">
          ${query ? 'Nenhuma nota encontrada' : 'Nenhuma nota ainda'}
        </div>
      `;
      return;
    }

    dom.notesList.innerHTML = filtered.map(note => {
      const isActive = note.id === currentNoteId;
      const title = note.title || 'Sem título';
      const preview = getPreviewText(note.content);
      const date = formatDate(note.updatedAt);
      const noteNotifs = notifManager.getForNote(note.id).filter(n => !n.fired);
      const urgentCount = noteNotifs.filter(n => n.priority === 'urgent').length;
      const normalCount = noteNotifs.length - urgentCount;

      let notifBadge = '';
      if (urgentCount > 0) {
        notifBadge += `<span class="note-item-notif-badge urgent-badge">🚨 ${urgentCount}</span>`;
      }
      if (normalCount > 0) {
        notifBadge += `<span class="note-item-notif-badge">🔔 ${normalCount}</span>`;
      }

      return `
        <div class="note-item ${isActive ? 'active' : ''}"
             data-id="${note.id}"
             onclick="window._gardenSelectNote('${note.id}')">
          <div class="note-item-content">
            <div class="note-item-title">${escapeHtml(title)}</div>
            <div class="note-item-preview">${escapeHtml(preview)}</div>
            <div class="note-item-meta">
              <span>${date}</span>
              ${notifBadge}
            </div>
          </div>
          <button class="note-item-delete"
                  onclick="event.stopPropagation(); window._gardenDeleteNote('${note.id}')"
                  title="Deletar nota">
            🗑️
          </button>
        </div>
      `;
    }).join('');
  }

  window._gardenSelectNote = id => { selectNote(id); closeSidebar(); };
  window._gardenDeleteNote = id => deleteNote(id);

  /* ========== MARKDOWN PREVIEW ========== */
  function togglePreview() {
    isPreviewMode = !isPreviewMode;

    if (isPreviewMode) {
      dom.noteContent.style.display = 'none';
      dom.previewContent.style.display = 'block';
      dom.previewContent.innerHTML = renderMarkdown(dom.noteContent.value);
      dom.previewToggle.querySelector('.preview-icon-edit').style.display = 'none';
      dom.previewToggle.querySelector('.preview-icon-view').style.display = 'inline';
      dom.previewToggle.classList.add('active');
    } else {
      dom.noteContent.style.display = 'block';
      dom.previewContent.style.display = 'none';
      dom.previewToggle.querySelector('.preview-icon-edit').style.display = 'inline';
      dom.previewToggle.querySelector('.preview-icon-view').style.display = 'none';
      dom.previewToggle.classList.remove('active');
    }
  }

  function renderMarkdown(text) {
    if (!text) return '<p style="color: var(--text-muted)">Nada para visualizar.</p>';

    let html = escapeHtml(text);

    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
      return `<pre><code>${code.trim()}</code></pre>`;
    });
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');
    html = html.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

    // Notification syntax highlight (with optional date and ! / !!! for urgent)
    html = html.replace(
      /\(([^)]+)\)\s*(?:(!+)\s*)?(?:(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s+)?(\d{1,2}:\d{2})\s*(!+)?/g,
      (match, msg, urgentBefore, date, time, urgentAfter) => {
        const isUrgent = Boolean(urgentBefore || urgentAfter);
        const dateLabel = date ? `<span class="notif-date">${date}</span> ` : '';
        const cls = isUrgent ? 'notif-highlight notif-urgent' : 'notif-highlight';
        const urgentBadge = isUrgent ? '<span class="notif-urgent-badge">🚨 URGENTE</span>' : '';
        return `<span class="${cls}">${dateLabel}<span class="notif-message">(${msg})</span> <span class="notif-time">${time}</span>${urgentBadge}</span>`;
      }
    );

    html = html.replace(/^---$/gm, '<hr>');
    html = html.replace(/^[-*] (.+)$/gm, '<li>$1</li>');
    html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');
    html = html.replace(/((?:<li>.*?<\/li>\n?)+)/g, '<ul>$1</ul>');
    html = html.replace(/\n\n/g, '</p><p>');
    html = html.replace(/\n/g, '<br>');

    html = '<p>' + html + '</p>';
    html = html.replace(/<p>\s*<\/p>/g, '');
    html = html.replace(/<p>\s*(<h[1-3]>)/g, '$1');
    html = html.replace(/(<\/h[1-3]>)\s*<\/p>/g, '$1');
    html = html.replace(/<p>\s*(<ul>)/g, '$1');
    html = html.replace(/(<\/ul>)\s*<\/p>/g, '$1');
    html = html.replace(/<p>\s*(<pre>)/g, '$1');
    html = html.replace(/(<\/pre>)\s*<\/p>/g, '$1');
    html = html.replace(/<p>\s*(<hr>)/g, '$1');
    html = html.replace(/(<hr>)\s*<\/p>/g, '$1');
    html = html.replace(/<p>\s*(<blockquote>)/g, '$1');
    html = html.replace(/(<\/blockquote>)\s*<\/p>/g, '$1');

    return html;
  }

  /* ========== TOOLBAR ACTIONS ========== */
  function handleToolbarAction(action) {
    if (!currentNoteId) {
      createNote();
    }
    const textarea = dom.noteContent;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = textarea.value.substring(start, end);
    let replacement = '';
    let cursorOffset = 0;

    switch (action) {
      case 'bold':
        replacement = `**${selected || 'texto'}**`;
        cursorOffset = selected ? replacement.length : 2;
        break;
      case 'italic':
        replacement = `*${selected || 'texto'}*`;
        cursorOffset = selected ? replacement.length : 1;
        break;
      case 'heading': {
        const lineStart = textarea.value.lastIndexOf('\n', start - 1) + 1;
        const lineText = textarea.value.substring(lineStart, end);
        if (lineText.startsWith('### ')) {
          textarea.value = textarea.value.substring(0, lineStart) + lineText.substring(4) + textarea.value.substring(end);
        } else if (lineText.startsWith('## ')) {
          textarea.value = textarea.value.substring(0, lineStart) + '### ' + lineText.substring(3) + textarea.value.substring(end);
        } else if (lineText.startsWith('# ')) {
          textarea.value = textarea.value.substring(0, lineStart) + '## ' + lineText.substring(2) + textarea.value.substring(end);
        } else {
          textarea.value = textarea.value.substring(0, lineStart) + '# ' + lineText + textarea.value.substring(end);
        }
        scheduleAutoSave();
        textarea.focus();
        return;
      }
      case 'list':
        replacement = `\n- ${selected || 'item'}`;
        cursorOffset = replacement.length;
        break;
      case 'code':
        if (selected.includes('\n')) {
          replacement = '```\n' + selected + '\n```';
        } else {
          replacement = `\`${selected || 'código'}\``;
        }
        cursorOffset = selected ? replacement.length : 1;
        break;
      case 'notification':
        replacement = `(${selected || 'lembrete'}) ${getDefaultNotifTimeStr(5)}`;
        cursorOffset = selected ? replacement.length : 1;
        break;
      case 'notification-urgent':
        replacement = `(${selected || 'alarme urgente'}) ${getDefaultNotifTimeStr(5)} !`;
        cursorOffset = selected ? replacement.length : 1;
        break;
      default:
        return;
    }

    textarea.value = textarea.value.substring(0, start) + replacement + textarea.value.substring(end);
    textarea.selectionStart = textarea.selectionEnd = start + cursorOffset;
    textarea.focus();
    scheduleAutoSave();
  }

  /* ========== KEYBOARD SHORTCUTS ========== */
  function handleKeyboard(e) {
    const ctrl = e.ctrlKey || e.metaKey;

    if (ctrl && e.key === 'b') {
      e.preventDefault();
      handleToolbarAction('bold');
    } else if (ctrl && e.key === 'i') {
      e.preventDefault();
      handleToolbarAction('italic');
    } else if (ctrl && e.key === 'p') {
      e.preventDefault();
      if (currentNoteId) togglePreview();
    } else if (ctrl && e.key === 'n') {
      e.preventDefault();
      createNote();
    } else if (e.key === 'Escape') {
      if (document.getElementById('urgent-overlay')) {
        notifManager.dismissUrgentOverlay();
      } else if (dom.pasteOverlay && dom.pasteOverlay.classList.contains('open')) {
        closePasteRestore();
      } else if (dom.helpOverlay.classList.contains('open')) {
        closeHelp();
      } else if (dom.settingsOverlay.classList.contains('open')) {
        closeSettings();
      } else if (!dom.notifPanel.classList.contains('panel-hidden')) {
        closeNotifPanel();
      }
    }

    if (e.key === 'Tab' && e.target === dom.noteContent) {
      e.preventDefault();
      const start = e.target.selectionStart;
      const end = e.target.selectionEnd;
      e.target.value = e.target.value.substring(0, start) + '  ' + e.target.value.substring(end);
      e.target.selectionStart = e.target.selectionEnd = start + 2;
      scheduleAutoSave();
    }
  }

  /* ========== SIDEBAR ========== */
  function toggleSidebar() {
    dom.sidebar.classList.toggle('open');
    dom.sidebarOverlay.classList.toggle('visible');
  }

  function closeSidebar() {
    dom.sidebar.classList.remove('open');
    dom.sidebarOverlay.classList.remove('visible');
  }

  /* ========== NOTIFICATION PANEL ========== */
  function toggleNotifPanel() {
    dom.notifPanel.classList.toggle('panel-hidden');
    if (!dom.notifPanel.classList.contains('panel-hidden')) {
      renderNotifPanel();
    }
  }

  function closeNotifPanel() {
    dom.notifPanel.classList.add('panel-hidden');
  }

  function renderNotifPanel() {
    const all = notifManager.getAll();

    if (all.length === 0) {
      dom.notifList.innerHTML = `
        <div class="empty-notifications">
          <p>Nenhuma notificação agendada</p>
          <p class="hint">
            Normal: <code>(aviso) HH:MM</code><br>
            Barulhenta: <code>(aviso) HH:MM !</code>
          </p>
        </div>
      `;
      return;
    }

    dom.notifList.innerHTML = all.map(n => {
      const note = notes.find(note => note.id === n.noteId);
      const noteName = note ? (note.title || 'Sem título') : 'Nota removida';
      const isUrgent = n.priority === 'urgent';
      const icon = n.fired ? '✅' : (isUrgent ? '🚨' : '⏰');
      const firedClass = n.fired ? 'fired' : '';
      const urgentClass = isUrgent && !n.fired ? 'notif-item-urgent' : '';
      const dateLabel = n.dateDisplay || formatNotifDate(n.date);
      const priorityLabel = isUrgent ? '<span class="notif-priority-badge">BARULHENTA</span>' : '';

      let statusText = '';
      if (n.fired) {
        if (n.expired) {
          statusText = '<div class="notif-status-tag expired">Expirada · Desativada</div>';
        } else {
          const firedTime = n.firedAt ? new Date(n.firedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
          statusText = `<div class="notif-status-tag">Desativada${firedTime ? ` às ${firedTime}` : ''}</div>`;
        }
      }

      const deactivateBtn = !n.fired
        ? `<button class="notif-item-deactivate"
                   onclick="window._gardenDeactivateNotif('${n.id}')"
                   title="Desativar agora">✓</button>`
        : '';

      return `
        <div class="notif-item ${firedClass} ${urgentClass}">
          <span class="notif-item-icon">${icon}</span>
          <div class="notif-item-body">
            <span class="notif-item-code">${n.code} ${priorityLabel}</span>
            <div class="notif-item-message">${escapeHtml(n.message)}</div>
            <div class="notif-item-schedule">
              <span class="notif-item-date">📅 ${dateLabel}</span>
              <span class="notif-item-time">⏰ ${n.time}</span>
            </div>
            ${statusText}
            <div class="notif-item-note">📝 ${escapeHtml(noteName)}</div>
          </div>
          <div class="notif-item-controls">
            ${deactivateBtn}
            <button class="notif-item-cancel"
                    onclick="window._gardenRemoveNotif('${n.id}')"
                    title="${n.fired ? 'Remover da lista' : 'Cancelar'}">
              ✕
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  window._gardenDeactivateNotif = id => {
    notifManager.deactivate(id);
    showToast('✅ Notificação desativada', 'success');
  };

  window._gardenRemoveNotif = id => {
    notifManager.remove(id);
    showToast('Notificação removida', 'success');
  };

  function updateNotifBadge() {
    const count = notifManager.getActiveCount();
    if (count > 0) {
      dom.notifBadge.textContent = count;
      dom.notifBadge.style.display = 'flex';
    } else {
      dom.notifBadge.style.display = 'none';
    }
  }

  function updateNotifCountFooter() {
    if (!currentNoteId) return;
    const noteNotifs = notifManager.getForNote(currentNoteId).filter(n => !n.fired);
    if (noteNotifs.length > 0) {
      const urgentCount = noteNotifs.filter(n => n.priority === 'urgent').length;
      let label = `🔔 ${noteNotifs.length} ativa${noteNotifs.length > 1 ? 's' : ''}`;
      if (urgentCount > 0) {
        label += ` (${urgentCount} 🚨)`;
      }
      dom.noteNotifCount.textContent = label;
    } else {
      dom.noteNotifCount.textContent = '';
    }
  }

  /* ========== NOTE INFO ========== */
  function updateNoteInfo(note) {
    if (!note) return;
    const chars = note.content.length;
    const words = note.content.trim() ? note.content.trim().split(/\s+/).length : 0;
    const updated = formatDateTime(note.updatedAt);
    dom.noteInfo.textContent = `${words} palavras · ${chars} caracteres · Atualizada: ${updated}`;
  }

  /* ========== SETTINGS, HELP & PASTE RESTORE ========== */
  function openSettings() {
    updateStats();
    updateNotifPermissionStatus();
    updateLastBackupDate();
    updateAutoBackupUI();

    if (dom.notifProtocolWarn && window.location.protocol === 'file:') {
      dom.notifProtocolWarn.style.display = 'block';
    }

    dom.settingsOverlay.classList.add('open');
    closeSidebar();
  }

  function closeSettings() {
    dom.settingsOverlay.classList.remove('open');
  }

  function openHelp() {
    dom.helpOverlay.classList.add('open');
    closeSidebar();
  }

  function closeHelp() {
    dom.helpOverlay.classList.remove('open');
  }

  function openPasteRestore() {
    if (!dom.pasteOverlay) return;
    dom.pasteTextarea.value = '';
    if (dom.pasteStatus) dom.pasteStatus.className = 'setting-status';
    dom.pasteOverlay.classList.add('open');
    dom.pasteTextarea.focus();
  }

  function closePasteRestore() {
    if (!dom.pasteOverlay) return;
    dom.pasteOverlay.classList.remove('open');
  }

  /* ========== EMAIL CONFIGURATION ========== */
  function loadEmail() {
    const email = localStorage.getItem('garden_email') || '';
    dom.emailInput.value = email;
  }

  function saveEmail() {
    const email = dom.emailInput.value.trim();
    if (!email) {
      showStatus(dom.emailStatus, 'Por favor, insira um email válido.', 'error');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showStatus(dom.emailStatus, 'Email inválido.', 'error');
      return;
    }
    const prevEmail = localStorage.getItem('garden_email');
    localStorage.setItem('garden_email', email);
    if (prevEmail !== email) {
      localStorage.removeItem('garden_email_activated');
    }
    showStatus(dom.emailStatus, '✅ Email salvo! Clique em "Enviar p/ Email Agora" para salvar suas notas.', 'success', 12000);
    showToast('📧 Email salvo!', 'success');
  }

  /* ========== DIRECT EMAIL SAVE (FORMSUBMIT AJAX + READABLE NOTES) ========== */
  function formatNotesReadable() {
    if (notes.length === 0) return '(Nenhuma nota salva ainda)';
    return notes.map((n, idx) => {
      const title = n.title || 'Sem título';
      const updated = formatDateTime(n.updatedAt);
      return `=== [${idx + 1}] ${title} (Atualizada: ${updated}) ===\n${n.content || '(vazia)'}`;
    }).join('\n\n----------------------------------------\n\n');
  }

  function scheduleAutoEmailSave(delayMs = AUTO_EMAIL_DEBOUNCE_MS) {
    if (localStorage.getItem('garden_auto_backup') !== '1') return;
    if (!localStorage.getItem('garden_email')) return;

    if (autoEmailTimer) clearTimeout(autoEmailTimer);
    autoEmailTimer = setTimeout(() => {
      maybeAutoSendEmail({ keepalive: false });
    }, delayMs);
  }

  function maybeAutoSendEmail({ keepalive = false } = {}) {
    if (localStorage.getItem('garden_auto_backup') !== '1') return;
    const email = localStorage.getItem('garden_email');
    if (!email || notes.length === 0) return;
    if (localStorage.getItem('garden_email_dirty') !== '1') return;
    if (window.location.protocol === 'file:' || !navigator.onLine) return;

    const lastAttempt = parseInt(localStorage.getItem('garden_last_auto_email_attempt') || '0', 10);
    if (Date.now() - lastAttempt < AUTO_EMAIL_COOLDOWN_MS) {
      // Wait for remaining cooldown
      const waitMs = AUTO_EMAIL_COOLDOWN_MS - (Date.now() - lastAttempt) + 1000;
      if (!keepalive) scheduleAutoEmailSave(waitMs);
      return;
    }

    sendNotesToEmail({ manual: false, keepalive });
  }

  function toggleAutoBackup() {
    const enabled = dom.autoBackupToggle?.checked;
    const email = localStorage.getItem('garden_email') || dom.emailInput.value.trim();

    if (enabled && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      showStatus(dom.backupStatus, '⚠️ Salve um email válido acima antes de ativar o envio automático.', 'error', 10000);
      dom.autoBackupToggle.checked = false;
      localStorage.setItem('garden_auto_backup', '0');
      updateEmailSyncIndicator();
      return;
    }

    if (enabled && email && localStorage.getItem('garden_email') !== email) {
      localStorage.setItem('garden_email', email);
    }

    localStorage.setItem('garden_auto_backup', enabled ? '1' : '0');
    updateEmailSyncIndicator();

    if (enabled) {
      showToast('📧 Envio automático para email ativado!', 'success', 5000);
      if (notes.length > 0) {
        sendNotesToEmail({ manual: true });
      }
    } else {
      if (autoEmailTimer) clearTimeout(autoEmailTimer);
      showToast('Envio automático para email desativado.', 'info');
    }
  }

  function updateAutoBackupUI() {
    if (dom.autoBackupToggle) {
      dom.autoBackupToggle.checked = localStorage.getItem('garden_auto_backup') === '1';
    }
  }

  function updateEmailSyncIndicator() {
    if (!dom.emailSyncIndicator) return;
    const autoOn = localStorage.getItem('garden_auto_backup') === '1';
    const email = localStorage.getItem('garden_email');
    if (!autoOn || !email) {
      dom.emailSyncIndicator.textContent = '';
      dom.emailSyncIndicator.className = 'email-sync-indicator';
      return;
    }
    const dirty = localStorage.getItem('garden_email_dirty') === '1';
    if (isSendingEmail) {
      dom.emailSyncIndicator.textContent = '📧 Enviando...';
      dom.emailSyncIndicator.className = 'email-sync-indicator syncing';
    } else if (dirty) {
      dom.emailSyncIndicator.textContent = '📧 Sincronizará em breve';
      dom.emailSyncIndicator.className = 'email-sync-indicator pending';
    } else {
      dom.emailSyncIndicator.textContent = '📧 Salvo no email';
      dom.emailSyncIndicator.className = 'email-sync-indicator synced';
    }
  }

  async function sendNotesToEmail({ manual = true, keepalive = false } = {}) {
    const inputEmail = dom.emailInput ? dom.emailInput.value.trim() : '';
    const email = localStorage.getItem('garden_email') || inputEmail;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      if (manual) {
        showStatus(dom.backupStatus, '⚠️ Salve seu email acima primeiro.', 'error');
      }
      return false;
    }

    // Auto-persist email if user typed it without clicking Salvar
    if (!localStorage.getItem('garden_email')) {
      localStorage.setItem('garden_email', email);
    }

    if (window.location.protocol === 'file:') {
      if (manual) {
        showStatus(dom.backupStatus, '⚠️ Envio direto precisa do site online (Netlify) ou localhost. Use "Abrir no Email" abaixo.', 'error', 15000);
        if (dom.emailMailtoBtn) dom.emailMailtoBtn.style.display = 'inline-flex';
      }
      return false;
    }

    if (!navigator.onLine) {
      if (manual) {
        showStatus(dom.backupStatus, '⚠️ Sem conexão com a internet no momento.', 'error');
      }
      return false;
    }

    if (isSendingEmail) return false;
    isSendingEmail = true;
    localStorage.setItem('garden_last_auto_email_attempt', String(Date.now()));
    updateEmailSyncIndicator();

    const originalBtnText = dom.emailBackupBtn ? dom.emailBackupBtn.innerHTML : '';
    if (manual && dom.emailBackupBtn) {
      dom.emailBackupBtn.disabled = true;
      dom.emailBackupBtn.innerHTML = '⏳ Enviando...';
      showStatus(dom.backupStatus, '📤 Enviando notas diretamente para ' + email + '...', 'info', 20000);
    }

    try {
      const now = new Date();
      const dateStr = now.toLocaleDateString('pt-BR');
      const timeStr = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      const backupJson = JSON.stringify(getBackupData());
      const readableNotes = formatNotesReadable();

      const payload = {
        _subject: `🌱 Garden — Suas Notas (${dateStr} ${timeStr})`,
        _captcha: 'false',
        _template: 'box',
        Resumo: `${notes.length} nota(s) · ${notifManager.getActiveCount()} notificação(ões) ativa(s) · ${dateStr} às ${timeStr}`,
        Suas_Notas: readableNotes,
        Codigo_Restauracao_JSON: backupJson
      };

      const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(email)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(payload),
        keepalive
      });

      const data = await res.json().catch(() => ({}));
      const isSuccess = res.ok && data && (data.success === true || data.success === 'true');
      const serverMsg = (data && data.message) ? String(data.message) : '';

      if (isSuccess) {
        const isoNow = new Date().toISOString();
        localStorage.setItem('garden_last_email_save', isoNow);
        localStorage.setItem('garden_last_backup', isoNow);
        localStorage.setItem('garden_email_dirty', '0');
        localStorage.setItem('garden_email_activated', email);
        updateLastBackupDate();

        if (manual) {
          showStatus(dom.backupStatus, `✅ Notas salvas e enviadas para ${email}! (Sem precisar baixar arquivo.)`, 'success', 12000);
          showToast('📧 Notas enviadas para seu email!', 'success', 5000);
        } else {
          showToast('📧 Backup automático salvo no email!', 'success', 4000);
        }
        return true;
      }

      // First-time FormSubmit activation flow
      if (serverMsg.toLowerCase().includes('activat') || res.status === 403) {
        const activationMsg =
          `📬 Primeira vez usando ${email}! A FormSubmit acabou de enviar um link de confirmação para sua caixa de entrada (olhe também no Spam). ` +
          `Abra o email, clique em "Activate Form" e depois clique aqui em "Enviar p/ Email Agora" de novo. Depois dessa única confirmação, os envios serão 100% automáticos!`;
        if (manual) {
          showStatus(dom.backupStatus, activationMsg, 'info', 45000);
          showToast('📬 Confirme o link enviado no seu email para ativar!', 'warning', 9000);
        }
        return false;
      }

      throw new Error(serverMsg || `HTTP ${res.status}`);

    } catch (err) {
      console.error('Email send error:', err);
      if (manual) {
        showStatus(
          dom.backupStatus,
          `⚠️ Falha no envio direto (${err.message}). Você pode tentar "Abrir no Email" ou baixar .json.`,
          'error',
          15000
        );
        if (dom.emailMailtoBtn) dom.emailMailtoBtn.style.display = 'inline-flex';
      }
      return false;
    } finally {
      isSendingEmail = false;
      if (dom.emailBackupBtn) {
        dom.emailBackupBtn.disabled = false;
        dom.emailBackupBtn.innerHTML = originalBtnText || '📧 Enviar p/ Email Agora';
      }
      updateEmailSyncIndicator();
    }
  }

  function openMailtoFallback() {
    const email = localStorage.getItem('garden_email') || dom.emailInput.value.trim();
    if (!email) {
      showStatus(dom.backupStatus, '⚠️ Salve seu email primeiro.', 'error');
      return;
    }
    const dateStr = new Date().toLocaleDateString('pt-BR');
    const readable = formatNotesReadable();
    const fullBody =
      `Notas do Garden 🌱 (${dateStr})\n` +
      `Total: ${notes.length} notas\n\n` +
      readable +
      `\n\n=== CÓDIGO DE RESTAURAÇÃO ===\n` +
      JSON.stringify(getBackupData());

    // Keep mailto URL within safe browser length limits
    const truncated = fullBody.length > 1800
      ? fullBody.slice(0, 1800) + '\n\n...(Texto resumido pelo limite do link; para envio completo use "Enviar p/ Email Agora")'
      : fullBody;

    const subject = encodeURIComponent(`Notas Garden 🌱 — ${dateStr}`);
    window.open(`mailto:${email}?subject=${subject}&body=${encodeURIComponent(truncated)}`, '_blank');
  }

  /* ========== BACKUP / RESTORE ========== */
  function getBackupData() {
    return {
      version: '3.0',
      app: 'Garden',
      exportedAt: new Date().toISOString(),
      email: localStorage.getItem('garden_email') || '',
      notes: notes,
      notifications: notifManager.exportData(),
      settings: {
        theme: document.documentElement.getAttribute('data-theme')
      }
    };
  }

  function applyRestoredData(data, statusEl) {
    if (!data || !Array.isArray(data.notes) || data.app !== 'Garden') {
      showStatus(statusEl, '❌ Dados de backup inválidos ou não pertencem ao Garden.', 'error');
      return false;
    }

    const confirmMsg = `Restaurar backup?\n\n` +
      `📝 ${data.notes.length} notas\n` +
      `🔔 ${(data.notifications || []).length} notificações\n` +
      `📅 Exportado em: ${formatDateTime(data.exportedAt)}\n\n` +
      `⚠️ Isso substituirá todos os dados atuais!`;

    if (!confirm(confirmMsg)) return false;

    notes = data.notes;
    saveNotes(false);
    localStorage.setItem('garden_email_dirty', '0');

    if (Array.isArray(data.notifications)) {
      notifManager.importData(data.notifications);
    }

    if (data.email) {
      localStorage.setItem('garden_email', data.email);
      dom.emailInput.value = data.email;
    }

    if (data.settings?.theme) {
      setTheme(data.settings.theme);
    }

    currentNoteId = null;
    showEmptyState();
    renderNotesList();
    updateNotifBadge();
    updateStats();
    updateEmailSyncIndicator();

    showStatus(statusEl, `✅ Backup restaurado! ${data.notes.length} notas recuperadas.`, 'success');
    showToast('✅ Backup restaurado com sucesso!', 'success');
    return true;
  }

  function downloadBackup() {
    const data = getBackupData();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    const dateStr = notifManager._localDateStr();
    a.href = url;
    a.download = `garden-backup-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    localStorage.setItem('garden_last_backup', new Date().toISOString());
    updateLastBackupDate();

    showStatus(dom.backupStatus, '✅ Arquivo .json baixado com sucesso!', 'success');
    showToast('💾 Backup baixado!', 'success');
  }

  function handleRestore(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(ev) {
      try {
        const data = JSON.parse(ev.target.result);
        applyRestoredData(data, dom.backupStatus);
      } catch (err) {
        console.error('Restore error:', err);
        showStatus(dom.backupStatus, '❌ Erro ao ler arquivo de backup.', 'error');
      }
    };

    reader.readAsText(file);
    e.target.value = '';
  }

  function handlePasteRestore() {
    const raw = (dom.pasteTextarea?.value || '').trim();
    if (!raw) {
      showStatus(dom.pasteStatus, '⚠️ Cole o código JSON recebido no seu email.', 'error');
      return;
    }

    try {
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        // Attempt to extract JSON object from pasted email body
        const firstBrace = raw.indexOf('{');
        const lastBrace = raw.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace > firstBrace) {
          data = JSON.parse(raw.slice(firstBrace, lastBrace + 1));
        }
      }

      if (applyRestoredData(data, dom.backupStatus)) {
        closePasteRestore();
      } else if (!data) {
        showStatus(dom.pasteStatus, '❌ Não encontrei um JSON válido do Garden no texto colado.', 'error');
      }
    } catch (err) {
      showStatus(dom.pasteStatus, '❌ Erro ao ler os dados colados. Copie o bloco completo { ... }.', 'error');
    }
  }

  function updateLastBackupDate() {
    const lastEmail = localStorage.getItem('garden_last_email_save');
    const lastFile = localStorage.getItem('garden_last_backup');
    if (lastEmail) {
      dom.lastBackupDate.textContent = `${formatDateTime(lastEmail)} (por email)`;
    } else if (lastFile) {
      dom.lastBackupDate.textContent = `${formatDateTime(lastFile)} (arquivo)`;
    } else {
      dom.lastBackupDate.textContent = 'Nunca';
    }
  }

  function checkBackupReminder() {
    const autoOn = localStorage.getItem('garden_auto_backup') === '1' && localStorage.getItem('garden_email');
    if (autoOn) return; // Don't nag if auto-email backup is enabled

    const last = localStorage.getItem('garden_last_email_save') || localStorage.getItem('garden_last_backup');
    if (!last && notes.length > 0) {
      setTimeout(() => {
        showToast('💡 Configure seu email em ⚙️ para salvar suas notas automaticamente!', 'warning', 8000);
      }, 5000);
      return;
    }
    if (last) {
      const daysSince = (Date.now() - new Date(last).getTime()) / (1000 * 60 * 60 * 24);
      if (daysSince >= 7 && notes.length > 0) {
        setTimeout(() => {
          showToast(`💡 Já fazem ${Math.floor(daysSince)} dias desde o último salvamento no email!`, 'warning', 8000);
        }, 5000);
      }
    }
  }

  /* ========== THEME ========== */
  function loadTheme() {
    const theme = localStorage.getItem('garden_theme') || 'dark';
    setTheme(theme);
  }

  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('garden_theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.content = theme === 'dark' ? '#0f1610' : '#f0f4ec';
    }
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    setTheme(current === 'dark' ? 'light' : 'dark');
  }

  /* ========== NOTIFICATION PERMISSION STATUS ========== */
  function updateNotifPermissionStatus() {
    const status = notifManager.getPermissionStatus();
    const map = {
      'granted':       '✅ Ativadas',
      'denied':        '❌ Bloqueadas (altere nas config. do navegador)',
      'default':       '⚠️ Não solicitada ainda',
      'unsupported':   '❌ Não suportado neste navegador',
      'file_protocol': '⚠️ Abra via HTTPS ou localhost para ativar',
      'error':         '❌ Erro ao verificar'
    };
    dom.notifPermStatus.textContent = map[status] || status;

    const showEnable = (status === 'default' || status === 'file_protocol');
    dom.enableNotifBtn.style.display = showEnable ? 'inline-flex' : 'none';
  }

  /* ========== STATS ========== */
  function updateStats() {
    dom.statsNotes.textContent = notes.length;
    dom.statsNotifications.textContent = notifManager.getActiveCount();
  }

  /* ========== TOAST SYSTEM ========== */
  window.showToast = function(message, type = 'info', duration = 4000) {
    const icons = {
      success: '✅',
      error: '❌',
      warning: '⚠️',
      info: 'ℹ️',
      notification: '🔔',
      urgent: '🚨'
    };

    const icon = icons[type] || 'ℹ️';
    const hasLeadingIcon = /^[\p{Extended_Pictographic}\u2600-\u27BF]/u.test((message || '').trim());
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      ${hasLeadingIcon ? '' : `<span class="toast-icon">${icon}</span>`}
      <span>${escapeHtml(message)}</span>
    `;

    dom.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('toast-out');
      setTimeout(() => toast.remove(), 300);
    }, duration);

    toast.addEventListener('click', () => {
      toast.classList.add('toast-out');
      setTimeout(() => toast.remove(), 300);
    });
  };

  /* ========== HELPERS ========== */
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
  }

  function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function getPreviewText(content) {
    if (!content) return 'Nota vazia';
    return content
      .replace(/[#*`~\->\[\]()]/g, '')
      .replace(/\n/g, ' ')
      .trim()
      .substring(0, 80) || 'Nota vazia';
  }

  function formatDate(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    const now = new Date();
    const diff = now - d;

    if (diff < 60000) return 'Agora';
    if (diff < 3600000) return `${Math.floor(diff/60000)}min atrás`;
    if (diff < 86400000) return `${Math.floor(diff/3600000)}h atrás`;
    if (diff < 172800000) return 'Ontem';

    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  }

  function formatDateTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function formatNotifDate(dateStr) {
    if (!dateStr) return 'Hoje';
    const today = notifManager._localDateStr(new Date());
    if (dateStr === today) return 'Hoje';

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (dateStr === notifManager._localDateStr(tomorrow)) return 'Amanhã';

    const [y, m, d] = dateStr.split('-');
    return `${d}/${m}/${y}`;
  }

  function getDefaultNotifTimeStr(offsetMinutes = 5) {
    const target = new Date(Date.now() + offsetMinutes * 60000);
    const h = target.getHours().toString().padStart(2, '0');
    const m = target.getMinutes().toString().padStart(2, '0');
    return `${h}:${m}`;
  }

  let statusHideTimer = null;
  function showStatus(el, message, type, duration = 10000) {
    if (!el) return;
    if (statusHideTimer && el === dom.backupStatus) clearTimeout(statusHideTimer);
    el.textContent = message;
    el.className = `setting-status ${type}`;
    const t = setTimeout(() => {
      el.className = 'setting-status';
    }, duration);
    if (el === dom.backupStatus) statusHideTimer = t;
  }

  /* ========== START ========== */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
