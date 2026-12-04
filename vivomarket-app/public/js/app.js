/* ==========================================================================
   VivoMarket - Core App, State, Auth & Navigation (app.js)
   Agente 3: Especialista en E-Commerce, Carrito, Panel de Vendedor e Integración
   ========================================================================== */

(function () {
  'use strict';

  const TOKEN_KEY = 'vivomarket_token';

  // Estado global compartido entre LiveModule y CommerceModule
  window.AppState = {
    streams: [],
    reels: [],
    products: [],
    posts: [],
    orders: [],
    currentUser: null,
    activeStreamId: null,
    activeReelId: null,
    isBroadcasting: false,
    localMediaStream: null,
    cart: [],
    activeTab: 'feed',
    searchQuery: '',
    selectedCategory: 'Todos'
  };

  let authModalUsesHidden = false;

  /* ------------------------------------------------------------------------
     Utilidades globales: Formato de moneda y Notificaciones Toast
     ------------------------------------------------------------------------ */

  window.formatPrice = function formatPrice(amount) {
    const numeric = Number(amount);
    const safeValue = Number.isFinite(numeric) ? numeric : 0;
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(safeValue);
    } catch (_) {
      return '$' + safeValue.toFixed(2);
    }
  };

  window.showToast = function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) {
      console.log(`[Toast:${type}] ${message}`);
      return;
    }

    const icons = {
      success: '✅',
      error: '❌',
      warning: '⚠️',
      info: 'ℹ️'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', 'status');
    toast.innerHTML = `
      <span class="toast-icon">${icons[type] || icons.info}</span>
      <span class="toast-message">${escapeHtml(String(message || ''))}</span>
    `;

    toast.addEventListener('click', () => removeToast(toast));
    container.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    setTimeout(() => removeToast(toast), 3800);
  };

  function removeToast(toast) {
    if (!toast || !toast.parentNode) return;
    toast.classList.remove('show');
    toast.classList.add('hide');
    setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 260);
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ------------------------------------------------------------------------
     Helper de API con autenticación automática (Bearer Token)
     ------------------------------------------------------------------------ */

  window.getAuthToken = function getAuthToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch (_) {
      return '';
    }
  };

  window.setAuthToken = function setAuthToken(token) {
    try {
      if (token) {
        localStorage.setItem(TOKEN_KEY, token);
      } else {
        localStorage.removeItem(TOKEN_KEY);
      }
    } catch (_) {
      // Ignorar si localStorage no está disponible
    }
  };

  window.apiFetch = async function apiFetch(url, options = {}) {
    const { skipAuthPrompt = false, headers: customHeaders = {}, ...restOptions } = options;
    const headers = { ...customHeaders };

    const isFormData = typeof FormData !== 'undefined' && restOptions.body instanceof FormData;
    if (!isFormData && !headers['Content-Type'] && !headers['content-type']) {
      headers['Content-Type'] = 'application/json';
    }

    const token = window.getAuthToken();
    if (token && !headers.Authorization && !headers.authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      ...restOptions,
      headers
    });

    if (response.status === 401 && !skipAuthPrompt) {
      window.showToast('Inicia sesión para continuar', 'warning');
      window.openAuthModal('login');
    }

    return response;
  };

  /* ------------------------------------------------------------------------
     Navegación por pestañas y renderizado global
     ------------------------------------------------------------------------ */

  window.switchTab = function switchTab(tabName) {
    const validTabs = ['feed', 'reels', 'live', 'marketplace', 'studio', 'orders'];
    const target = validTabs.includes(tabName) ? tabName : 'feed';
    window.AppState.activeTab = target;

    const buttons = document.querySelectorAll('[data-tab]');
    buttons.forEach((btn) => {
      const isMatch = btn.getAttribute('data-tab') === target;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });

    validTabs.forEach((name) => {
      const panel = document.getElementById(`tab-${name}`);
      if (!panel) return;
      const isMatch = name === target;
      panel.classList.toggle('active', isMatch);
      if (isMatch) {
        panel.classList.remove('hidden');
        panel.removeAttribute('hidden');
      }
    });

    // Refrescar la vista específica al cambiar de pestaña
    if (target === 'marketplace') {
      window.CommerceModule?.renderMarketplace?.();
    } else if (target === 'studio') {
      window.CommerceModule?.renderStudio?.();
    } else if (target === 'orders') {
      window.CommerceModule?.renderOrders?.();
    } else if (target === 'live') {
      window.LiveModule?.renderStreams?.();
      window.LiveModule?.renderActiveStream?.();
    } else if (target === 'reels') {
      window.LiveModule?.renderReels?.();
    } else if (target === 'feed') {
      window.LiveModule?.renderFeed?.();
    }
  };

  window.refreshAllViews = function refreshAllViews() {
    window.updateAuthBar?.();

    const cm = window.CommerceModule;
    if (cm) {
      cm.populateProductSelects?.();
      cm.renderMarketplace?.();
      cm.renderStudio?.();
      cm.renderOrders?.();
      cm.renderCart?.();
    }

    const lm = window.LiveModule;
    if (lm) {
      if (typeof lm.renderAll === 'function') {
        lm.renderAll();
      } else {
        lm.renderFeed?.();
        lm.renderStreams?.();
        lm.renderActiveStream?.();
      }
      lm.renderReels?.();
    }
  };

  window.syncStateFromServer = async function syncStateFromServer() {
    try {
      const res = await window.apiFetch('/api/state', { skipAuthPrompt: true });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      window.AppState.streams = Array.isArray(data.streams) ? data.streams : [];
      window.AppState.reels = Array.isArray(data.reels) ? data.reels : [];
      window.AppState.products = Array.isArray(data.products) ? data.products : [];
      window.AppState.posts = Array.isArray(data.posts) ? data.posts : [];
      window.AppState.orders = Array.isArray(data.orders) ? data.orders : [];

      if (data.currentUser !== undefined) {
        window.AppState.currentUser = data.currentUser;
      }

      // Si hay token guardado pero /api/state no devolvió currentUser, consultamos /api/auth/me
      const token = window.getAuthToken();
      if (token && !window.AppState.currentUser) {
        try {
          const meRes = await window.apiFetch('/api/auth/me', { skipAuthPrompt: true });
          if (meRes.ok) {
            const meData = await meRes.json();
            window.AppState.currentUser = meData.user || meData.currentUser || meData;
          } else if (meRes.status === 401) {
            window.setAuthToken('');
            window.AppState.currentUser = null;
          }
        } catch (_) {
          // Ignorar fallo silencioso en /api/auth/me
        }
      }

      // Seleccionar primera transmisión activa si aún no hay una válida
      const currentExists = window.AppState.streams.some(
        (s) => String(s.id) === String(window.AppState.activeStreamId)
      );
      if (!currentExists) {
        const liveStream =
          window.AppState.streams.find((s) => s.isLive === true || s.status === 'live') ||
          window.AppState.streams[0] ||
          null;
        window.AppState.activeStreamId = liveStream ? liveStream.id : null;
      }

      return data;
    } catch (err) {
      console.error('Error sincronizando estado inicial:', err);
      window.showToast('No se pudo conectar con el servidor de VivoMarket', 'error');
      return null;
    }
  };

  /* ------------------------------------------------------------------------
     Autenticación: Barra superior (#auth-bar) y Modal (#auth-modal)
     ------------------------------------------------------------------------ */

  window.updateAuthBar = function updateAuthBar() {
    const user = window.AppState.currentUser;
    const btnOpenAuth = document.getElementById('btn-open-auth');
    const userBadge = document.getElementById('user-badge');
    const userBadgeName = document.getElementById('user-badge-name');
    const userBadgeRole = document.getElementById('user-badge-role');
    const btnLogout = document.getElementById('btn-logout');
    const sidebarName = document.getElementById('current-user-name');
    const sidebarAvatar = document.getElementById('current-user-avatar');

    if (user) {
      const displayName = user.name || user.username || user.email || 'Usuario';
      const roleLabel = user.role || 'comprador';
      const avatarText =
        user.avatar ||
        displayName
          .split(/\s+/)
          .slice(0, 2)
          .map((p) => p[0]?.toUpperCase() || '')
          .join('') ||
        'VM';

      if (btnOpenAuth) {
        btnOpenAuth.classList.add('hidden');
        btnOpenAuth.style.display = 'none';
      }
      if (userBadge) {
        if (userBadgeName) {
          userBadgeName.textContent = displayName;
        } else {
          userBadge.textContent = `${avatarText} ${displayName}`;
        }
        if (userBadgeRole) {
          userBadgeRole.textContent = roleLabel;
        }
        userBadge.title = user.email || displayName;
        userBadge.classList.remove('hidden');
        userBadge.style.display = '';
      }
      if (btnLogout) {
        btnLogout.classList.remove('hidden');
        btnLogout.style.display = '';
      }
      if (sidebarName) sidebarName.textContent = displayName;
      if (sidebarAvatar) sidebarAvatar.textContent = avatarText;
    } else {
      if (btnOpenAuth) {
        btnOpenAuth.classList.remove('hidden');
        btnOpenAuth.style.display = '';
      }
      if (userBadge) {
        userBadge.classList.add('hidden');
        userBadge.style.display = 'none';
      }
      if (btnLogout) {
        btnLogout.classList.add('hidden');
        btnLogout.style.display = 'none';
      }
      if (sidebarName) sidebarName.textContent = 'Invitado VivoMarket';
      if (sidebarAvatar) sidebarAvatar.textContent = 'VM';
    }
  };

  window.openAuthModal = function openAuthModal(mode = 'login') {
    const modal = document.getElementById('auth-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.removeAttribute('hidden');
    modal.classList.add('open', 'active');
    modal.setAttribute('aria-hidden', 'false');
    setAuthModalMode(mode);
  };

  window.closeAuthModal = function closeAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (!modal) return;
    modal.classList.remove('open', 'active');
    if (authModalUsesHidden) {
      modal.classList.add('hidden');
    }
    modal.setAttribute('aria-hidden', 'true');
  };

  function setAuthModalMode(mode) {
    const targetMode = mode === 'register' ? 'register' : 'login';
    const modal = document.getElementById('auth-modal');
    if (!modal) return;

    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');

    if (loginForm) {
      const showLogin = targetMode === 'login';
      loginForm.classList.toggle('hidden', !showLogin);
      loginForm.classList.toggle('active', showLogin);
      loginForm.style.display = showLogin ? '' : 'none';
    }
    if (registerForm) {
      const showRegister = targetMode === 'register';
      registerForm.classList.toggle('hidden', !showRegister);
      registerForm.classList.toggle('active', showRegister);
      registerForm.style.display = showRegister ? '' : 'none';
    }

    const tabButtons = modal.querySelectorAll('[data-auth-tab], [data-auth-mode]');
    tabButtons.forEach((btn) => {
      const btnMode = btn.getAttribute('data-auth-tab') || btn.getAttribute('data-auth-mode');
      const isMatch = btnMode === targetMode;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });
  }

  function setupAuthUI() {
    const modal = document.getElementById('auth-modal');
    if (modal) {
      authModalUsesHidden = modal.classList.contains('hidden');

      // Cambiar entre pestañas Login / Registro
      modal.addEventListener('click', (e) => {
        const tabBtn = e.target.closest('[data-auth-tab], [data-auth-mode]');
        if (tabBtn) {
          e.preventDefault();
          const mode = tabBtn.getAttribute('data-auth-tab') || tabBtn.getAttribute('data-auth-mode');
          setAuthModalMode(mode);
          return;
        }

        const closeBtn = e.target.closest(
          '#btn-close-auth, [data-close-auth], [data-close-modal], .modal-close'
        );
        if (closeBtn || e.target === modal) {
          e.preventDefault();
          window.closeAuthModal();
        }
      });
    }

    const btnOpenAuth = document.getElementById('btn-open-auth');
    if (btnOpenAuth) {
      btnOpenAuth.addEventListener('click', () => window.openAuthModal('login'));
    }

    const btnLogout = document.getElementById('btn-logout');
    if (btnLogout) {
      btnLogout.addEventListener('click', handleLogout);
    }

    const loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', handleLoginSubmit);
    }

    const registerForm = document.getElementById('register-form');
    if (registerForm) {
      registerForm.addEventListener('submit', handleRegisterSubmit);
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const authModal = document.getElementById('auth-modal');
        if (authModal && (authModal.classList.contains('open') || authModal.classList.contains('active'))) {
          window.closeAuthModal();
        }
      }
    });

    window.updateAuthBar();
  }

  function readInputValue(form, selectors) {
    for (const sel of selectors) {
      const el = form.querySelector(sel);
      if (el && typeof el.value === 'string') {
        return el.value.trim();
      }
    }
    return '';
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const email = readInputValue(form, ['#login-email', 'input[name="email"]', 'input[type="email"]']);
    const password = readInputValue(form, ['#login-password', 'input[name="password"]', 'input[type="password"]']);

    if (!email || !password) {
      window.showToast('Ingresa tu correo y contraseña', 'warning');
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await window.apiFetch('/api/auth/login', {
        method: 'POST',
        skipAuthPrompt: true,
        body: JSON.stringify({ email, password })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        window.showToast(data.error || data.message || 'Credenciales inválidas', 'error');
        return;
      }

      if (data.token) {
        window.setAuthToken(data.token);
      }
      window.AppState.currentUser = data.user || data.currentUser || { email, name: email.split('@')[0] };

      form.reset();
      window.closeAuthModal();
      window.updateAuthBar();
      await window.syncStateFromServer();
      window.refreshAllViews();
      window.showToast(`¡Bienvenido, ${window.AppState.currentUser.name || email}!`, 'success');
    } catch (err) {
      console.error('Error en login:', err);
      window.showToast('Error al iniciar sesión', 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = readInputValue(form, ['#register-name', 'input[name="name"]', 'input[type="text"]']);
    const email = readInputValue(form, ['#register-email', 'input[name="email"]', 'input[type="email"]']);
    const password = readInputValue(form, ['#register-password', 'input[name="password"]', 'input[type="password"]']);
    const role = readInputValue(form, ['#register-role', 'select[name="role"]', 'input[name="role"]']);

    if (!name || !email || !password) {
      window.showToast('Completa nombre, correo y contraseña', 'warning');
      return;
    }

    if (password.length < 6) {
      window.showToast('La contraseña debe tener al menos 6 caracteres', 'warning');
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const payload = { name, email, password };
      if (role) payload.role = role;

      const res = await window.apiFetch('/api/auth/register', {
        method: 'POST',
        skipAuthPrompt: true,
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        window.showToast(data.error || data.message || 'No se pudo completar el registro', 'error');
        return;
      }

      if (data.token) {
        window.setAuthToken(data.token);
      }
      window.AppState.currentUser = data.user || data.currentUser || { name, email };

      form.reset();
      window.closeAuthModal();
      window.updateAuthBar();
      await window.syncStateFromServer();
      window.refreshAllViews();
      window.showToast(`¡Cuenta creada! Hola, ${window.AppState.currentUser.name || name}`, 'success');
    } catch (err) {
      console.error('Error en registro:', err);
      window.showToast('Error al registrar usuario', 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function handleLogout() {
    try {
      await window.apiFetch('/api/auth/logout', {
        method: 'POST',
        skipAuthPrompt: true
      });
    } catch (_) {
      // Continuar con limpieza local aunque falle la red
    }

    window.setAuthToken('');
    window.AppState.currentUser = null;
    window.updateAuthBar();
    window.refreshAllViews();
    window.showToast('Sesión cerrada correctamente', 'info');
  }

  /* ------------------------------------------------------------------------
     Listeners de navegación y búsqueda global
     ------------------------------------------------------------------------ */

  function setupNavigationAndSearch() {
    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const tabName = btn.getAttribute('data-tab');
        if (tabName) window.switchTab(tabName);
      });
    });

    const searchInput = document.getElementById('global-search');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        window.AppState.searchQuery = (e.target.value || '').trim();
        window.CommerceModule?.renderMarketplace?.();
        window.LiveModule?.renderFeed?.();
        window.LiveModule?.renderStreams?.();
        window.LiveModule?.renderReels?.();
      });
    }
  }

  /* ------------------------------------------------------------------------
     Invitar / Compartir Universal (En Vivo y Videos Cortos / Reels)
     ------------------------------------------------------------------------ */

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.style.position = 'fixed';
    temp.style.opacity = '0';
    document.body.appendChild(temp);
    temp.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(temp);
    return ok;
  }

  window.shareItem = async function shareItem({ type = 'live', id, title } = {}) {
    const modal = document.getElementById('share-modal');
    if (!modal) return;

    const modalTitle = document.getElementById('share-title');
    const directInput = document.getElementById('share-direct-url');
    const lanInput = document.getElementById('share-lan-url');
    const lanGroup = document.getElementById('share-lan-group');
    const waBtn = document.getElementById('btn-share-whatsapp');

    const normalizedType = type === 'reel' ? 'reel' : 'live';
    const paramKey = normalizedType === 'reel' ? 'reel' : 'live';
    const query = id ? `?${paramKey}=${encodeURIComponent(id)}` : '';
    const directUrl = `${window.location.origin}/${query}`;

    if (modalTitle) {
      modalTitle.textContent =
        normalizedType === 'reel' ? '🔗 Compartir Video Corto' : '🔗 Invitar a tu En Vivo';
    }
    if (directInput) directInput.value = directUrl;

    let lanUrl = '';
    try {
      const res = await fetch('/api/network-info');
      if (res.ok) {
        const info = await res.json();
        if (info.lanUrls && info.lanUrls.length > 0) {
          lanUrl = `${info.lanUrls[0]}/${query}`;
        }
      }
    } catch (_) {}

    if (lanGroup && lanInput) {
      if (lanUrl) {
        lanInput.value = lanUrl;
        lanGroup.style.display = '';
      } else {
        lanGroup.style.display = 'none';
      }
    }

    if (waBtn) {
      const shareUrl = lanUrl || directUrl;
      const label =
        title && String(title).trim()
          ? `"${String(title).trim()}"`
          : normalizedType === 'reel'
          ? 'este video corto'
          : 'mi transmisión en vivo';
      const msg =
        normalizedType === 'reel'
          ? `¡Mira ${label} en VivoMarket Reels! Entra aquí: ${shareUrl}`
          : `¡Te invito a ver ${label} en VivoMarket! Entra aquí: ${shareUrl}`;
      waBtn.href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    }

    modal.classList.remove('hidden');
    modal.removeAttribute('hidden');
    modal.classList.add('open', 'active');
    modal.setAttribute('aria-hidden', 'false');
  };

  function setupShareLiveUI() {
    const shareBtn = document.getElementById('btn-share-stream');
    const modal = document.getElementById('share-modal');
    const directInput = document.getElementById('share-direct-url');
    const lanInput = document.getElementById('share-lan-url');
    const copyDirectBtn = document.getElementById('btn-copy-direct');
    const copyLanBtn = document.getElementById('btn-copy-lan');

    if (modal) {
      const closeShare = () => {
        modal.classList.remove('open', 'active');
        modal.classList.add('hidden');
        modal.setAttribute('aria-hidden', 'true');
      };
      modal.querySelectorAll('[data-close-modal="share-modal"]').forEach((el) => {
        el.addEventListener('click', closeShare);
      });
    }

    if (shareBtn) {
      shareBtn.addEventListener('click', () => {
        const streamId = window.AppState.activeStreamId;
        const stream = (window.AppState.streams || []).find(
          (s) => String(s.id) === String(streamId)
        );
        window.shareItem({
          type: 'live',
          id: streamId,
          title: stream?.title || ''
        });
      });
    }

    if (copyDirectBtn && directInput) {
      copyDirectBtn.addEventListener('click', async () => {
        await copyText(directInput.value);
        window.showToast('Enlace directo copiado al portapapeles', 'success');
      });
    }

    if (copyLanBtn && lanInput) {
      copyLanBtn.addEventListener('click', async () => {
        await copyText(lanInput.value);
        window.showToast('Enlace de red Wi-Fi copiado al portapapeles', 'success');
      });
    }
  }

  /* ------------------------------------------------------------------------
     Inicialización al cargar el DOM
     ------------------------------------------------------------------------ */

  document.addEventListener('DOMContentLoaded', async () => {
    setupAuthUI();
    setupNavigationAndSearch();
    setupShareLiveUI();

    // 1 y 2. Cargar estado inicial del servidor y seleccionar primera transmisión activa
    await window.syncStateFromServer();

    // 3 y 4. Inicializar módulos de E-Commerce y Social/Live
    if (window.CommerceModule && typeof window.CommerceModule.init === 'function') {
      window.CommerceModule.init();
    }
    if (window.LiveModule && typeof window.LiveModule.init === 'function') {
      window.LiveModule.init();
    }

    // 5. Detectar enlaces directos ?live=<id> o ?reel=<id> si el usuario llegó por invitación
    const params = new URLSearchParams(window.location.search);
    const invitedLiveId = params.get('live');
    const invitedReelId = params.get('reel');
    if (invitedLiveId) {
      window.AppState.activeStreamId = invitedLiveId;
      window.AppState.activeTab = 'live';
    } else if (invitedReelId) {
      window.AppState.activeReelId = invitedReelId;
      window.AppState.activeTab = 'reels';
    }

    // 6. Activar pestaña inicial y renderizar todas las vistas
    window.switchTab(window.AppState.activeTab || 'feed');
    window.refreshAllViews();
    if (invitedLiveId && window.LiveModule && typeof window.LiveModule.openStream === 'function') {
      window.LiveModule.openStream(invitedLiveId);
    } else if (invitedReelId) {
      if (window.LiveModule && typeof window.LiveModule.openReel === 'function') {
        window.LiveModule.openReel(invitedReelId);
      } else {
        const reelCard = document.querySelector(`[data-reel-id="${CSS.escape(invitedReelId)}"]`);
        if (reelCard) reelCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  });
})();
