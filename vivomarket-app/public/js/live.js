/* ==========================================================================
   VivoMarket — Social Feed, Live Streaming & Real-Time SSE Module
   Exposes window.LiveModule
   ========================================================================== */

(function () {
  'use strict';

  let eventSource = null;
  let reconnectTimer = null;
  let initialized = false;

  function getState() {
    if (!window.AppState) {
      window.AppState = {
        streams: [],
        products: [],
        posts: [],
        reels: [],
        orders: [],
        currentUser: { id: 'user-1', name: 'Usuario VivoMarket' },
        activeStreamId: null,
        isBroadcasting: false,
        localMediaStream: null
      };
    }
    if (!Array.isArray(window.AppState.reels)) {
      window.AppState.reels = [];
    }
    return window.AppState;
  }

  function notify(msg, type = 'info') {
    if (typeof window.showToast === 'function') {
      window.showToast(msg, type);
      return;
    }
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = msg;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
  }

  async function apiRequest(url, options = {}) {
    const fetcher = typeof window.apiFetch === 'function' ? window.apiFetch : fetch;
    const res = await fetcher(url, options);
    if (res && typeof res.json === 'function') {
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const error = new Error(errText || `HTTP ${res.status}`);
        error.status = res.status;
        throw error;
      }
      return res.json();
    }
    return res;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatPrice(value) {
    const num = Number(value || 0);
    return `$${num.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function formatRelativeTime(iso) {
    if (!iso) return 'Ahora mismo';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return 'Reciente';
    const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
    if (diffSec < 60) return 'Hace un momento';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Hace ${diffMin} min`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `Hace ${diffHr} h`;
    return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  }

  function getInitials(name) {
    const parts = String(name || 'VM').trim().split(/\s+/);
    return (parts[0]?.[0] || 'V').toUpperCase() + (parts[1]?.[0] || parts[0]?.[1] || 'M').toUpperCase();
  }

  function getUserName() {
    const state = getState();
    if (typeof state.currentUser === 'string') return state.currentUser;
    return state.currentUser?.name || state.currentUser?.username || 'Usuario VivoMarket';
  }

  function findProductById(productId) {
    if (!productId) return null;
    const products = getState().products || [];
    return products.find((p) => String(p.id) === String(productId)) || null;
  }

  function isStreamLive(stream) {
    if (!stream) return false;
    if (typeof stream.isLive === 'boolean') return stream.isLive;
    return stream.status !== 'ended' && stream.status !== 'offline';
  }

  function getSearchTerm() {
    const input = document.getElementById('global-search');
    return (input?.value || '').trim().toLowerCase();
  }

  function renderProductVisual(product) {
    if (product?.image && /^https?:\/\/|^\//i.test(product.image)) {
      return `<img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name || product.title || 'Producto')}" />`;
    }
    return escapeHtml(product?.emoji || product?.image || '🛍️');
  }

  function addProductToCart(productId, openCheckoutAfter = false) {
    if (window.CommerceModule && typeof window.CommerceModule.addToCart === 'function') {
      window.CommerceModule.addToCart(productId);
      if (openCheckoutAfter) {
        const checkoutBtn = document.getElementById('btn-checkout');
        if (checkoutBtn) {
          checkoutBtn.click();
        } else {
          const cartBtn = document.getElementById('btn-open-cart');
          if (cartBtn) cartBtn.click();
        }
      }
    } else {
      notify('El módulo de carrito aún está cargando.', 'warning');
    }
  }

  function switchToLiveTab() {
    const liveTabBtn = document.querySelector('[data-tab="live"]');
    if (liveTabBtn) {
      liveTabBtn.click();
      return;
    }
    document.querySelectorAll('.tab-panel').forEach((panel) => panel.classList.remove('active'));
    document.getElementById('tab-live')?.classList.add('active');
  }

  /* ---------- Product Selectors ---------- */
  function populateProductSelects() {
    const products = getState().products || [];
    const selectors = [
      { id: 'post-product-select', placeholder: '🏷️ Etiquetar un producto (opcional)' },
      { id: 'golive-product', placeholder: 'Sin producto fijado' },
      { id: 'reel-product', placeholder: 'Sin producto etiquetado' }
    ];

    selectors.forEach(({ id, placeholder }) => {
      const select = document.getElementById(id);
      if (!select) return;
      const previousValue = select.value;
      select.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>`;
      products.forEach((p) => {
        const option = document.createElement('option');
        option.value = p.id;
        option.textContent = `${p.name || p.title} — ${formatPrice(p.price)}`;
        select.appendChild(option);
      });
      if (previousValue && products.some((p) => String(p.id) === String(previousValue))) {
        select.value = previousValue;
      }
    });
  }

  /* ---------- Social Feed ---------- */
  function renderFeed() {
    populateProductSelects();
    const container = document.getElementById('feed-list');
    if (!container) return;

    const state = getState();
    const query = getSearchTerm();
    const posts = [...(state.posts || [])].sort((a, b) => {
      const ta = new Date(a.createdAt || 0).getTime();
      const tb = new Date(b.createdAt || 0).getTime();
      return tb - ta;
    });

    const filtered = query
      ? posts.filter((post) => {
          const product = findProductById(post.productId);
          const haystack = [
            post.author,
            post.content,
            product?.name,
            product?.title
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(query);
        })
      : posts;

    if (!filtered.length) {
      container.innerHTML = `
        <div class="card empty-state">
          <p>${query ? 'No se encontraron publicaciones para tu búsqueda.' : 'Aún no hay publicaciones. ¡Comparte la primera!'}</p>
        </div>
      `;
      return;
    }

    container.innerHTML = filtered
      .map((post) => {
        const author = post.author || post.user || 'Usuario VivoMarket';
        const product = findProductById(post.productId);
        const likes = Number(post.likes || 0);

        const productHtml = product
          ? `
            <div class="post-product-embed">
              <div class="post-product-info">
                <div class="product-thumb-emoji">${renderProductVisual(product)}</div>
                <div>
                  <div class="post-product-title">${escapeHtml(product.name || product.title)}</div>
                  <div class="post-product-price">${formatPrice(product.price)}</div>
                </div>
              </div>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                data-add-cart="${escapeHtml(product.id)}"
              >
                🛒 Agregar al carrito
              </button>
            </div>
          `
          : '';

        return `
          <article class="card post-card" data-post-id="${escapeHtml(post.id)}">
            <div class="post-header">
              <div class="avatar avatar-blue">${escapeHtml(getInitials(author))}</div>
              <div class="post-author-meta">
                <strong>${escapeHtml(author)}</strong>
                <span class="post-time">${escapeHtml(formatRelativeTime(post.createdAt))}</span>
              </div>
            </div>
            <p class="post-body">${escapeHtml(post.content || '')}</p>
            ${productHtml}
            <div class="post-actions">
              <button
                type="button"
                class="like-btn ${post.likedByMe ? 'liked' : ''}"
                data-like-post="${escapeHtml(post.id)}"
              >
                👍 Me gusta <span>(${likes})</span>
              </button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function handleCreatePost(event) {
    event.preventDefault();
    const contentEl = document.getElementById('post-content');
    const productEl = document.getElementById('post-product-select');
    const content = (contentEl?.value || '').trim();
    const productId = productEl?.value || null;

    if (!content) {
      notify('Escribe un mensaje para publicar.', 'warning');
      return;
    }

    try {
      const data = await apiRequest('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          author: getUserName(),
          content,
          productId: productId || null
        })
      });
      const created = data.post || data;

      const state = getState();
      if (!state.posts.some((p) => String(p.id) === String(created.id))) {
        state.posts.unshift(created);
      }

      if (contentEl) contentEl.value = '';
      if (productEl) productEl.value = '';
      renderFeed();
      notify('Publicación compartida en el feed.', 'success');
    } catch (err) {
      console.error(err);
      if (err?.status !== 401) {
        notify('No se pudo publicar en este momento.', 'error');
      }
    }
  }

  async function handleLikePost(postId) {
    if (!postId) return;
    try {
      const data = await apiRequest(`/api/posts/${encodeURIComponent(postId)}/like`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: getUserName() })
      });
      const updated = data.post || data;

      const state = getState();
      const idx = state.posts.findIndex((p) => String(p.id) === String(postId));
      if (idx !== -1) {
        state.posts[idx] = {
          ...state.posts[idx],
          ...updated,
          likes: updated.likes ?? (Number(state.posts[idx].likes || 0) + 1),
          likedByMe: true
        };
      }
      renderFeed();
    } catch (err) {
      console.error(err);
      if (err?.status !== 401) {
        notify('No se pudo registrar tu Me gusta.', 'error');
      }
    }
  }

  /* ---------- Live Streams & Room ---------- */
  function renderSidebarLiveList(activeStreams) {
    const list = document.getElementById('sidebar-live-list');
    const navCount = document.getElementById('nav-live-count');
    if (navCount) navCount.textContent = String(activeStreams.length);
    if (!list) return;

    if (!activeStreams.length) {
      list.innerHTML = '<p class="muted-text empty-mini">No hay transmisiones activas ahora.</p>';
      return;
    }

    list.innerHTML = activeStreams
      .map((stream) => {
        const host = stream.host || stream.sellerName || 'Vendedor';
        const viewers = Number(stream.viewers || 0);
        return `
          <button type="button" class="sidebar-live-item" data-open-stream="${escapeHtml(stream.id)}">
            <div class="avatar avatar-pink">${escapeHtml(getInitials(host))}</div>
            <div class="sidebar-live-info">
              <strong>${escapeHtml(stream.title || 'En Vivo')}</strong>
              <span>${escapeHtml(host)} · 👁️ ${viewers}</span>
            </div>
            <span class="badge-live">LIVE</span>
          </button>
        `;
      })
      .join('');
  }

  function renderPinnedProduct(stream) {
    const card = document.getElementById('pinned-product-card');
    if (!card) return;

    const pinnedId = stream?.pinnedProductId || stream?.productId;
    const product = findProductById(pinnedId) || stream?.pinnedProduct || null;

    if (!product) {
      card.classList.add('hidden');
      card.innerHTML = '';
      return;
    }

    card.classList.remove('hidden');
    card.innerHTML = `
      <div class="pinned-product-left">
        <div class="product-thumb-emoji">${renderProductVisual(product)}</div>
        <div>
          <span class="pinned-tag">📌 Producto fijado en vivo</span>
          <div class="post-product-title">${escapeHtml(product.name || product.title)}</div>
          <div class="post-product-price">${formatPrice(product.price)}</div>
        </div>
      </div>
      <div class="pinned-product-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-add-cart="${escapeHtml(product.id)}">
          + Carrito
        </button>
        <button type="button" class="btn btn-live btn-sm" data-buy-now="${escapeHtml(product.id)}">
          Comprar ahora
        </button>
      </div>
    `;
  }

  function renderChatMessages(stream) {
    const container = document.getElementById('live-chat-messages');
    if (!container) return;

    const messages = stream?.chat || stream?.messages || [];
    if (!messages.length) {
      container.innerHTML = `
        <div class="chat-msg chat-msg-system">
          ¡Bienvenido a la sala en vivo! Saluda en el chat o envía una reacción.
        </div>
      `;
      return;
    }

    container.innerHTML = messages
      .map((msg) => {
        const author = msg.user || msg.author || 'Espectador';
        const text = msg.text || msg.message || '';
        return `
          <div class="chat-msg">
            <span class="chat-msg-author">${escapeHtml(author)}:</span>
            <span>${escapeHtml(text)}</span>
          </div>
        `;
      })
      .join('');

    container.scrollTop = container.scrollHeight;
  }

  function renderLiveRoom(stream) {
    const room = document.getElementById('live-room');
    if (!room) return;

    if (!stream || !isStreamLive(stream)) {
      room.classList.add('hidden');
      return;
    }

    const state = getState();
    room.classList.remove('hidden');

    const host = stream.host || stream.sellerName || 'Vendedor VivoMarket';
    const title = stream.title || 'Transmisión en Vivo';
    const category = stream.category || 'General';
    const viewers = Number(stream.viewers || 1);

    const viewersEl = document.getElementById('live-viewers');
    const stageTitle = document.getElementById('live-stage-title');
    const stageHost = document.getElementById('live-stage-host');
    const stageAvatar = document.getElementById('live-stage-avatar');
    const stageCategory = document.getElementById('live-stage-category');
    const metaTitle = document.getElementById('live-meta-title');
    const metaHost = document.getElementById('live-meta-host');
    const endBtn = document.getElementById('btn-end-stream');
    const videoEl = document.getElementById('local-camera');
    const simBg = document.getElementById('live-simulated-bg');

    if (viewersEl) viewersEl.textContent = String(viewers);
    if (stageTitle) stageTitle.textContent = title;
    if (stageHost) stageHost.textContent = `Transmitido por ${host}`;
    if (stageAvatar) stageAvatar.textContent = getInitials(host);
    if (stageCategory) stageCategory.textContent = category;
    if (metaTitle) metaTitle.textContent = title;
    if (metaHost) metaHost.textContent = `${host} · ${category}`;

    const isOwnStream =
      Boolean(state.isBroadcasting) ||
      host.toLowerCase() === getUserName().toLowerCase() ||
      state.currentUser?.role === 'vendedor';

    if (endBtn) {
      endBtn.classList.toggle('hidden', !isOwnStream);
    }

    const showLocalCam = Boolean(
      state.isBroadcasting &&
        state.localMediaStream &&
        String(state.activeStreamId) === String(stream.id)
    );

    if (videoEl && simBg) {
      if (showLocalCam) {
        if (videoEl.srcObject !== state.localMediaStream) {
          videoEl.srcObject = state.localMediaStream;
        }
        videoEl.classList.remove('hidden');
        simBg.classList.add('hidden');
      } else {
        videoEl.classList.add('hidden');
        simBg.classList.remove('hidden');
      }
    }

    renderPinnedProduct(stream);
    renderChatMessages(stream);
  }

  function renderLiveTab() {
    populateProductSelects();
    const state = getState();
    const query = getSearchTerm();
    const activeStreams = (state.streams || []).filter(isStreamLive);

    renderSidebarLiveList(activeStreams);

    const grid = document.getElementById('live-streams-grid');
    if (!grid) return;

    const filteredStreams = query
      ? activeStreams.filter((s) =>
          `${s.title || ''} ${s.host || s.sellerName || ''} ${s.category || ''}`
            .toLowerCase()
            .includes(query)
        )
      : activeStreams;

    if (!filteredStreams.length) {
      grid.innerHTML = `
        <div class="card empty-state" style="grid-column: 1 / -1;">
          <p>${query ? 'No hay transmisiones que coincidan con tu búsqueda.' : 'No hay transmisiones activas en este momento. ¡Sé el primero en transmitir en vivo!'}</p>
        </div>
      `;
    } else {
      grid.innerHTML = filteredStreams
        .map((stream) => {
          const host = stream.host || stream.sellerName || 'Vendedor';
          const isSelected = String(state.activeStreamId) === String(stream.id);
          return `
            <article class="card stream-card ${isSelected ? 'active-stream' : ''}" data-open-stream="${escapeHtml(stream.id)}">
              <div class="stream-card-thumb">
                <div class="stream-card-top">
                  <span class="badge-live"><span class="live-dot"></span> EN VIVO</span>
                  <span class="badge-viewers">👁️ ${Number(stream.viewers || 1)}</span>
                </div>
                <span class="badge-category" style="align-self: flex-start;">${escapeHtml(stream.category || 'General')}</span>
              </div>
              <div class="stream-card-body">
                <h3 class="stream-card-title">${escapeHtml(stream.title || 'Transmisión en Vivo')}</h3>
                <div class="stream-card-host">${escapeHtml(host)}</div>
              </div>
            </article>
          `;
        })
        .join('');
    }

    let currentStream = activeStreams.find((s) => String(s.id) === String(state.activeStreamId));
    if (!currentStream && activeStreams.length > 0) {
      currentStream = activeStreams[0];
      state.activeStreamId = currentStream.id;
    } else if (!activeStreams.length) {
      state.activeStreamId = null;
    }

    renderLiveRoom(currentStream || null);
  }

  function openStream(streamId) {
    const state = getState();
    const stream = (state.streams || []).find((s) => String(s.id) === String(streamId));
    if (!stream) {
      notify('La transmisión ya no está disponible.', 'warning');
      return;
    }
    state.activeStreamId = stream.id;
    switchToLiveTab();
    renderLiveTab();
    document.getElementById('live-room')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ---------- Live Chat & Reactions ---------- */
  function spawnFloatingReaction(emoji) {
    const layer = document.getElementById('floating-reactions');
    if (!layer) return;
    const el = document.createElement('span');
    el.className = 'floating-emoji';
    el.textContent = emoji || '❤️';
    el.style.right = `${Math.floor(Math.random() * 52) + 8}px`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  async function handleSendChat(event) {
    event.preventDefault();
    const state = getState();
    const input = document.getElementById('live-chat-input');
    const text = (input?.value || '').trim();
    const streamId = state.activeStreamId;

    if (!text || !streamId) return;

    try {
      const data = await apiRequest(`/api/streams/${encodeURIComponent(streamId)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user: getUserName(),
          text,
          message: text
        })
      });
      const msg = data.message && typeof data.message === 'object' ? data.message : data.chatMessage || data;

      const stream = (state.streams || []).find((s) => String(s.id) === String(streamId));
      if (stream) {
        if (!Array.isArray(stream.chat)) stream.chat = [];
        const msgId = msg.id;
        if (!msgId || !stream.chat.some((m) => String(m.id) === String(msgId))) {
          stream.chat.push({
            id: msgId || `local-${Date.now()}`,
            user: msg.user || getUserName(),
            text: msg.text || msg.message || text,
            createdAt: msg.createdAt || new Date().toISOString()
          });
        }
        renderChatMessages(stream);
      }

      if (input) input.value = '';
    } catch (err) {
      console.error(err);
      if (err?.status !== 401) {
        notify('No se pudo enviar el comentario.', 'error');
      }
    }
  }

  async function handleSendReaction(emoji) {
    const state = getState();
    const streamId = state.activeStreamId;
    if (!streamId) return;

    spawnFloatingReaction(emoji);

    try {
      await apiRequest(`/api/streams/${encodeURIComponent(streamId)}/react`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emoji, user: getUserName() })
      });
    } catch (err) {
      console.error(err);
    }
  }

  /* ---------- Camera & Go Live ---------- */
  async function startCamera() {
    const state = getState();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      notify('Tu navegador no soporta cámara web. Usando escenario animado.', 'warning');
      return null;
    }

    try {
      stopCamera();
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false
      });
      state.localMediaStream = mediaStream;
      const videoEl = document.getElementById('local-camera');
      if (videoEl) {
        videoEl.srcObject = mediaStream;
        videoEl.classList.remove('hidden');
      }
      document.getElementById('live-simulated-bg')?.classList.add('hidden');
      return mediaStream;
    } catch (err) {
      console.warn('Camera fallback:', err);
      notify('No se pudo acceder a la cámara. Se usará el escenario animado.', 'warning');
      state.localMediaStream = null;
      return null;
    }
  }

  function stopCamera() {
    const state = getState();
    if (state.localMediaStream) {
      state.localMediaStream.getTracks().forEach((track) => track.stop());
      state.localMediaStream = null;
    }
    const videoEl = document.getElementById('local-camera');
    if (videoEl) {
      videoEl.srcObject = null;
      videoEl.classList.add('hidden');
    }
    document.getElementById('live-simulated-bg')?.classList.remove('hidden');
  }

  function openGoLiveModal() {
    populateProductSelects();
    const modal = document.getElementById('golive-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('open');
    document.getElementById('golive-title')?.focus();
  }

  function closeModalById(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('open');
  }

  async function handleStartBroadcast(event) {
    event.preventDefault();
    const titleEl = document.getElementById('golive-title');
    const categoryEl = document.getElementById('golive-category');
    const productEl = document.getElementById('golive-product');
    const useCameraEl = document.getElementById('golive-use-camera');

    const title = (titleEl?.value || '').trim();
    if (!title) {
      notify('Ingresa un título para tu transmisión.', 'warning');
      return;
    }

    const category = categoryEl?.value || 'General';
    const pinnedProductId = productEl?.value || null;
    const useCamera = Boolean(useCameraEl?.checked);

    if (useCamera) {
      await startCamera();
    } else {
      stopCamera();
    }

    try {
      const data = await apiRequest('/api/streams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          category,
          host: getUserName(),
          sellerName: getUserName(),
          pinnedProductId: pinnedProductId || null,
          productId: pinnedProductId || null
        })
      });
      const created = data.stream || data;

      const state = getState();
      if (!state.streams.some((s) => String(s.id) === String(created.id))) {
        state.streams.unshift(created);
      }
      state.activeStreamId = created.id;
      state.isBroadcasting = true;

      if (titleEl) titleEl.value = '';
      closeModalById('golive-modal');
      switchToLiveTab();
      renderLiveTab();
      notify('¡Ya estás transmitiendo en vivo!', 'success');
    } catch (err) {
      console.error(err);
      stopCamera();
      if (err?.status !== 401) {
        notify('No se pudo iniciar la transmisión.', 'error');
      }
    }
  }

  async function handleEndBroadcast() {
    const state = getState();
    const streamId = state.activeStreamId;
    if (!streamId) return;

    try {
      await apiRequest(`/api/streams/${encodeURIComponent(streamId)}/end`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });

      stopCamera();
      state.isBroadcasting = false;
      const stream = (state.streams || []).find((s) => String(s.id) === String(streamId));
      if (stream) {
        stream.status = 'ended';
        stream.isLive = false;
      }
      state.activeStreamId = null;
      renderLiveTab();
      notify('Transmisión finalizada.', 'info');
    } catch (err) {
      console.error(err);
      if (err?.status !== 401) {
        notify('No se pudo finalizar la transmisión.', 'error');
      }
    }
  }

  /* ---------- Videos Cortos (Reels) ---------- */
  function getCategoryEmoji(category) {
    const map = {
      'Tecnología': '📱',
      'Moda': '👗',
      'Hogar': '🏡',
      'Belleza': '✨',
      'Deportes': '⚽',
      'General': '🎬'
    };
    return map[category] || '🎬';
  }

  function renderReels() {
    populateProductSelects();
    const grid = document.getElementById('reels-grid');
    if (!grid) return;

    const state = getState();
    const regionFilter = document.getElementById('reels-region-filter')?.value || 'Todas';
    const query = getSearchTerm();

    const reels = [...(state.reels || [])].sort((a, b) => {
      const ta = new Date(a.createdAt || 0).getTime();
      const tb = new Date(b.createdAt || 0).getTime();
      return tb - ta;
    });

    const filtered = reels.filter((reel) => {
      const matchesRegion =
        !regionFilter ||
        regionFilter === 'Todas' ||
        String(reel.region || '').toLowerCase() === regionFilter.toLowerCase();
      if (!matchesRegion) return false;
      if (!query) return true;
      const product = findProductById(reel.productId);
      const haystack = [
        reel.title,
        reel.author,
        reel.region,
        reel.category,
        product?.name,
        product?.title
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });

    if (!filtered.length) {
      grid.innerHTML = `
        <div class="card empty-state" style="grid-column: 1 / -1;">
          <p>${query || (regionFilter && regionFilter !== 'Todas') ? 'No hay videos cortos para este filtro.' : 'Aún no hay videos cortos publicados. ¡Sube el primer Reel!'}</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = filtered
      .map((reel) => {
        const videoSrc = reel.videoDataUrl || reel.videoUrl || '';
        const product = findProductById(reel.productId);
        const author = reel.author || reel.sellerName || 'Vendedor VivoMarket';
        const region = reel.region || 'Toda la región';
        const views = Number(reel.views || 0);
        const likes = Number(reel.likes || 0);
        const emoji = reel.emoji || product?.emoji || getCategoryEmoji(reel.category);

        const mediaHtml = videoSrc
          ? `<video class="reel-video" src="${escapeHtml(videoSrc)}" controls playsinline preload="metadata"></video>`
          : `
            <div class="reel-sim-stage">
              <div class="reel-sim-emoji">${escapeHtml(emoji)}</div>
              <span class="reel-sim-label">${escapeHtml(reel.category || 'Clip Promo')}</span>
              <strong>${escapeHtml(reel.title || 'Video Corto')}</strong>
            </div>
          `;

        const productHtml = product
          ? `
            <div class="reel-product-bar">
              <div class="reel-product-info">
                <span class="reel-product-name">${escapeHtml(product.name || product.title)}</span>
                <span class="reel-product-price">${formatPrice(product.price)}</span>
              </div>
              <button type="button" class="btn btn-live btn-sm" data-buy-now="${escapeHtml(product.id)}">
                Comprar ahora
              </button>
            </div>
          `
          : '';

        return `
          <article class="card reel-card" data-reel-id="${escapeHtml(reel.id)}">
            <div class="reel-media">
              <div class="reel-overlay-top">
                <span class="reel-region-badge">📍 ${escapeHtml(region)}</span>
                <span class="reel-views-badge">👁️ ${views}</span>
              </div>
              ${mediaHtml}
            </div>
            <div class="reel-body">
              <h3 class="reel-title">${escapeHtml(reel.title || 'Video Corto')}</h3>
              <div class="reel-meta">${escapeHtml(author)} · ${escapeHtml(reel.category || 'General')}</div>
              ${productHtml}
              <div class="reel-actions">
                <button
                  type="button"
                  class="like-btn ${reel.likedByMe ? 'liked' : ''}"
                  data-like-reel="${escapeHtml(reel.id)}"
                >
                  ❤️ <span>${likes}</span>
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  data-share-reel="${escapeHtml(reel.id)}"
                  data-share-title="${escapeHtml(reel.title || 'Video Corto')}"
                >
                  🔗 Compartir
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function openReelModal() {
    populateProductSelects();
    const modal = document.getElementById('reel-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('open');
    document.getElementById('reel-title')?.focus();
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer el archivo de video'));
      reader.readAsDataURL(file);
    });
  }

  async function handleCreateReel(event) {
    event.preventDefault();
    const titleEl = document.getElementById('reel-title');
    const regionEl = document.getElementById('reel-region');
    const categoryEl = document.getElementById('reel-category');
    const productEl = document.getElementById('reel-product');
    const fileEl = document.getElementById('reel-file');

    const title = (titleEl?.value || '').trim();
    if (!title) {
      notify('Ingresa un título para tu video corto.', 'warning');
      return;
    }

    const region = regionEl?.value || 'Toda la región';
    const category = categoryEl?.value || 'General';
    const productId = productEl?.value || null;
    const file = fileEl?.files?.[0] || null;
    let videoDataUrl = null;

    if (file) {
      const maxBytes = 6 * 1024 * 1024;
      if (file.size > maxBytes) {
        notify('El video supera el límite de 6 MB. Elige un archivo más liviano.', 'warning');
        return;
      }
      try {
        videoDataUrl = await readFileAsDataUrl(file);
      } catch (err) {
        console.error(err);
        notify('No se pudo procesar el video seleccionado.', 'error');
        return;
      }
    }

    try {
      const data = await apiRequest('/api/reels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          region,
          category,
          productId: productId || null,
          videoDataUrl,
          author: getUserName(),
          emoji: getCategoryEmoji(category)
        })
      });
      const created = data.reel || data;

      const state = getState();
      if (!state.reels.some((r) => String(r.id) === String(created.id))) {
        state.reels.unshift(created);
      }

      document.getElementById('reel-form')?.reset();
      closeModalById('reel-modal');
      renderReels();
      notify('¡Video corto publicado!', 'success');
    } catch (err) {
      console.error(err);
      if (err?.status !== 401) {
        notify('No se pudo publicar el video corto.', 'error');
      }
    }
  }

  async function handleLikeReel(reelId) {
    if (!reelId) return;
    try {
      const data = await apiRequest(`/api/reels/${encodeURIComponent(reelId)}/like`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: getUserName() })
      });
      const updated = data.reel || data;

      const state = getState();
      const idx = state.reels.findIndex((r) => String(r.id) === String(reelId));
      if (idx !== -1) {
        state.reels[idx] = {
          ...state.reels[idx],
          ...updated,
          likes: updated.likes ?? (Number(state.reels[idx].likes || 0) + 1),
          likedByMe: true
        };
      }
      renderReels();
    } catch (err) {
      console.error(err);
      if (err?.status !== 401) {
        notify('No se pudo registrar tu Me gusta en el video.', 'error');
      }
    }
  }

  /* ---------- SSE Real-Time Connection ---------- */
  function updateSSEIndicator(connected) {
    const el = document.getElementById('sse-status');
    if (!el) return;
    el.classList.toggle('connected', connected);
    el.classList.toggle('disconnected', !connected);
    el.textContent = connected ? '● En tiempo real' : '● Reconectando...';
  }

  function handleSSEEvent(eventData) {
    if (!eventData || typeof eventData !== 'object') return;
    const state = getState();
    const type = eventData.type || eventData.event;
    const payload = eventData.payload || eventData.data || eventData;

    switch (type) {
      case 'stream_started':
      case 'stream:created':
      case 'stream_created': {
        const stream = payload.stream || payload;
        if (stream?.id && !state.streams.some((s) => String(s.id) === String(stream.id))) {
          state.streams.unshift(stream);
        }
        renderLiveTab();
        break;
      }

      case 'stream_ended':
      case 'stream:ended': {
        const streamId = payload.streamId || payload.id || payload.stream?.id;
        const stream = state.streams.find((s) => String(s.id) === String(streamId));
        if (stream) {
          stream.status = 'ended';
          stream.isLive = false;
        }
        if (String(state.activeStreamId) === String(streamId)) {
          if (state.isBroadcasting) {
            stopCamera();
            state.isBroadcasting = false;
          }
          state.activeStreamId = null;
        }
        renderLiveTab();
        break;
      }

      case 'chat_message':
      case 'stream:chat':
      case 'chat': {
        const streamId = payload.streamId || payload.id;
        const msg = payload.message && typeof payload.message === 'object' ? payload.message : payload;
        const stream = state.streams.find((s) => String(s.id) === String(streamId));
        if (stream) {
          if (!Array.isArray(stream.chat)) stream.chat = [];
          const exists = msg.id && stream.chat.some((m) => String(m.id) === String(msg.id));
          if (!exists) {
            stream.chat.push({
              id: msg.id || `sse-${Date.now()}`,
              user: msg.user || msg.author || 'Espectador',
              text: msg.text || msg.message || '',
              createdAt: msg.createdAt || new Date().toISOString()
            });
          }
          if (String(state.activeStreamId) === String(streamId)) {
            renderChatMessages(stream);
          }
        }
        break;
      }

      case 'reaction':
      case 'stream:reaction':
      case 'stream_reaction': {
        const streamId = payload.streamId || payload.id;
        if (!streamId || String(state.activeStreamId) === String(streamId)) {
          spawnFloatingReaction(payload.emoji || '❤️');
        }
        break;
      }

      case 'product_pinned':
      case 'stream:pin':
      case 'stream_pinned': {
        const streamId = payload.streamId || payload.stream?.id || payload.id;
        const productId = payload.productId || payload.pinnedProductId || payload.stream?.pinnedProductId;
        const stream = state.streams.find((s) => String(s.id) === String(streamId));
        if (stream) {
          stream.pinnedProductId = productId;
          if (payload.product) stream.pinnedProduct = payload.product;
          if (String(state.activeStreamId) === String(streamId)) {
            renderPinnedProduct(stream);
          }
        }
        break;
      }

      case 'post_created':
      case 'post:created': {
        const post = payload.post || payload;
        if (post?.id && !state.posts.some((p) => String(p.id) === String(post.id))) {
          state.posts.unshift(post);
          renderFeed();
        }
        break;
      }

      case 'post_liked':
      case 'post:liked': {
        const postId = payload.postId || payload.id || payload.post?.id;
        const post = state.posts.find((p) => String(p.id) === String(postId));
        if (post) {
          post.likes = payload.likes ?? payload.post?.likes ?? (Number(post.likes || 0) + 1);
          renderFeed();
        }
        break;
      }

      case 'product_created':
      case 'product:created': {
        const product = payload.product || payload;
        if (product?.id && !state.products.some((p) => String(p.id) === String(product.id))) {
          state.products.unshift(product);
          populateProductSelects();
          if (window.CommerceModule && typeof window.CommerceModule.renderMarketplace === 'function') {
            window.CommerceModule.renderMarketplace();
          }
        }
        break;
      }

      case 'reel_created':
      case 'reel:created': {
        const reel = payload.reel || payload;
        if (reel?.id && !state.reels.some((r) => String(r.id) === String(reel.id))) {
          state.reels.unshift(reel);
          renderReels();
        }
        break;
      }

      case 'reel_liked':
      case 'reel:liked': {
        const reelId = payload.reelId || payload.id || payload.reel?.id;
        const reel = state.reels.find((r) => String(r.id) === String(reelId));
        if (reel) {
          reel.likes = payload.likes ?? payload.reel?.likes ?? (Number(reel.likes || 0) + 1);
          renderReels();
        }
        break;
      }

      default:
        break;
    }
  }

  function connectSSE() {
    if (typeof window.EventSource === 'undefined') return;
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }

    try {
      eventSource = new EventSource('/api/events');

      eventSource.onopen = () => {
        updateSSEIndicator(true);
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
      };

      eventSource.onmessage = (evt) => {
        if (!evt.data) return;
        try {
          const parsed = JSON.parse(evt.data);
          handleSSEEvent(parsed);
        } catch {
          // Ignore keep-alive comments or non-JSON heartbeats
        }
      };

      const namedEvents = [
        'stream_started',
        'stream_ended',
        'chat_message',
        'reaction',
        'product_pinned',
        'post_created',
        'post_liked',
        'product_created',
        'reel_created',
        'reel_liked'
      ];

      namedEvents.forEach((eventName) => {
        eventSource.addEventListener(eventName, (evt) => {
          try {
            const parsed = JSON.parse(evt.data);
            handleSSEEvent({ type: eventName, payload: parsed });
          } catch {
            // Ignore malformed payload
          }
        });
      });

      eventSource.onerror = () => {
        updateSSEIndicator(false);
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
        if (!reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connectSSE();
          }, 3000);
        }
      };
    } catch (err) {
      console.error('SSE init failed:', err);
      updateSSEIndicator(false);
    }
  }

  /* ---------- Event Binding & Init ---------- */
  function bindEvents() {
    document.getElementById('post-form')?.addEventListener('submit', handleCreatePost);
    document.getElementById('live-chat-form')?.addEventListener('submit', handleSendChat);
    document.getElementById('btn-open-golive')?.addEventListener('click', openGoLiveModal);
    document.getElementById('golive-form')?.addEventListener('submit', handleStartBroadcast);
    document.getElementById('btn-end-stream')?.addEventListener('click', handleEndBroadcast);
    document.getElementById('btn-share-stream')?.addEventListener('click', () => {
      const state = getState();
      const stream = (state.streams || []).find((s) => String(s.id) === String(state.activeStreamId));
      if (!stream) return;
      window.shareItem?.({ type: 'stream', id: stream.id, title: stream.title || 'Transmisión en Vivo' });
    });
    document.getElementById('btn-open-reel-modal')?.addEventListener('click', openReelModal);
    document.getElementById('reel-form')?.addEventListener('submit', handleCreateReel);
    document.getElementById('reels-region-filter')?.addEventListener('change', renderReels);

    document.getElementById('global-search')?.addEventListener('input', () => {
      renderFeed();
      renderLiveTab();
      renderReels();
    });

    document.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const likeBtn = target.closest('[data-like-post]');
      if (likeBtn) {
        handleLikePost(likeBtn.getAttribute('data-like-post'));
        return;
      }

      const likeReelBtn = target.closest('[data-like-reel]');
      if (likeReelBtn) {
        handleLikeReel(likeReelBtn.getAttribute('data-like-reel'));
        return;
      }

      const shareReelBtn = target.closest('[data-share-reel]');
      if (shareReelBtn) {
        window.shareItem?.({
          type: 'reel',
          id: shareReelBtn.getAttribute('data-share-reel'),
          title: shareReelBtn.getAttribute('data-share-title') || 'Video Corto'
        });
        return;
      }

      const openStreamBtn = target.closest('[data-open-stream]');
      if (openStreamBtn) {
        openStream(openStreamBtn.getAttribute('data-open-stream'));
        return;
      }

      const reactBtn = target.closest('.react-btn[data-emoji]');
      if (reactBtn) {
        handleSendReaction(reactBtn.getAttribute('data-emoji'));
        return;
      }

      const addCartBtn = target.closest('[data-add-cart]');
      if (addCartBtn) {
        addProductToCart(addCartBtn.getAttribute('data-add-cart'), false);
        return;
      }

      const buyNowBtn = target.closest('[data-buy-now]');
      if (buyNowBtn) {
        addProductToCart(buyNowBtn.getAttribute('data-buy-now'), true);
        return;
      }

      const closeModalBtn = target.closest('[data-close-modal]');
      if (closeModalBtn) {
        closeModalById(closeModalBtn.getAttribute('data-close-modal'));
        return;
      }

      if (target.classList.contains('modal')) {
        target.classList.add('hidden');
        target.classList.remove('open');
      }
    });
  }

  function init() {
    if (initialized) {
      renderFeed();
      renderLiveTab();
      renderReels();
      return;
    }
    initialized = true;

    const userName = getUserName();
    const userNameEl = document.getElementById('current-user-name');
    const userAvatarEl = document.getElementById('current-user-avatar');
    if (userNameEl) userNameEl.textContent = userName;
    if (userAvatarEl) userAvatarEl.textContent = getInitials(userName);

    bindEvents();
    renderFeed();
    renderLiveTab();
    renderReels();
    connectSSE();
  }

  window.LiveModule = {
    init,
    renderFeed,
    renderLiveTab,
    renderReels,
    openStream,
    startCamera,
    stopCamera,
    handleSSEEvent
  };
})();
