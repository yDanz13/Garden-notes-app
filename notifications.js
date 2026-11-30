/* ==========================================================
   Garden 🌱 — Notification Manager v3.0
   ✅ Fix: fuso horário local, preservação ao editar nota e desativação real
   🔊 Novo: notificação URGENTE (barulhenta) com sintaxe ! e alarme contínuo até desativar
   ========================================================== */

class NotificationManager {
  constructor() {
    this.notifications = this.load();
    this.checkInterval = null;
    this.onUpdate = null;
    this._firedKeys = this._loadFiredKeys();
    this._dismissedByNote = this._loadDismissed();
    this._audioCtx = null;
    this._urgentLoopTimer = null;
    this._activeUrgentNodes = [];

    this._setupAudioUnlock();
    this._setupStorageSync();
  }

  /* ---------- AudioContext Unlock & Reuse ---------- */
  _setupAudioUnlock() {
    const unlock = () => {
      try {
        const ctx = this._getAudioContext();
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
      } catch {}
    };
    ['pointerdown', 'keydown', 'click', 'touchstart'].forEach(evt => {
      document.addEventListener(evt, unlock, { passive: true });
    });
  }

  _getAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this._audioCtx || this._audioCtx.state === 'closed') {
      this._audioCtx = new AudioCtx();
    }
    if (this._audioCtx.state === 'suspended') {
      this._audioCtx.resume().catch(() => {});
    }
    return this._audioCtx;
  }

  /* ---------- Cross-tab Storage Sync ---------- */
  _setupStorageSync() {
    window.addEventListener('storage', e => {
      if (e.key === 'garden_notifications') {
        this.notifications = this.load();
        if (this.onUpdate) this.onUpdate();
      } else if (e.key === 'garden_fired_keys') {
        this._firedKeys = this._loadFiredKeys();
      } else if (e.key === 'garden_dismissed_notifs') {
        this._dismissedByNote = this._loadDismissed();
      }
    });
  }

  /* ---------- Date Helper (Local Timezone Safe) ---------- */
  _localDateStr(d = new Date()) {
    const y = d.getFullYear();
    const m = (d.getMonth() + 1).toString().padStart(2, '0');
    const day = d.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  _notifSignature(item) {
    return `${item.message}|||${item.date}|||${item.time}|||${item.priority || 'normal'}`;
  }

  /* ---------- Persistence ---------- */
  load() {
    try {
      return JSON.parse(localStorage.getItem('garden_notifications') || '[]');
    } catch {
      return [];
    }
  }

  save() {
    localStorage.setItem('garden_notifications', JSON.stringify(this.notifications));
    if (this.onUpdate) this.onUpdate();
  }

  _loadFiredKeys() {
    try {
      return new Set(JSON.parse(localStorage.getItem('garden_fired_keys') || '[]'));
    } catch {
      return new Set();
    }
  }

  _saveFiredKeys() {
    const arr = [...this._firedKeys];
    if (arr.length > 500) {
      this._firedKeys = new Set(arr.slice(-500));
    }
    localStorage.setItem('garden_fired_keys', JSON.stringify([...this._firedKeys]));
  }

  _loadDismissed() {
    try {
      return JSON.parse(localStorage.getItem('garden_dismissed_notifs') || '{}');
    } catch {
      return {};
    }
  }

  _saveDismissed() {
    localStorage.setItem('garden_dismissed_notifs', JSON.stringify(this._dismissedByNote));
  }

  /* ---------- Code Generation ---------- */
  generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '#';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (this.notifications.some(n => n.code === code)) {
      return this.generateCode();
    }
    return code;
  }

  /* ---------- Parsing ---------- */
  /**
   * Parse notification syntax from text.
   * Supported formats:
   *   (mensagem) 14:30                -> today at 14:30 (normal)
   *   (mensagem) 25/12 14:30          -> Dec 25 at 14:30 (normal)
   *   (mensagem) 25/12/2026 14:30     -> Dec 25, 2026 at 14:30 (normal)
   *   (mensagem) 14:30 !              -> today at 14:30 (URGENTE/barulhenta)
   *   (mensagem) 25/12 14:30 !!!      -> Dec 25 at 14:30 (URGENTE/barulhenta)
   */
  parseFromText(text) {
    if (!text) return [];
    const regex = /\(([^)]+)\)\s*(?:(!+)\s*)?(?:(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s+)?(\d{1,2}:\d{2})\s*(!+)?/g;
    const results = [];
    let match;

    while ((match = regex.exec(text)) !== null) {
      const message = match[1].trim();
      const urgentBefore = match[2] || '';
      const dateStr = match[3] || null;
      const timeStr = match[4];
      const urgentAfter = match[5] || '';
      const isUrgent = Boolean(urgentBefore || urgentAfter);

      const [hours, minutes] = timeStr.split(':').map(Number);
      if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) continue;

      const time = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;

      let date;
      let dateDisplay;
      if (dateStr) {
        const dateParts = dateStr.split('/');
        const day = parseInt(dateParts[0], 10);
        const month = parseInt(dateParts[1], 10);
        let year;

        if (dateParts.length === 3) {
          year = parseInt(dateParts[2], 10);
          if (year < 100) year += 2000;
        } else {
          year = new Date().getFullYear();
          const testDate = new Date(year, month - 1, day);
          const todayMidnight = new Date();
          todayMidnight.setHours(0, 0, 0, 0);
          if (testDate < todayMidnight) {
            year += 1;
          }
        }

        if (month < 1 || month > 12 || day < 1 || day > 31) continue;

        const d = new Date(year, month - 1, day);
        // Reject invalid calendar dates like 31/02
        if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
          continue;
        }

        date = this._localDateStr(d);
        dateDisplay = `${day.toString().padStart(2, '0')}/${month.toString().padStart(2, '0')}/${year}`;
      } else {
        date = this._localDateStr(new Date());
        dateDisplay = 'Hoje';
      }

      results.push({
        message,
        time,
        date,
        dateDisplay,
        priority: isUrgent ? 'urgent' : 'normal',
        raw: match[0],
        index: match.index
      });
    }
    return results;
  }

  /* ---------- Sync with Note ---------- */
  syncWithNote(noteId, text) {
    const otherNotifs = this.notifications.filter(n => n.noteId !== noteId);
    const existingForNote = this.notifications.filter(n => n.noteId === noteId);
    const parsed = this.parseFromText(text);

    // Track dismissed signatures for this note, pruning any removed from text
    const dismissedList = this._dismissedByNote[noteId] || [];
    const remainingDismissed = [...dismissedList];
    const nextDismissed = [];

    // Pool of existing notifications to reuse (preserves fired state & IDs!)
    const unusedExisting = [...existingForNote];
    const newNotifs = [];

    parsed.forEach(p => {
      const sig = this._notifSignature(p);

      // 1. Check if it was explicitly dismissed/cleared while still in text
      const dismissedIdx = remainingDismissed.indexOf(sig);
      if (dismissedIdx !== -1) {
        remainingDismissed.splice(dismissedIdx, 1);
        nextDismissed.push(sig);
        return; // Keep ignored until user edits/deletes this reminder from text
      }

      // 2. Try to reuse existing notification (preserving fired, firedAt, expired, id, code)
      //    Note: for notifications without explicit date ("Hoje"), match message+time+priority+date
      const matchIdx = unusedExisting.findIndex(ex =>
        ex.message === p.message &&
        ex.time === p.time &&
        (ex.priority || 'normal') === p.priority &&
        ex.date === p.date
      );

      if (matchIdx !== -1) {
        const existing = unusedExisting.splice(matchIdx, 1)[0];
        newNotifs.push({
          ...existing,
          dateDisplay: p.dateDisplay,
          priority: p.priority
        });
      } else {
        newNotifs.push({
          id: this._uid(),
          code: this.generateCode(),
          message: p.message,
          time: p.time,
          date: p.date,
          dateDisplay: p.dateDisplay,
          priority: p.priority || 'normal',
          noteId: noteId,
          fired: false,
          expired: false,
          createdAt: new Date().toISOString()
        });
      }
    });

    if (nextDismissed.length > 0) {
      this._dismissedByNote[noteId] = nextDismissed;
    } else {
      delete this._dismissedByNote[noteId];
    }
    this._saveDismissed();

    this.notifications = [...otherNotifs, ...newNotifs];
    this.save();
    return newNotifs;
  }

  /* ---------- Scheduling & Checking ---------- */
  startChecking() {
    this.stopChecking();
    this.checkInterval = setInterval(() => this.checkDue(), 5000);
    this.checkDue();

    if (!this._listenersBound) {
      this._listenersBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) this.checkDue();
      });
      window.addEventListener('focus', () => this.checkDue());
    }
  }

  stopChecking() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }

  checkDue() {
    // Sync latest fired keys & notifications across tabs before checking
    this._firedKeys = this._loadFiredKeys();
    const now = new Date();
    const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    const today = this._localDateStr(now);

    let changed = false;

    this.notifications.forEach(n => {
      if (n.fired) return;

      // Case 1: Scheduled for a past date -> expire & deactivate
      if (n.date < today) {
        n.expired = true;
        n.fired = true;
        n.firedAt = n.firedAt || now.toISOString();
        changed = true;
        return;
      }

      // Case 2: Exact minute match today -> fire & deactivate
      if (n.date === today && n.time === currentTime) {
        const fireKey = `${n.id}_${today}_${currentTime}`;
        if (this._firedKeys.has(fireKey)) {
          n.fired = true;
          changed = true;
          return;
        }
        this._firedKeys.add(fireKey);
        this._saveFiredKeys();
        this.fire(n);
        changed = true;
        return;
      }

      // Case 3: Earlier time today (tab was asleep/closed or user typed past hour)
      if (n.date === today && n.time < currentTime) {
        const [y, m, d] = n.date.split('-').map(Number);
        const [h, min] = n.time.split(':').map(Number);
        const schedEnd = new Date(y, m - 1, d, h, min, 59, 999);
        const created = n.createdAt ? new Date(n.createdAt) : now;
        const fireKey = `${n.id}_${today}_${n.time}`;

        if (created <= schedEnd && !this._firedKeys.has(fireKey)) {
          // Missed while tab wasn't checking -> catch-up fire once and deactivate
          this._firedKeys.add(fireKey);
          this._saveFiredKeys();
          this.fire(n);
        } else {
          // Created after that hour already passed -> deactivate as expired
          n.expired = true;
          n.fired = true;
          n.firedAt = n.firedAt || now.toISOString();
        }
        changed = true;
      }
    });

    if (changed) this.save();
  }

  fire(notification, isTest = false) {
    if (!isTest) {
      notification.fired = true;
      notification.firedAt = new Date().toISOString();
      this.save();
    }

    const isUrgent = notification.priority === 'urgent';
    console.log(`🔔 Garden: Firing ${isTest ? 'TEST ' : ''}notification ${notification.code} - ${notification.message} [${notification.priority}]`);

    // METHOD 1: Browser Notification API
    this._sendBrowserNotification(notification, isUrgent);

    // METHOD 2: In-app toast
    if (typeof showToast === 'function') {
      const prefix = isUrgent ? '🚨' : '🔔';
      showToast(
        `${prefix} ${notification.code} — ${notification.message} (${notification.time})`,
        isUrgent ? 'urgent' : 'notification',
        isUrgent ? 20000 : 10000
      );
    }

    // METHOD 3 & 5: Urgent opens loud looping alarm + overlay; Normal plays gentle double chime
    if (isUrgent) {
      this._showUrgentOverlay(notification);
      this._startUrgentAlarm();
    } else {
      this._playSound();
    }

    // METHOD 4: Title flash
    this._flashTitle(notification.message, isUrgent);
  }

  _sendBrowserNotification(notification, isUrgent = false) {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      return;
    }

    try {
      const dateLabel = notification.dateDisplay || '';
      const prefix = isUrgent ? '🚨 URGENTE' : '🌱 Garden';
      const n = new Notification(`${prefix} — ${notification.code}`, {
        body: `${notification.message}\n⏰ ${dateLabel} ${notification.time}`,
        icon: 'icons/icon.svg',
        badge: 'icons/icon.svg',
        tag: notification.id,
        renotify: isUrgent,
        requireInteraction: true,
        silent: false
      });

      const canVibrate = navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive);
      if (canVibrate) {
        if (isUrgent) {
          navigator.vibrate([500, 150, 500, 150, 500, 150, 500]);
        } else {
          navigator.vibrate([200, 100, 200]);
        }
      }

      n.onclick = () => {
        window.focus();
        n.close();
        this.dismissUrgentOverlay();
      };

      setTimeout(() => {
        try { n.close(); } catch {}
      }, isUrgent ? 60000 : 30000);

    } catch (e) {
      console.error('Notification error:', e);
    }
  }

  /* ---------- Normal Sound (soft double chime) ---------- */
  _playSound() {
    try {
      const ctx = this._getAudioContext();
      if (!ctx) return;

      [784, 1046.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        osc.type = 'sine';
        const start = ctx.currentTime + (i * 0.14);
        gain.gain.setValueAtTime(0.14, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
        osc.start(start);
        osc.stop(start + 0.36);
      });
    } catch {}
  }

  /* ---------- URGENT Sound (Loud piercing siren + rapid alarm bursts) ---------- */
  _playUrgentSoundBurst() {
    try {
      const ctx = this._getAudioContext();
      if (!ctx) return;

      // Compressor lets us drive much louder perceived volume cleanly without clipping
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-18, ctx.currentTime);
      compressor.ratio.setValueAtTime(12, ctx.currentTime);
      compressor.connect(ctx.destination);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.65, ctx.currentTime);
      master.connect(compressor);

      // Phase 1: 6 rapid high-energy dual-tone square beeps (0.0s -> 0.84s)
      const pattern = [1320, 1760, 1320, 1760, 1320, 1975];
      pattern.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const oscSub = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = freq;
        oscSub.type = 'sawtooth';
        oscSub.frequency.value = freq / 2;

        osc.connect(gain);
        oscSub.connect(gain);
        gain.connect(master);

        const start = ctx.currentTime + (i * 0.13);
        gain.gain.setValueAtTime(0.55, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + 0.11);

        osc.start(start);
        oscSub.start(start);
        osc.stop(start + 0.115);
        oscSub.stop(start + 0.115);
        this._activeUrgentNodes.push(osc, oscSub);
      });

      // Phase 2: Two-stage rising/falling siren sweep (0.85s -> 2.15s)
      for (let j = 0; j < 2; j++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        const start = ctx.currentTime + 0.85 + (j * 0.65);
        osc.frequency.setValueAtTime(650, start);
        osc.frequency.linearRampToValueAtTime(1450, start + 0.3);
        osc.frequency.linearRampToValueAtTime(650, start + 0.6);

        gain.gain.setValueAtTime(0.5, start);
        gain.gain.exponentialRampToValueAtTime(0.01, start + 0.62);

        osc.connect(gain);
        gain.connect(master);
        osc.start(start);
        osc.stop(start + 0.63);
        this._activeUrgentNodes.push(osc);
      }
    } catch {}
  }

  _startUrgentAlarm() {
    this.stopUrgentAlarm();
    this._playUrgentSoundBurst();

    let repeats = 0;
    const maxRepeats = 10; // Repeat up to ~40 seconds if user hasn't dismissed it
    this._urgentLoopTimer = setInterval(() => {
      repeats++;
      if (repeats >= maxRepeats || !document.getElementById('urgent-overlay')) {
        this.stopUrgentAlarm();
        return;
      }
      this._playUrgentSoundBurst();
    }, 3600);
  }

  stopUrgentAlarm() {
    if (this._urgentLoopTimer) {
      clearInterval(this._urgentLoopTimer);
      this._urgentLoopTimer = null;
    }
    this._activeUrgentNodes.forEach(node => {
      try { node.stop(); } catch {}
      try { node.disconnect(); } catch {}
    });
    this._activeUrgentNodes = [];
  }

  dismissUrgentOverlay() {
    this.stopUrgentAlarm();
    this._stopTitleFlash();
    const overlay = document.getElementById('urgent-overlay');
    if (overlay) {
      overlay.remove();
    }
  }

  /* ---------- URGENT Overlay ---------- */
  _showUrgentOverlay(notification) {
    this.dismissUrgentOverlay();

    const overlay = document.createElement('div');
    overlay.id = 'urgent-overlay';
    overlay.innerHTML = `
      <div class="urgent-overlay-content" role="alertdialog" aria-modal="true">
        <div class="urgent-icon">🚨</div>
        <div class="urgent-label">NOTIFICAÇÃO BARULHENTA</div>
        <div class="urgent-code">${this._escapeHtml(notification.code)}</div>
        <div class="urgent-message">${this._escapeHtml(notification.message)}</div>
        <div class="urgent-time">⏰ ${this._escapeHtml(notification.dateDisplay || 'Hoje')} · ${this._escapeHtml(notification.time)}</div>
        <button type="button" class="urgent-dismiss">🔕 Desativar Alarme</button>
      </div>
    `;

    const dismissBtn = overlay.querySelector('.urgent-dismiss');
    dismissBtn.addEventListener('click', () => this.dismissUrgentOverlay());
    overlay.addEventListener('click', e => {
      if (e.target === overlay) this.dismissUrgentOverlay();
    });

    document.body.appendChild(overlay);

    // Auto-close after 45 seconds if unattended
    setTimeout(() => {
      if (document.getElementById('urgent-overlay') === overlay) {
        this.stopUrgentAlarm();
        overlay.classList.add('urgent-fade-out');
        setTimeout(() => { try { overlay.remove(); } catch {} }, 400);
      }
    }, 45000);
  }

  _escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text || '';
    return div.innerHTML;
  }

  _stopTitleFlash() {
    if (this._titleFlashInterval) {
      clearInterval(this._titleFlashInterval);
      this._titleFlashInterval = null;
    }
    if (this._stopFlashHandler) {
      window.removeEventListener('focus', this._stopFlashHandler);
      this._stopFlashHandler = null;
    }
    if (this._originalTitle) {
      document.title = this._originalTitle;
    }
  }

  _flashTitle(message, isUrgent = false) {
    this._stopTitleFlash();
    const original = this._originalTitle || document.title;
    this._originalTitle = original;

    let count = 0;
    const maxFlash = isUrgent ? 30 : 10;
    const prefix = isUrgent ? '🚨' : '🔔';

    this._stopFlashHandler = () => this._stopTitleFlash();

    this._titleFlashInterval = setInterval(() => {
      document.title = count % 2 === 0 ? `${prefix} ${message}` : original;
      count++;
      if (count >= maxFlash) {
        this._stopTitleFlash();
      }
    }, isUrgent ? 450 : 1000);

    window.addEventListener('focus', this._stopFlashHandler);
  }

  /* ---------- Test Notification ---------- */
  sendTestNotification(type = 'normal') {
    const isUrgent = type === 'urgent';
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    const mockNotif = {
      id: 'test-' + Date.now(),
      code: '#TEST',
      message: isUrgent
        ? 'Teste de Alarme Barulhento! Clique em Desativar para parar.'
        : 'Notificação normal funcionando perfeitamente!',
      time: timeStr,
      dateDisplay: 'Agora',
      priority: isUrgent ? 'urgent' : 'normal'
    };

    // Always play sound + visual feedback inside app even if browser push isn't granted yet
    this.fire(mockNotif, true);

    if (!('Notification' in window)) {
      return { success: true, message: 'Som e alerta no app testados! (Navegador sem push nativo.)' };
    }
    if (window.location.protocol === 'file:') {
      return { success: true, message: 'Alerta no app testado! Para push do sistema, abra via HTTPS ou localhost.' };
    }
    if (Notification.permission === 'denied') {
      return { success: true, message: 'Som e alerta no app testados! (Push do sistema bloqueado no navegador.)' };
    }
    if (Notification.permission !== 'granted') {
      return { success: true, message: 'Som e alerta no app testados! Clique em "Ativar Permissão" para push fora da aba.' };
    }

    return {
      success: true,
      message: isUrgent
        ? '🚨 Alarme barulhento disparado! Clique em "Desativar Alarme" para silenciar.'
        : '🔔 Notificação normal enviada com sucesso!'
    };
  }

  /* ---------- Permission ---------- */
  async requestPermission() {
    if (!('Notification' in window)) return 'unsupported';
    if (window.location.protocol === 'file:') return 'file_protocol';
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';

    try {
      return await Notification.requestPermission();
    } catch (e) {
      console.error('Permission request error:', e);
      return 'error';
    }
  }

  getPermissionStatus() {
    if (!('Notification' in window)) return 'unsupported';
    if (window.location.protocol === 'file:') return 'file_protocol';
    return Notification.permission;
  }

  /* ---------- Queries ---------- */
  getAll() {
    return [...this.notifications].sort((a, b) => {
      if (a.fired !== b.fired) return a.fired ? 1 : -1;
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.time.localeCompare(b.time);
    });
  }

  getActive() {
    return this.notifications
      .filter(n => !n.fired)
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.time.localeCompare(b.time);
      });
  }

  getForNote(noteId) {
    return this.notifications
      .filter(n => n.noteId === noteId)
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.time.localeCompare(b.time);
      });
  }

  getActiveCount() {
    return this.notifications.filter(n => !n.fired).length;
  }

  /* ---------- Actions ---------- */
  deactivate(id) {
    const n = this.notifications.find(item => item.id === id);
    if (!n) return;
    n.fired = true;
    n.firedAt = n.firedAt || new Date().toISOString();
    this.save();
  }

  remove(id) {
    const target = this.notifications.find(n => n.id === id);
    if (target && target.noteId) {
      const sig = this._notifSignature(target);
      if (!this._dismissedByNote[target.noteId]) {
        this._dismissedByNote[target.noteId] = [];
      }
      this._dismissedByNote[target.noteId].push(sig);
      this._saveDismissed();
    }
    this.notifications = this.notifications.filter(n => n.id !== id);
    this.save();
  }

  clearFired() {
    this.notifications.filter(n => n.fired).forEach(n => {
      if (n.noteId) {
        const sig = this._notifSignature(n);
        if (!this._dismissedByNote[n.noteId]) {
          this._dismissedByNote[n.noteId] = [];
        }
        this._dismissedByNote[n.noteId].push(sig);
      }
    });
    this._saveDismissed();
    this.notifications = this.notifications.filter(n => !n.fired);
    this.save();
  }

  clearAll() {
    this.notifications = [];
    this._dismissedByNote = {};
    this._saveDismissed();
    this.save();
  }

  removeForNote(noteId) {
    delete this._dismissedByNote[noteId];
    this._saveDismissed();
    this.notifications = this.notifications.filter(n => n.noteId !== noteId);
    this.save();
  }

  /* ---------- Export / Import ---------- */
  exportData() {
    return this.notifications;
  }

  importData(data) {
    if (Array.isArray(data)) {
      this.notifications = data;
      this.save();
    }
  }

  /* ---------- Helpers ---------- */
  _uid() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
  }
}

window.NotificationManager = NotificationManager;
