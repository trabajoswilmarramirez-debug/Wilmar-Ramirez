/* ==========================================================================
   VivoMarket - E-Commerce, Cart, Checkout, Seller Studio & DB Validator
   Agente 3: Especialista en E-Commerce, Carrito, Panel de Vendedor e Integración
   ========================================================================== */

(function () {
  'use strict';

  const CART_STORAGE_KEY = 'vivomarket_cart';
  let cartDrawerUsesHidden = false;
  let checkoutModalUsesHidden = false;
  let lastDbValidation = null;
  let isValidatingDb = false;

  /* ------------------------------------------------------------------------
     Helpers internos
     ------------------------------------------------------------------------ */

  function apiFetch(url, options) {
    if (typeof window.apiFetch === 'function') {
      return window.apiFetch(url, options);
    }
    return fetch(url, options);
  }

  function formatPrice(amount) {
    if (typeof window.formatPrice === 'function') {
      return window.formatPrice(amount);
    }
    const n = Number(amount);
    return '$' + (Number.isFinite(n) ? n : 0).toFixed(2);
  }

  function showToast(msg, type = 'info') {
    if (typeof window.showToast === 'function') {
      window.showToast(msg, type);
    } else {
      console.log(`[${type}] ${msg}`);
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getProducts() {
    return Array.isArray(window.AppState?.products) ? window.AppState.products : [];
  }

  function getStreams() {
    return Array.isArray(window.AppState?.streams) ? window.AppState.streams : [];
  }

  function getOrders() {
    return Array.isArray(window.AppState?.orders) ? window.AppState.orders : [];
  }

  function getReels() {
    return Array.isArray(window.AppState?.reels) ? window.AppState.reels : [];
  }

  function getProductEmoji(product) {
    return (product && (product.imageEmoji || product.emoji || product.icon)) || '🛍️';
  }

  function findProduct(productId) {
    return getProducts().find((p) => String(p.id) === String(productId)) || null;
  }

  function getActiveStream() {
    const streams = getStreams();
    if (window.AppState?.activeStreamId != null) {
      const match = streams.find((s) => String(s.id) === String(window.AppState.activeStreamId));
      if (match) return match;
    }
    return streams.find((s) => s.isLive === true || s.status === 'live') || streams[0] || null;
  }

  /* ------------------------------------------------------------------------
     Persistencia del Carrito en localStorage
     ------------------------------------------------------------------------ */

  function loadCartFromStorage() {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        window.AppState.cart = parsed
          .filter((item) => item && item.productId != null && Number(item.quantity) > 0)
          .map((item) => ({
            productId: item.productId,
            quantity: Math.max(1, Math.floor(Number(item.quantity)))
          }));
      } else {
        window.AppState.cart = [];
      }
    } catch (_) {
      window.AppState.cart = [];
    }
  }

  function saveCartToStorage() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(window.AppState.cart || []));
    } catch (_) {
      // Ignorar si localStorage está restringido
    }
  }

  function getCartTotalInfo() {
    const cart = Array.isArray(window.AppState?.cart) ? window.AppState.cart : [];
    let totalItems = 0;
    let totalAmount = 0;
    const detailed = [];

    cart.forEach((entry) => {
      const product = findProduct(entry.productId);
      if (!product) return;
      const qty = Math.max(1, Number(entry.quantity) || 1);
      const unitPrice = Number(product.price) || 0;
      const subtotal = unitPrice * qty;
      totalItems += qty;
      totalAmount += subtotal;
      detailed.push({ product, quantity: qty, unitPrice, subtotal });
    });

    return { totalItems, totalAmount, detailed };
  }

  /* ------------------------------------------------------------------------
     Drawer del Carrito y Modal de Checkout
     ------------------------------------------------------------------------ */

  function openCartDrawer() {
    const drawer = document.getElementById('cart-drawer');
    if (!drawer) return;
    renderCart();
    drawer.classList.remove('hidden');
    drawer.removeAttribute('hidden');
    drawer.classList.add('open', 'active');
    drawer.setAttribute('aria-hidden', 'false');
  }

  function closeCartDrawer() {
    const drawer = document.getElementById('cart-drawer');
    if (!drawer) return;
    drawer.classList.remove('open', 'active');
    if (cartDrawerUsesHidden) {
      drawer.classList.add('hidden');
    }
    drawer.setAttribute('aria-hidden', 'true');
  }

  function openCheckoutModal() {
    const { detailed, totalAmount } = getCartTotalInfo();
    if (detailed.length === 0) {
      showToast('Tu carrito está vacío', 'warning');
      return;
    }

    const modal = document.getElementById('checkout-modal');
    if (!modal) return;

    renderCheckoutSummary(detailed, totalAmount);

    // Pre-llenar nombre si hay usuario autenticado
    const nameInput = document.getElementById('checkout-name');
    if (nameInput && !nameInput.value && window.AppState?.currentUser?.name) {
      nameInput.value = window.AppState.currentUser.name;
    }

    modal.classList.remove('hidden');
    modal.removeAttribute('hidden');
    modal.classList.add('open', 'active');
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeCheckoutModal() {
    const modal = document.getElementById('checkout-modal');
    if (!modal) return;
    modal.classList.remove('open', 'active');
    if (checkoutModalUsesHidden) {
      modal.classList.add('hidden');
    }
    modal.setAttribute('aria-hidden', 'true');
  }

  function renderCheckoutSummary(detailed, totalAmount) {
    const summaryEl = document.getElementById('checkout-summary');
    if (!summaryEl) return;

    const rowsHtml = detailed
      .map(
        ({ product, quantity, subtotal }) => `
        <div class="checkout-summary-row" style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(128,128,128,0.15);">
          <span>${escapeHtml(getProductEmoji(product))} ${escapeHtml(product.name)} <strong>×${quantity}</strong></span>
          <span>${formatPrice(subtotal)}</span>
        </div>
      `
      )
      .join('');

    summaryEl.innerHTML = `
      <div class="checkout-summary-items">${rowsHtml}</div>
      <div class="checkout-summary-total" style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;font-weight:700;font-size:1.05rem;">
        <span>Total a pagar</span>
        <span>${formatPrice(totalAmount)}</span>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     Acciones del Carrito: Agregar, Comprar ya, Actualizar cantidad, Eliminar
     ------------------------------------------------------------------------ */

  function addToCart(productId, quantity = 1) {
    const product = findProduct(productId);
    if (!product) {
      showToast('Producto no encontrado', 'error');
      return false;
    }

    const stock = Number(product.stock ?? 0);
    if (stock <= 0) {
      showToast(`"${product.name}" está agotado`, 'warning');
      return false;
    }

    const cart = window.AppState.cart;
    const existing = cart.find((item) => String(item.productId) === String(product.id));
    const currentQty = existing ? existing.quantity : 0;
    const nextQty = currentQty + Math.max(1, Number(quantity) || 1);

    if (nextQty > stock) {
      showToast(`Solo hay ${stock} unidad(es) disponibles de "${product.name}"`, 'warning');
      return false;
    }

    if (existing) {
      existing.quantity = nextQty;
    } else {
      cart.push({ productId: product.id, quantity: nextQty });
    }

    saveCartToStorage();
    renderCart();
    showToast(`Agregado al carrito: ${getProductEmoji(product)} ${product.name}`, 'success');
    return true;
  }

  function updateCartQuantity(productId, delta) {
    const cart = window.AppState.cart;
    const idx = cart.findIndex((item) => String(item.productId) === String(productId));
    if (idx === -1) return;

    const product = findProduct(productId);
    const stock = product ? Number(product.stock ?? 0) : 99;
    const nextQty = cart[idx].quantity + delta;

    if (nextQty <= 0) {
      cart.splice(idx, 1);
    } else if (nextQty > stock) {
      showToast(`Stock máximo alcanzado (${stock})`, 'warning');
      return;
    } else {
      cart[idx].quantity = nextQty;
    }

    saveCartToStorage();
    renderCart();
  }

  function removeFromCart(productId) {
    window.AppState.cart = window.AppState.cart.filter(
      (item) => String(item.productId) !== String(productId)
    );
    saveCartToStorage();
    renderCart();
  }

  function buyNow(productId) {
    const product = findProduct(productId);
    if (!product) {
      showToast('Producto no encontrado', 'error');
      return;
    }

    const stock = Number(product.stock ?? 0);
    if (stock <= 0) {
      showToast(`"${product.name}" está agotado`, 'warning');
      return;
    }

    const alreadyInCart = window.AppState.cart.some(
      (item) => String(item.productId) === String(product.id)
    );
    if (!alreadyInCart) {
      const added = addToCart(product.id, 1);
      if (!added) return;
    }
    openCheckoutModal();
  }

  function renderCart() {
    const { totalItems, totalAmount, detailed } = getCartTotalInfo();

    const countEl = document.getElementById('cart-count');
    if (countEl) {
      countEl.textContent = String(totalItems);
      countEl.classList.toggle('empty', totalItems === 0);
    }

    const totalEl = document.getElementById('cart-total');
    if (totalEl) {
      totalEl.textContent = formatPrice(totalAmount);
    }

    const checkoutBtn = document.getElementById('btn-checkout');
    if (checkoutBtn) {
      checkoutBtn.disabled = detailed.length === 0;
    }

    const itemsContainer = document.getElementById('cart-items');
    if (!itemsContainer) return;

    if (detailed.length === 0) {
      itemsContainer.innerHTML = `
        <div class="empty-state cart-empty" style="text-align:center;padding:32px 16px;opacity:0.75;">
          <div style="font-size:2.4rem;margin-bottom:8px;">🛒</div>
          <p style="margin:0 0 6px;font-weight:600;">Tu carrito está vacío</p>
          <p style="margin:0;font-size:0.88rem;">Explora el Marketplace o compra directo desde un En Vivo.</p>
        </div>
      `;
      return;
    }

    itemsContainer.innerHTML = detailed
      .map(
        ({ product, quantity, unitPrice, subtotal }) => `
        <div class="cart-item" data-product-id="${escapeHtml(product.id)}" style="display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid rgba(128,128,128,0.16);">
          <div class="cart-item-icon" style="font-size:1.9rem;width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:rgba(24,119,242,0.08);flex-shrink:0;">
            ${escapeHtml(getProductEmoji(product))}
          </div>
          <div class="cart-item-info" style="flex:1;min-width:0;">
            <div class="cart-item-name" style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(product.name)}</div>
            <div class="cart-item-price" style="font-size:0.85rem;opacity:0.8;">${formatPrice(unitPrice)} c/u · <strong>${formatPrice(subtotal)}</strong></div>
            <div class="cart-item-controls" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
              <button type="button" class="btn-qty" data-cart-action="dec" data-product-id="${escapeHtml(product.id)}" aria-label="Disminuir cantidad">−</button>
              <span class="cart-qty-value" style="min-width:22px;text-align:center;font-weight:600;">${quantity}</span>
              <button type="button" class="btn-qty" data-cart-action="inc" data-product-id="${escapeHtml(product.id)}" aria-label="Aumentar cantidad">+</button>
              <button type="button" class="btn-remove-cart" data-cart-action="remove" data-product-id="${escapeHtml(product.id)}" title="Eliminar" style="margin-left:auto;background:none;border:none;cursor:pointer;font-size:1rem;">🗑️</button>
            </div>
          </div>
        </div>
      `
      )
      .join('');
  }

  /* ------------------------------------------------------------------------
     Confirmación de Pedido (POST /api/orders)
     ------------------------------------------------------------------------ */

  async function handleCheckoutSubmit(e) {
    e.preventDefault();
    const { detailed, totalAmount } = getCartTotalInfo();
    if (detailed.length === 0) {
      showToast('No hay productos en el carrito', 'warning');
      return;
    }

    const nameEl = document.getElementById('checkout-name');
    const addressEl = document.getElementById('checkout-address');
    const paymentEl = document.getElementById('checkout-payment');

    const customerName = (nameEl?.value || '').trim();
    const address = (addressEl?.value || '').trim();
    const paymentMethod = (paymentEl?.value || 'Tarjeta de crédito').trim();

    if (!customerName || !address) {
      showToast('Completa tu nombre y dirección de envío', 'warning');
      return;
    }

    const form = e.currentTarget;
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const payload = {
        buyerName: customerName,
        customerName,
        name: customerName,
        address,
        paymentMethod,
        payment: paymentMethod,
        items: detailed.map(({ product, quantity, unitPrice }) => ({
          productId: product.id,
          name: product.name,
          price: unitPrice,
          quantity
        })),
        total: totalAmount
      };

      const res = await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      if (res.status === 401) return;

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || data.message || 'No se pudo procesar el pedido', 'error');
        return;
      }

      // Vaciar carrito y actualizar estado local
      window.AppState.cart = [];
      saveCartToStorage();

      const createdOrder = data.order || data;
      if (createdOrder && createdOrder.id) {
        window.AppState.orders.unshift(createdOrder);
      }

      if (Array.isArray(data.products)) {
        window.AppState.products = data.products;
      } else {
        // Actualizar stock localmente de inmediato
        detailed.forEach(({ product, quantity }) => {
          product.stock = Math.max(0, Number(product.stock || 0) - quantity);
        });
      }

      form.reset();
      closeCheckoutModal();
      closeCartDrawer();

      // Sincronizar con servidor para garantizar consistencia total
      if (typeof window.syncStateFromServer === 'function') {
        await window.syncStateFromServer();
      }

      window.refreshAllViews?.();
      showToast(
        `¡Pedido confirmado! Total: ${formatPrice(createdOrder?.total ?? totalAmount)}`,
        'success'
      );
    } catch (err) {
      console.error('Error al confirmar pedido:', err);
      showToast('Error de red al confirmar el pedido', 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------------
     Marketplace (#marketplace-filters y #marketplace-grid)
     ------------------------------------------------------------------------ */

  function renderMarketplace() {
    const products = getProducts();
    const filtersEl = document.getElementById('marketplace-filters');
    const gridEl = document.getElementById('marketplace-grid');

    const categories = [
      'Todos',
      ...Array.from(new Set(products.map((p) => p.category || 'General').filter(Boolean)))
    ];

    if (!categories.includes(window.AppState.selectedCategory)) {
      window.AppState.selectedCategory = 'Todos';
    }

    if (filtersEl) {
      filtersEl.innerHTML = categories
        .map((cat) => {
          const isActive = window.AppState.selectedCategory === cat;
          return `<button type="button" class="filter-chip ${isActive ? 'active' : ''}" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`;
        })
        .join('');
    }

    if (!gridEl) return;

    const query = (window.AppState.searchQuery || '').toLowerCase();
    const selectedCat = window.AppState.selectedCategory || 'Todos';

    const filtered = products.filter((p) => {
      const cat = p.category || 'General';
      const matchesCat = selectedCat === 'Todos' || cat === selectedCat;
      if (!matchesCat) return false;
      if (!query) return true;
      const haystack = `${p.name || ''} ${p.description || ''} ${cat} ${p.sellerName || p.seller || ''}`.toLowerCase();
      return haystack.includes(query);
    });

    if (filtered.length === 0) {
      gridEl.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;text-align:center;padding:40px 16px;opacity:0.8;">
          <div style="font-size:2.4rem;margin-bottom:8px;">🔍</div>
          <p style="margin:0;font-weight:600;">No se encontraron productos</p>
          <p style="margin:6px 0 0;font-size:0.9rem;">Prueba cambiando de categoría o ajustando tu búsqueda.</p>
        </div>
      `;
      return;
    }

    gridEl.innerHTML = filtered
      .map((product) => {
        const stock = Number(product.stock ?? 0);
        const outOfStock = stock <= 0;
        const badgeText =
          product.badge ||
          (outOfStock ? 'Agotado' : stock <= 5 ? 'Últimas unidades' : product.category || 'Destacado');

        return `
          <article class="product-card ${outOfStock ? 'out-of-stock' : ''}" data-product-id="${escapeHtml(product.id)}">
            <div class="product-card-media">
              <span class="product-emoji">${escapeHtml(getProductEmoji(product))}</span>
              <span class="product-badge ${outOfStock ? 'badge-danger' : ''}">${escapeHtml(badgeText)}</span>
            </div>
            <div class="product-card-body">
              <div class="product-card-category">${escapeHtml(product.category || 'General')}</div>
              <h3 class="product-card-title">${escapeHtml(product.name)}</h3>
              <p class="product-card-desc">${escapeHtml(product.description || 'Producto disponible en VivoMarket.')}</p>
              <div class="product-card-meta">
                <span class="product-price">${formatPrice(product.price)}</span>
                <span class="product-stock ${outOfStock ? 'stock-empty' : ''}">
                  ${outOfStock ? 'Sin stock' : `Stock: ${stock}`}
                </span>
              </div>
              <div class="product-card-actions">
                <button type="button" class="btn btn-secondary btn-add-cart" data-action="add-cart" data-product-id="${escapeHtml(product.id)}" ${outOfStock ? 'disabled' : ''}>
                  🛒 Agregar al carrito
                </button>
                <button type="button" class="btn btn-primary btn-buy-now" data-action="buy-now" data-product-id="${escapeHtml(product.id)}" ${outOfStock ? 'disabled' : ''}>
                  ⚡ Comprar ya
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  /* ------------------------------------------------------------------------
     Panel de Vendedor (#studio-root) + Validador de Base de Datos
     ------------------------------------------------------------------------ */

  function renderDbValidationSummary() {
    if (isValidatingDb) {
      return `<div class="db-validate-result" style="margin-top:12px;padding:12px;border-radius:10px;background:rgba(24,119,242,0.08);">⏳ Validando integridad de la base de datos...</div>`;
    }

    if (!lastDbValidation) {
      return `<div class="db-validate-result" style="margin-top:10px;font-size:0.88rem;opacity:0.78;">Haz clic en el botón para verificar integridad referencial, esquema y conteo de registros.</div>`;
    }

    if (lastDbValidation.error) {
      return `
        <div class="db-validate-result db-status-error" style="margin-top:12px;padding:12px;border-radius:10px;background:rgba(220,38,38,0.12);border:1px solid rgba(220,38,38,0.3);">
          <strong>❌ Error al validar:</strong> ${escapeHtml(lastDbValidation.error)}
        </div>
      `;
    }

    const data = lastDbValidation;
    const isValid =
      data.valid !== undefined
        ? Boolean(data.valid)
        : data.ok !== undefined
        ? Boolean(data.ok)
        : data.status === 'ok' || data.status === 'valid';

    const counts = data.counts || data.stats || data.tables || data.summary || {};
    const usersCount = counts.users ?? data.users ?? 0;
    const productsCount = counts.products ?? data.products ?? 0;
    const streamsCount = counts.streams ?? data.streams ?? 0;
    const postsCount = counts.posts ?? data.posts ?? 0;
    const ordersCount = counts.orders ?? data.orders ?? 0;
    const issues = Array.isArray(data.errors)
      ? data.errors
      : Array.isArray(data.issues)
      ? data.issues
      : [];

    const statusColor = isValid ? 'rgba(22,163,74,0.12)' : 'rgba(234,179,8,0.15)';
    const borderColor = isValid ? 'rgba(22,163,74,0.35)' : 'rgba(234,179,8,0.45)';
    const statusLabel = isValid
      ? '✅ Base de datos íntegra y saludable'
      : '⚠️ Se detectaron observaciones de integridad';

    const issuesHtml =
      issues.length > 0
        ? `<ul style="margin:8px 0 0 18px;font-size:0.85rem;">${issues
            .map((issue) => `<li>${escapeHtml(typeof issue === 'string' ? issue : JSON.stringify(issue))}</li>`)
            .join('')}</ul>`
        : '';

    return `
      <div class="db-validate-result" style="margin-top:12px;padding:14px;border-radius:10px;background:${statusColor};border:1px solid ${borderColor};">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <strong>${statusLabel}</strong>
          ${
            data.checkedAt || data.timestamp
              ? `<span style="font-size:0.8rem;opacity:0.75;">Verificado: ${escapeHtml(
                  new Date(data.checkedAt || data.timestamp).toLocaleTimeString('es-ES')
                )}</span>`
              : ''
          }
        </div>
        <div class="db-counts-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;">
          <div class="db-count-pill" style="padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.65);color:#111;">
            <div style="font-size:0.75rem;opacity:0.75;">👥 Usuarios</div>
            <div style="font-weight:700;font-size:1.1rem;">${usersCount}</div>
          </div>
          <div class="db-count-pill" style="padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.65);color:#111;">
            <div style="font-size:0.75rem;opacity:0.75;">🛍️ Productos</div>
            <div style="font-weight:700;font-size:1.1rem;">${productsCount}</div>
          </div>
          <div class="db-count-pill" style="padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.65);color:#111;">
            <div style="font-size:0.75rem;opacity:0.75;">📺 En Vivo</div>
            <div style="font-weight:700;font-size:1.1rem;">${streamsCount}</div>
          </div>
          <div class="db-count-pill" style="padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.65);color:#111;">
            <div style="font-size:0.75rem;opacity:0.75;">📝 Publicaciones</div>
            <div style="font-weight:700;font-size:1.1rem;">${postsCount}</div>
          </div>
          <div class="db-count-pill" style="padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.65);color:#111;">
            <div style="font-size:0.75rem;opacity:0.75;">📦 Pedidos</div>
            <div style="font-weight:700;font-size:1.1rem;">${ordersCount}</div>
          </div>
        </div>
        ${issuesHtml}
      </div>
    `;
  }

  async function handleValidateDatabase() {
    isValidatingDb = true;
    renderStudio();

    try {
      const res = await apiFetch('/api/db/validate', { method: 'GET' });
      if (res.status === 401) {
        isValidatingDb = false;
        renderStudio();
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastDbValidation = { error: data.error || data.message || `HTTP ${res.status}` };
        showToast('Error al validar la base de datos', 'error');
      } else {
        lastDbValidation = data;
        const ok =
          data.valid !== undefined
            ? Boolean(data.valid)
            : data.ok !== undefined
            ? Boolean(data.ok)
            : true;
        showToast(
          ok ? 'Base de datos validada correctamente' : 'Se encontraron advertencias en la base de datos',
          ok ? 'success' : 'warning'
        );
      }
    } catch (err) {
      console.error('Error validando DB:', err);
      lastDbValidation = { error: 'No se pudo conectar con /api/db/validate' };
      showToast('Error de red al validar la base de datos', 'error');
    } finally {
      isValidatingDb = false;
      renderStudio();
    }
  }

  function renderStudio() {
    const root = document.getElementById('studio-root');
    if (!root) return;

    const products = getProducts();
    const orders = getOrders();
    const streams = getStreams();
    const reels = getReels();
    const activeStream = getActiveStream();

    const activeProductsCount = products.filter((p) => Number(p.stock ?? 0) > 0).length;
    const totalSales = orders.reduce((acc, o) => acc + (Number(o.total) || 0), 0);
    const liveStreamsCount = streams.filter(
      (s) => s.isLive === true || s.status === 'live' || s.isLive === undefined
    ).length;
    const totalReelViews = reels.reduce((acc, r) => acc + (Number(r.views) || 0), 0);

    const pinnedProductId = activeStream ? activeStream.pinnedProductId : null;

    const rowsHtml = products.length
      ? products
          .map((p) => {
            const isPinned = pinnedProductId != null && String(pinnedProductId) === String(p.id);
            return `
              <tr>
                <td>
                  <span style="font-size:1.3rem;margin-right:6px;">${escapeHtml(getProductEmoji(p))}</span>
                  <strong>${escapeHtml(p.name)}</strong>
                  <div style="font-size:0.8rem;opacity:0.75;">${escapeHtml(p.category || 'General')}</div>
                </td>
                <td><strong>${formatPrice(p.price)}</strong></td>
                <td>${Number(p.stock ?? 0)}</td>
                <td>
                  <div style="display:flex;flex-wrap:wrap;gap:6px;">
                    <button
                      type="button"
                      class="btn ${isPinned ? 'btn-success' : 'btn-primary'} btn-sm"
                      data-studio-action="pin-product"
                      data-product-id="${escapeHtml(p.id)}"
                    >
                      ${isPinned ? '📌 Fijado en En Vivo' : '📌 Fijar en En Vivo'}
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      data-studio-action="create-reel"
                      data-product-id="${escapeHtml(p.id)}"
                    >
                      🎬 Crear Video Corto
                    </button>
                  </div>
                </td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="4" style="text-align:center;padding:20px;opacity:0.75;">Aún no hay productos publicados.</td></tr>`;

    root.innerHTML = `
      <div class="studio-container">
        <div class="studio-stats" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:20px;">
          <div class="card stat-card">
            <div class="stat-label">🛍️ Productos activos</div>
            <div class="stat-value">${activeProductsCount} <span style="font-size:0.85rem;font-weight:400;opacity:0.75;">/ ${products.length}</span></div>
          </div>
          <div class="card stat-card">
            <div class="stat-label">💰 Ventas totales</div>
            <div class="stat-value">${formatPrice(totalSales)}</div>
            <div class="stat-sub" style="font-size:0.8rem;opacity:0.75;">${orders.length} pedido(s)</div>
          </div>
          <div class="card stat-card">
            <div class="stat-label">🔴 Transmisiones activas</div>
            <div class="stat-value">${liveStreamsCount}</div>
            <div class="stat-sub" style="font-size:0.8rem;opacity:0.75;">${
              activeStream ? `Activa: ${escapeHtml(activeStream.title)}` : 'Sin transmisión seleccionada'
            }</div>
          </div>
          <div class="card stat-card">
            <div class="stat-label">🎬 Videos Cortos</div>
            <div class="stat-value">${reels.length}</div>
            <div class="stat-sub" style="font-size:0.8rem;opacity:0.75;">👁️ ${totalReelViews.toLocaleString('es-ES')} vista(s) totales</div>
          </div>
        </div>

        <div class="card studio-db-card" style="margin-bottom:20px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
            <div>
              <h3 style="margin:0 0 4px;">🛡️ Salud e Integridad de la Base de Datos</h3>
              <p style="margin:0;font-size:0.88rem;opacity:0.8;">Audita en tiempo real el almacenamiento de VivoMarket.</p>
            </div>
            <button type="button" id="btn-validate-db" class="btn btn-secondary" ${isValidatingDb ? 'disabled' : ''}>
              🛡️ Validar Base de Datos
            </button>
          </div>
          ${renderDbValidationSummary()}
        </div>

        <div class="studio-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px;align-items:start;">
          <div class="card studio-form-card">
            <h3 style="margin-top:0;">➕ Publicar nuevo producto</h3>
            <form id="studio-product-form" class="studio-form">
              <div class="form-group">
                <label for="studio-prod-name">Nombre del producto</label>
                <input id="studio-prod-name" name="name" type="text" required placeholder="Ej. Audífonos Bluetooth Pro" />
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                <div class="form-group">
                  <label for="studio-prod-price">Precio (USD)</label>
                  <input id="studio-prod-price" name="price" type="number" step="0.01" min="0.01" required placeholder="29.99" />
                </div>
                <div class="form-group">
                  <label for="studio-prod-stock">Stock</label>
                  <input id="studio-prod-stock" name="stock" type="number" min="1" step="1" required value="10" />
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 110px;gap:10px;">
                <div class="form-group">
                  <label for="studio-prod-category">Categoría</label>
                  <input id="studio-prod-category" name="category" type="text" required placeholder="Tecnología, Moda, Hogar..." />
                </div>
                <div class="form-group">
                  <label for="studio-prod-emoji">Emoji</label>
                  <input id="studio-prod-emoji" name="emoji" type="text" maxlength="4" value="🛍️" />
                </div>
              </div>
              <div class="form-group">
                <label for="studio-prod-desc">Descripción</label>
                <textarea id="studio-prod-desc" name="description" rows="3" placeholder="Detalles clave del producto para tus compradores..."></textarea>
              </div>
              <button type="submit" class="btn btn-primary" style="width:100%;">Publicar producto</button>
            </form>
          </div>

          <div class="card studio-products-card">
            <h3 style="margin-top:0;">📋 Mis productos (${products.length})</h3>
            <p style="font-size:0.85rem;opacity:0.8;margin-top:-6px;">
              Fija un producto para destacarlo con botón de compra rápida durante tu transmisión en vivo.
            </p>
            <div style="overflow-x:auto;">
              <table class="studio-table" style="width:100%;border-collapse:collapse;">
                <thead>
                  <tr>
                    <th style="text-align:left;">Producto</th>
                    <th style="text-align:left;">Precio</th>
                    <th style="text-align:left;">Stock</th>
                    <th style="text-align:left;">Acción Live</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtml}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async function handleCreateProduct(form) {
    const formData = new FormData(form);
    const name = String(formData.get('name') || '').trim();
    const price = Number(formData.get('price'));
    const stock = Math.floor(Number(formData.get('stock')));
    const category = String(formData.get('category') || 'General').trim() || 'General';
    const emoji = String(formData.get('emoji') || '🛍️').trim() || '🛍️';
    const description = String(formData.get('description') || '').trim();

    if (!name || !Number.isFinite(price) || price <= 0 || !Number.isFinite(stock) || stock < 0) {
      showToast('Revisa los datos del producto (nombre, precio > 0 y stock válido)', 'warning');
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await apiFetch('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          name,
          price,
          stock,
          category,
          imageEmoji: emoji,
          emoji,
          description,
          sellerName: window.AppState?.currentUser?.name || 'Tienda VivoMarket',
          seller: window.AppState?.currentUser?.name || 'Tienda VivoMarket'
        })
      });

      if (res.status === 401) return;

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || data.message || 'No se pudo publicar el producto', 'error');
        return;
      }

      const created = data.product || data;
      if (created && created.id) {
        window.AppState.products.unshift(created);
      }

      form.reset();
      if (typeof window.syncStateFromServer === 'function') {
        await window.syncStateFromServer();
      }
      window.refreshAllViews?.();
      showToast(`Producto publicado: ${emoji} ${name}`, 'success');
    } catch (err) {
      console.error('Error publicando producto:', err);
      showToast('Error de red al publicar producto', 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  }

  async function handlePinProduct(productId) {
    const activeStream = getActiveStream();
    if (!activeStream) {
      showToast('No hay una transmisión activa para fijar el producto', 'warning');
      return;
    }

    try {
      const res = await apiFetch(`/api/streams/${encodeURIComponent(activeStream.id)}/pin`, {
        method: 'POST',
        body: JSON.stringify({ productId })
      });

      if (res.status === 401) return;

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || data.message || 'No se pudo fijar el producto en el En Vivo', 'error');
        return;
      }

      activeStream.pinnedProductId = productId;
      const product = findProduct(productId);
      window.refreshAllViews?.();
      showToast(
        `📌 "${product ? product.name : 'Producto'}" fijado en "${activeStream.title}"`,
        'success'
      );
    } catch (err) {
      console.error('Error fijando producto:', err);
      showToast('Error de red al fijar producto', 'error');
    }
  }

  function openReelModalForProduct(productId) {
    populateProductSelects();
    const reelSelect = document.getElementById('reel-product');
    if (reelSelect && productId) {
      reelSelect.value = String(productId);
    }

    const reelModal = document.getElementById('reel-modal');
    if (reelModal) {
      reelModal.classList.remove('hidden');
      reelModal.removeAttribute('hidden');
      reelModal.classList.add('open', 'active');
      reelModal.setAttribute('aria-hidden', 'false');
    } else {
      window.switchTab?.('reels');
      showToast('Abre la sección de Videos Cortos para publicar tu Reel', 'info');
    }
  }

  /* ------------------------------------------------------------------------
     Historial de Pedidos (#orders-list)
     ------------------------------------------------------------------------ */

  function renderOrders() {
    const container = document.getElementById('orders-list');
    if (!container) return;

    const orders = getOrders();
    if (orders.length === 0) {
      container.innerHTML = `
        <div class="empty-state card" style="text-align:center;padding:40px 20px;">
          <div style="font-size:2.5rem;margin-bottom:8px;">📦</div>
          <h3 style="margin:0 0 6px;">Todavía no tienes pedidos</h3>
          <p style="margin:0 0 16px;opacity:0.8;">Cuando completes una compra en VivoMarket aparecerá aquí.</p>
          <button type="button" class="btn btn-primary" data-goto-tab="marketplace">Ir al Marketplace</button>
        </div>
      `;
      return;
    }

    container.innerHTML = orders
      .map((order) => {
        const items = Array.isArray(order.items) ? order.items : [];
        const dateStr = order.createdAt
          ? new Date(order.createdAt).toLocaleString('es-ES', {
              dateStyle: 'medium',
              timeStyle: 'short'
            })
          : 'Reciente';

        const itemsHtml = items
          .map((item) => {
            const product = findProduct(item.productId);
            const name = item.name || product?.name || `Producto #${item.productId}`;
            const emoji = getProductEmoji(product);
            const qty = Number(item.quantity) || 1;
            const price = Number(item.price ?? product?.price ?? 0);
            return `
              <li style="display:flex;justify-content:space-between;padding:4px 0;">
                <span>${escapeHtml(emoji)} ${escapeHtml(name)} × ${qty}</span>
                <span>${formatPrice(price * qty)}</span>
              </li>
            `;
          })
          .join('');

        return `
          <article class="card order-card" style="margin-bottom:14px;">
            <div class="order-card-header" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding-bottom:10px;border-bottom:1px solid rgba(128,128,128,0.16);">
              <div>
                <strong>Pedido #${escapeHtml(order.id)}</strong>
                <span style="font-size:0.85rem;opacity:0.75;margin-left:8px;">${escapeHtml(dateStr)}</span>
              </div>
              <span class="order-status-badge">${escapeHtml(order.status || 'Confirmado')}</span>
            </div>
            <div class="order-card-body" style="padding:10px 0;">
              <div style="font-size:0.9rem;margin-bottom:8px;">
                <strong>Cliente:</strong> ${escapeHtml(order.buyerName || order.customerName || order.name || 'Cliente')} ·
                <strong>Pago:</strong> ${escapeHtml(order.paymentMethod || order.payment || 'Tarjeta')}
                ${order.address ? `<br /><strong>Envío:</strong> ${escapeHtml(order.address)}` : ''}
              </div>
              <ul style="list-style:none;padding:0;margin:0;">${itemsHtml}</ul>
            </div>
            <div class="order-card-footer" style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid rgba(128,128,128,0.16);font-weight:700;">
              <span>Total pagado</span>
              <span>${formatPrice(order.total)}</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  /* ------------------------------------------------------------------------
     Selectores de producto en formularios de Feed y GoLive
     ------------------------------------------------------------------------ */

  function populateProductSelects() {
    const products = getProducts();
    const selectIds = ['post-product-select', 'golive-product', 'reel-product'];

    selectIds.forEach((id) => {
      const select = document.getElementById(id);
      if (!select) return;

      const previousValue = select.value;
      const defaultLabel =
        id === 'golive-product'
          ? 'Sin producto fijado inicialmente'
          : id === 'reel-product'
          ? 'Sin producto asociado'
          : 'Sin producto etiquetado';

      const optionsHtml = [
        `<option value="">${defaultLabel}</option>`,
        ...products.map(
          (p) =>
            `<option value="${escapeHtml(p.id)}">${escapeHtml(getProductEmoji(p))} ${escapeHtml(
              p.name
            )} (${formatPrice(p.price)})</option>`
        )
      ].join('');

      select.innerHTML = optionsHtml;

      if (previousValue && products.some((p) => String(p.id) === String(previousValue))) {
        select.value = previousValue;
      }
    });
  }

  /* ------------------------------------------------------------------------
     Inicialización y Delegación de Eventos
     ------------------------------------------------------------------------ */

  function init() {
    loadCartFromStorage();

    const drawer = document.getElementById('cart-drawer');
    if (drawer) {
      cartDrawerUsesHidden = drawer.classList.contains('hidden');
      drawer.addEventListener('click', (e) => {
        if (e.target === drawer) closeCartDrawer();
      });
    }

    const checkoutModal = document.getElementById('checkout-modal');
    if (checkoutModal) {
      checkoutModalUsesHidden = checkoutModal.classList.contains('hidden');
      checkoutModal.addEventListener('click', (e) => {
        const closeBtn = e.target.closest(
          '#btn-close-checkout, [data-close-modal], [data-close-checkout], .modal-close'
        );
        if (closeBtn || e.target === checkoutModal) {
          e.preventDefault();
          closeCheckoutModal();
        }
      });
    }

    const btnOpenCart = document.getElementById('btn-open-cart');
    if (btnOpenCart) btnOpenCart.addEventListener('click', openCartDrawer);

    const btnCloseCart = document.getElementById('btn-close-cart');
    if (btnCloseCart) btnCloseCart.addEventListener('click', closeCartDrawer);

    const btnCheckout = document.getElementById('btn-checkout');
    if (btnCheckout) btnCheckout.addEventListener('click', openCheckoutModal);

    const checkoutForm = document.getElementById('checkout-form');
    if (checkoutForm) checkoutForm.addEventListener('submit', handleCheckoutSubmit);

    // Delegación en #cart-items
    const cartItemsEl = document.getElementById('cart-items');
    if (cartItemsEl) {
      cartItemsEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cart-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-cart-action');
        const productId = btn.getAttribute('data-product-id');
        if (action === 'inc') updateCartQuantity(productId, 1);
        else if (action === 'dec') updateCartQuantity(productId, -1);
        else if (action === 'remove') removeFromCart(productId);
      });
    }

    // Delegación en #marketplace-filters
    const filtersEl = document.getElementById('marketplace-filters');
    if (filtersEl) {
      filtersEl.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-category]');
        if (!chip) return;
        window.AppState.selectedCategory = chip.getAttribute('data-category') || 'Todos';
        renderMarketplace();
      });
    }

    // Delegación en #marketplace-grid
    const gridEl = document.getElementById('marketplace-grid');
    if (gridEl) {
      gridEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        const productId = btn.getAttribute('data-product-id');
        if (action === 'add-cart') addToCart(productId, 1);
        else if (action === 'buy-now') buyNow(productId);
      });
    }

    // Delegación en #studio-root (fijar producto, validar DB y crear producto)
    const studioRoot = document.getElementById('studio-root');
    if (studioRoot) {
      studioRoot.addEventListener('click', (e) => {
        const validateBtn = e.target.closest('#btn-validate-db');
        if (validateBtn) {
          e.preventDefault();
          handleValidateDatabase();
          return;
        }

        const pinBtn = e.target.closest('[data-studio-action="pin-product"]');
        if (pinBtn) {
          e.preventDefault();
          const productId = pinBtn.getAttribute('data-product-id');
          if (productId) handlePinProduct(productId);
          return;
        }

        const createReelBtn = e.target.closest('[data-studio-action="create-reel"]');
        if (createReelBtn) {
          e.preventDefault();
          const productId = createReelBtn.getAttribute('data-product-id');
          openReelModalForProduct(productId);
        }
      });

      studioRoot.addEventListener('submit', (e) => {
        if (e.target && e.target.id === 'studio-product-form') {
          e.preventDefault();
          handleCreateProduct(e.target);
        }
      });
    }

    // Delegación en #orders-list (botón ir al marketplace cuando está vacío)
    const ordersList = document.getElementById('orders-list');
    if (ordersList) {
      ordersList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-goto-tab]');
        if (!btn) return;
        const targetTab = btn.getAttribute('data-goto-tab');
        if (targetTab) window.switchTab?.(targetTab);
      });
    }

    // Cerrar drawer/modal con Escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeCheckoutModal();
        closeCartDrawer();
      }
    });
  }

  window.CommerceModule = {
    init,
    renderMarketplace,
    renderStudio,
    renderOrders,
    renderCart,
    addToCart,
    buyNow,
    populateProductSelects
  };
})();
