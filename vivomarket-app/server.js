import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getState,
  validateCurrentDatabase,
  registerUser,
  loginUser,
  getUserByToken,
  logoutToken,
  createStream,
  endStream,
  addChatMessage,
  addReaction,
  pinProduct,
  createProduct,
  createOrder,
  createPost,
  likePost,
  createReel,
  likeReel,
  viewReel
} from './data/store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;

const DEFAULT_MAX_BODY_BYTES = 1_048_576; // 1 MB
const REEL_MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

// Connected SSE clients
const sseClients = new Set();

function broadcast(event, payload) {
  const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(message);
    } catch {
      sseClients.delete(res);
    }
  }
}

// Keep-alive every 20s for SSE connections
const keepAliveInterval = setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(': keep-alive\n\n');
    } catch {
      sseClients.delete(res);
    }
  }
}, 20_000);
keepAliveInterval.unref();

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, statusCode, data) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function getAuthenticatedUser(req) {
  const token = extractBearerToken(req);
  if (!token) return null;
  return getUserByToken(token);
}

function requireAuth(req, res) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Autenticación requerida. Inicia sesión para continuar.' });
    return null;
  }
  return user;
}

function readJsonBody(req, maxBytes = DEFAULT_MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        settled = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      raw += chunk.toString('utf8');
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (!raw || !raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function serveStaticFile(reqPath, res) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const decodedPath = decodeURIComponent(safePath);
  const fullPath = path.resolve(PUBLIC_DIR, `.${decodedPath}`);

  // Prevent directory traversal outside PUBLIC_DIR
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Acceso denegado');
    return;
  }

  fs.stat(fullPath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Archivo no encontrado');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    const stream = fs.createReadStream(fullPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Error interno al leer el archivo');
    });
    stream.pipe(res);
  });
}

async function handleApiRequest(req, res, pathname) {
  const method = req.method || 'GET';

  if (method === 'OPTIONS') {
    setCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  // --- Auth Endpoints ---

  // POST /api/auth/register
  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await readJsonBody(req);
    const result = registerUser(body);
    if (result.error) {
      sendJson(res, result.status || 400, { error: result.error });
      return;
    }
    sendJson(res, 201, result);
    return;
  }

  // POST /api/auth/login
  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const result = loginUser(body);
    if (result.error) {
      sendJson(res, 401, { error: result.error });
      return;
    }
    sendJson(res, 200, result);
    return;
  }

  // POST /api/auth/logout
  if (method === 'POST' && pathname === '/api/auth/logout') {
    const token = extractBearerToken(req);
    if (token) {
      logoutToken(token);
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  // GET /api/auth/me
  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = requireAuth(req, res);
    if (!user) return;
    sendJson(res, 200, { user });
    return;
  }

  // --- Database Integrity Endpoint ---

  // GET /api/db/validate
  if (method === 'GET' && pathname === '/api/db/validate') {
    const report = validateCurrentDatabase();
    sendJson(res, report.valid ? 200 : 500, report);
    return;
  }

  // --- SSE Endpoint ---

  // GET /api/events (public)
  if (method === 'GET' && pathname === '/api/events') {
    setCorsHeaders(res);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, timestamp: new Date().toISOString() })}\n\n`);

    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  // --- State & Catalog Read Endpoints (public) ---

  // GET /api/state
  if (method === 'GET' && pathname === '/api/state') {
    const state = getState();
    const currentUser = getAuthenticatedUser(req);
    sendJson(res, 200, {
      streams: state.streams,
      products: state.products,
      posts: state.posts,
      orders: state.orders,
      reels: state.reels,
      currentUser
    });
    return;
  }

  // GET /api/products
  if (method === 'GET' && pathname === '/api/products') {
    sendJson(res, 200, getState().products);
    return;
  }

  // GET /api/orders
  if (method === 'GET' && pathname === '/api/orders') {
    sendJson(res, 200, getState().orders);
    return;
  }

  // GET /api/reels
  if (method === 'GET' && pathname === '/api/reels') {
    sendJson(res, 200, getState().reels);
    return;
  }

  // --- Reels Write & Interaction Endpoints ---

  // POST /api/reels (requires auth, allows up to 10MB)
  if (method === 'POST' && pathname === '/api/reels') {
    const authUser = requireAuth(req, res);
    if (!authUser) return;

    const body = await readJsonBody(req, REEL_MAX_BODY_BYTES);
    const { title, region, category, productId, videoDataUrl, thumbnailEmoji } = body;

    if (!title || !String(title).trim()) {
      sendJson(res, 400, { error: 'El título del video corto es obligatorio.' });
      return;
    }

    const result = createReel({
      title,
      creatorName: authUser.name,
      region,
      category,
      productId,
      videoDataUrl,
      thumbnailEmoji
    });
    if (result.error) {
      sendJson(res, 400, { error: result.error });
      return;
    }

    broadcast('reel_created', result.reel);
    sendJson(res, 201, result.reel);
    return;
  }

  // POST /api/reels/:id/(like|view)
  const reelMatch = pathname.match(/^\/api\/reels\/([^/]+)\/(like|view)$/);
  if (method === 'POST' && reelMatch) {
    const reelId = decodeURIComponent(reelMatch[1]);
    const action = reelMatch[2];
    await readJsonBody(req);

    if (action === 'like') {
      const reel = likeReel(reelId);
      if (!reel) {
        sendJson(res, 404, { error: 'Video corto no encontrado.' });
        return;
      }
      broadcast('reel_liked', { reelId: reel.id, likes: reel.likes, reel });
      sendJson(res, 200, reel);
      return;
    }

    if (action === 'view') {
      const reel = viewReel(reelId);
      if (!reel) {
        sendJson(res, 404, { error: 'Video corto no encontrado.' });
        return;
      }
      sendJson(res, 200, { id: reel.id, views: reel.views });
      return;
    }
  }

  // --- Protected Write Endpoints ---

  // POST /api/products
  if (method === 'POST' && pathname === '/api/products') {
    const authUser = requireAuth(req, res);
    if (!authUser) return;

    const body = await readJsonBody(req);
    const { name, price, stock, category, sellerName, description, imageEmoji, badge } = body;

    if (!name || !String(name).trim()) {
      sendJson(res, 400, { error: 'El nombre del producto es obligatorio.' });
      return;
    }
    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      sendJson(res, 400, { error: 'El precio del producto debe ser un número mayor a 0.' });
      return;
    }

    const product = createProduct({
      name,
      price: numericPrice,
      stock,
      category,
      sellerName: sellerName || authUser.name,
      description,
      imageEmoji,
      badge
    });

    broadcast('product_updated', { product, products: getState().products });
    sendJson(res, 201, product);
    return;
  }

  // POST /api/orders
  if (method === 'POST' && pathname === '/api/orders') {
    const authUser = requireAuth(req, res);
    if (!authUser) return;

    const body = await readJsonBody(req);
    const { items, buyerName, address, paymentMethod } = body;
    const finalBuyerName = String(buyerName || authUser.name).trim();

    if (!finalBuyerName) {
      sendJson(res, 400, { error: 'El nombre del comprador es obligatorio.' });
      return;
    }
    if (!address || !String(address).trim()) {
      sendJson(res, 400, { error: 'La dirección de envío es obligatoria.' });
      return;
    }

    const result = createOrder({
      items,
      buyerName: finalBuyerName,
      address,
      paymentMethod
    });
    if (result.error) {
      sendJson(res, 400, { error: result.error });
      return;
    }

    broadcast('order_created', result.order);
    broadcast('product_updated', {
      updatedProducts: result.updatedProducts,
      products: getState().products
    });
    sendJson(res, 201, result.order);
    return;
  }

  // POST /api/streams
  if (method === 'POST' && pathname === '/api/streams') {
    const authUser = requireAuth(req, res);
    if (!authUser) return;

    const body = await readJsonBody(req);
    const { title, sellerName, category, region, pinnedProductId } = body;

    if (!title || !String(title).trim()) {
      sendJson(res, 400, { error: 'El título de la transmisión es obligatorio.' });
      return;
    }

    const stream = createStream({
      title,
      sellerName: sellerName || authUser.name,
      category,
      region,
      pinnedProductId
    });
    broadcast('stream_created', stream);
    sendJson(res, 201, stream);
    return;
  }

  // Dynamic stream routes: /api/streams/:id/(end|chat|react|pin)
  const streamMatch = pathname.match(/^\/api\/streams\/([^/]+)\/(end|chat|react|pin)$/);
  if (method === 'POST' && streamMatch) {
    const authUser = requireAuth(req, res);
    if (!authUser) return;

    const streamId = decodeURIComponent(streamMatch[1]);
    const action = streamMatch[2];
    const body = await readJsonBody(req);

    if (action === 'end') {
      const stream = endStream(streamId);
      if (!stream) {
        sendJson(res, 404, { error: 'Transmisión no encontrada.' });
        return;
      }
      broadcast('stream_ended', { streamId: stream.id, stream });
      sendJson(res, 200, stream);
      return;
    }

    if (action === 'chat') {
      const { author, text, isSeller } = body;
      if (!text || !String(text).trim()) {
        sendJson(res, 400, { error: 'El texto del mensaje es obligatorio.' });
        return;
      }
      const result = addChatMessage(streamId, {
        author: author || authUser.name,
        text,
        isSeller: typeof isSeller === 'boolean' ? isSeller : authUser.role === 'vendedor'
      });
      if (!result) {
        sendJson(res, 404, { error: 'Transmisión no encontrada.' });
        return;
      }
      broadcast('chat_message', { streamId, message: result.message });
      sendJson(res, 201, result.message);
      return;
    }

    if (action === 'react') {
      const { emoji } = body;
      if (!emoji || !String(emoji).trim()) {
        sendJson(res, 400, { error: 'El emoji de reacción es obligatorio.' });
        return;
      }
      const result = addReaction(streamId, emoji);
      if (!result) {
        sendJson(res, 404, { error: 'Transmisión no encontrada.' });
        return;
      }
      broadcast('reaction', {
        streamId,
        emoji: result.emoji,
        count: result.count,
        reactions: result.reactions
      });
      sendJson(res, 200, {
        streamId,
        emoji: result.emoji,
        count: result.count,
        reactions: result.reactions
      });
      return;
    }

    if (action === 'pin') {
      const { productId } = body;
      const result = pinProduct(streamId, productId || null);
      if (result.error === 'STREAM_NOT_FOUND') {
        sendJson(res, 404, { error: 'Transmisión no encontrada.' });
        return;
      }
      if (result.error === 'PRODUCT_NOT_FOUND') {
        sendJson(res, 404, { error: 'Producto no encontrado.' });
        return;
      }
      broadcast('product_pinned', {
        streamId,
        pinnedProductId: result.stream.pinnedProductId,
        product: result.product
      });
      sendJson(res, 200, result.stream);
      return;
    }
  }

  // POST /api/posts
  if (method === 'POST' && pathname === '/api/posts') {
    const authUser = requireAuth(req, res);
    if (!authUser) return;

    const body = await readJsonBody(req);
    const { author, content, productId } = body;

    if (!content || !String(content).trim()) {
      sendJson(res, 400, { error: 'El contenido de la publicación es obligatorio.' });
      return;
    }

    const result = createPost({
      author: author || authUser.name,
      content,
      productId
    });
    if (result.error) {
      sendJson(res, 400, { error: result.error });
      return;
    }

    broadcast('post_created', result.post);
    sendJson(res, 201, result.post);
    return;
  }

  // POST /api/posts/:id/like
  const postLikeMatch = pathname.match(/^\/api\/posts\/([^/]+)\/like$/);
  if (method === 'POST' && postLikeMatch) {
    const authUser = requireAuth(req, res);
    if (!authUser) return;

    const postId = decodeURIComponent(postLikeMatch[1]);
    const post = likePost(postId);
    if (!post) {
      sendJson(res, 404, { error: 'Publicación no encontrada.' });
      return;
    }
    broadcast('post_liked', { postId: post.id, likes: post.likes, post });
    sendJson(res, 200, post);
    return;
  }

  sendJson(res, 404, { error: `Ruta API no encontrada: ${method} ${pathname}` });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      await handleApiRequest(req, res, pathname);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Método no permitido');
      return;
    }

    serveStaticFile(pathname, res);
  } catch (err) {
    if (err.message === 'INVALID_JSON') {
      sendJson(res, 400, { error: 'El cuerpo de la petición no es un JSON válido.' });
      return;
    }
    if (err.message === 'PAYLOAD_TOO_LARGE') {
      sendJson(res, 413, { error: 'El cuerpo de la petición excede el límite permitido.' });
      return;
    }
    console.error('[Server] Error no controlado:', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Error interno del servidor.' });
    }
  }
});

server.listen(PORT, () => {
  console.log(`🚀 VivoMarket servidor activo en http://localhost:${PORT}`);
});
