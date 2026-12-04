import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, 'db.json');
const DB_TMP_PATH = path.join(__dirname, 'db.json.tmp');
const SESSIONS_PATH = path.join(__dirname, 'sessions.json');
const SESSIONS_TMP_PATH = path.join(__dirname, 'sessions.json.tmp');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = new Set(['vendedor', 'comprador', 'admin']);

// Persistent session store: token -> { userId, createdAt }
const sessions = loadSessions();

function loadSessions() {
  const map = new Map();
  if (!fs.existsSync(SESSIONS_PATH)) {
    return map;
  }
  try {
    const raw = fs.readFileSync(SESSIONS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [token, info] of Object.entries(parsed)) {
        if (
          typeof token === 'string' &&
          token.length > 0 &&
          info &&
          typeof info.userId === 'string' &&
          info.userId.length > 0
        ) {
          map.set(token, {
            userId: info.userId,
            createdAt: typeof info.createdAt === 'string' ? info.createdAt : new Date().toISOString()
          });
        }
      }
    }
  } catch (err) {
    console.error('[Store] Error leyendo sessions.json, iniciando mapa vacío:', err.message);
  }
  return map;
}

function saveSessions() {
  try {
    fs.mkdirSync(__dirname, { recursive: true });
    const obj = Object.fromEntries(sessions.entries());
    fs.writeFileSync(SESSIONS_TMP_PATH, JSON.stringify(obj, null, 2), 'utf8');
    fs.renameSync(SESSIONS_TMP_PATH, SESSIONS_PATH);
  } catch (err) {
    console.error('[Store] Error guardando sessions.json:', err.message);
  }
}

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derivedKey = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash: derivedKey };
}

export function verifyPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  const derivedBuffer = crypto.scryptSync(String(password), salt, 64);
  const expectedBuffer = Buffer.from(expectedHash, 'hex');
  if (derivedBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(derivedBuffer, expectedBuffer);
}

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatar: user.avatar,
    role: user.role,
    createdAt: user.createdAt
  };
}

export function generateId(prefix = 'id') {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

export function formatTime(date = new Date()) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function getInitials(name = 'US') {
  return (
    String(name)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'US'
  );
}

function createInitialReels(minutesAgo) {
  return [
    {
      id: 'reel1',
      title: 'Unboxing en 30s: Auriculares Pro Bluetooth con cancelación de ruido',
      creatorName: 'Wilmar Ramírez',
      region: 'Toda la región',
      category: 'Tecnología',
      videoDataUrl: null,
      thumbnailEmoji: '🎧',
      productId: 'p1',
      likes: 86,
      views: 1240,
      createdAt: minutesAgo(95)
    },
    {
      id: 'reel2',
      title: 'Outfits urbanos con la Camiseta Oversize en Medellín',
      creatorName: 'Camila Torres',
      region: 'Medellín',
      category: 'Moda',
      videoDataUrl: null,
      thumbnailEmoji: '👕',
      productId: 'p2',
      likes: 64,
      views: 890,
      createdAt: minutesAgo(70)
    },
    {
      id: 'reel3',
      title: 'Espresso cremoso en 60 segundos desde Bogotá ☕',
      creatorName: 'Mateo Gómez',
      region: 'Bogotá',
      category: 'Hogar',
      videoDataUrl: null,
      thumbnailEmoji: '☕',
      productId: 'p4',
      likes: 53,
      views: 715,
      createdAt: minutesAgo(40)
    }
  ];
}

function createInitialState() {
  const now = Date.now();
  const minutesAgo = (m) => new Date(now - m * 60_000).toISOString();
  const demoCreds = hashPassword('123456');

  return {
    users: [
      {
        id: 'u1',
        name: 'Wilmar Ramírez',
        email: 'wilmar@vivomarket.com',
        avatar: 'WR',
        role: 'vendedor',
        passwordSalt: demoCreds.salt,
        passwordHash: demoCreds.hash,
        createdAt: minutesAgo(300)
      }
    ],
    products: [
      {
        id: 'p1',
        name: 'Auriculares Pro Bluetooth',
        price: 189900,
        stock: 15,
        category: 'Tecnología',
        sellerName: 'Wilmar Ramírez',
        description: 'Cancelación activa de ruido, 36 horas de batería y sonido Hi-Fi inalámbrico.',
        imageEmoji: '🎧',
        badge: 'Más vendido'
      },
      {
        id: 'p2',
        name: 'Camiseta Urbana Oversize',
        price: 79000,
        stock: 24,
        category: 'Moda',
        sellerName: 'Camila Torres',
        description: 'Algodón peinado 240g, corte relajado unisex en tonos neutros de temporada.',
        imageEmoji: '👕',
        badge: 'Nuevo'
      },
      {
        id: 'p3',
        name: 'Reloj Inteligente Fit',
        price: 249000,
        stock: 10,
        category: 'Tecnología',
        sellerName: 'Wilmar Ramírez',
        description: 'Pantalla AMOLED, GPS integrado, monitor de ritmo cardíaco y resistencia al agua 5ATM.',
        imageEmoji: '⌚',
        badge: 'Oferta Live'
      },
      {
        id: 'p4',
        name: 'Cafetera Espresso Portátil',
        price: 159000,
        stock: 8,
        category: 'Hogar',
        sellerName: 'Mateo Gómez',
        description: 'Prepara espresso cremoso en cualquier lugar con presión de 18 bares y carga USB-C.',
        imageEmoji: '☕',
        badge: 'Pocas unidades'
      },
      {
        id: 'p5',
        name: 'Lámpara LED de Estudio',
        price: 115000,
        stock: 18,
        category: 'Hogar',
        sellerName: 'Sofía Vargas',
        description: 'Temperatura regulable 3000K-6500K, brazo articulado y control táctil para escritorio o streaming.',
        imageEmoji: '💡',
        badge: 'Recomendado'
      },
      {
        id: 'p6',
        name: 'Mochila Antirrobo Tech',
        price: 139000,
        stock: 12,
        category: 'Accesorios',
        sellerName: 'Camila Torres',
        description: 'Compartimento acolchado para portátil de 16", puerto USB externo y tela impermeable.',
        imageEmoji: '🎒',
        badge: 'Envío gratis'
      }
    ],
    streams: [
      {
        id: 's1',
        title: 'Lanzamiento Tech en Vivo: Auriculares Pro y Smartwatch Fit',
        sellerName: 'Wilmar Ramírez',
        category: 'Tecnología',
        region: 'Toda la región',
        viewers: 328,
        reactions: {
          '❤️': 42,
          '🔥': 18,
          '👏': 12,
          '😍': 9
        },
        pinnedProductId: 'p1',
        isLive: true,
        startedAt: minutesAgo(25),
        chat: [
          {
            id: 'c1',
            author: 'Wilmar Ramírez',
            text: '¡Bienvenidos al Live de VivoMarket! Hoy probamos los Auriculares Pro en tiempo real.',
            isSeller: true,
            time: '10:02'
          },
          {
            id: 'c2',
            author: 'Laura Méndez',
            text: '¿Tienen envío rápido a Bogotá y Medellín?',
            isSeller: false,
            time: '10:04'
          },
          {
            id: 'c3',
            author: 'Wilmar Ramírez',
            text: '¡Sí Laura! Despachamos hoy mismo y llega en 24-48 horas.',
            isSeller: true,
            time: '10:05'
          },
          {
            id: 'c4',
            author: 'Andrés Salazar',
            text: 'Se ven brutales 🔥 ya agregué unos al carrito.',
            isSeller: false,
            time: '10:07'
          }
        ]
      },
      {
        id: 's2',
        title: 'Showroom Moda & Accesorios Urbanos + Descuentos Flash',
        sellerName: 'Camila Torres',
        category: 'Moda',
        region: 'Medellín',
        viewers: 184,
        reactions: {
          '❤️': 29,
          '🔥': 14,
          '👏': 8,
          '😍': 15
        },
        pinnedProductId: 'p2',
        isLive: true,
        startedAt: minutesAgo(14),
        chat: [
          {
            id: 'c5',
            author: 'Camila Torres',
            text: '¡Hola comunidad! Mostrando las nuevas camisetas oversize y mochilas antirrobo.',
            isSeller: true,
            time: '10:12'
          },
          {
            id: 'c6',
            author: 'Valentina Ríos',
            text: '¿Qué tallas quedan disponibles de la camiseta?',
            isSeller: false,
            time: '10:14'
          },
          {
            id: 'c7',
            author: 'Camila Torres',
            text: 'Tenemos S, M, L y XL disponibles ahora mismo.',
            isSeller: true,
            time: '10:15'
          }
        ]
      }
    ],
    posts: [
      {
        id: 'post1',
        author: 'Wilmar Ramírez',
        avatar: 'WR',
        content: '¡Acabamos de reponer stock de los Auriculares Pro Bluetooth! Conéctate a nuestra transmisión en vivo para escuchar la prueba de cancelación de ruido.',
        createdAt: minutesAgo(45),
        likes: 34,
        productId: 'p1',
        comments: [
          {
            id: 'cm1',
            author: 'Diego Patiño',
            text: 'Los compré la semana pasada y la batería dura muchísimo.',
            createdAt: minutesAgo(30)
          }
        ]
      },
      {
        id: 'post2',
        author: 'Camila Torres',
        avatar: 'CT',
        content: 'Nueva colección urbana disponible en VivoMarket. Tela gruesa de algodón premium ideal para cualquier clima. ¿Cuál color prefieres?',
        createdAt: minutesAgo(110),
        likes: 21,
        productId: 'p2',
        comments: [
          {
            id: 'cm2',
            author: 'Mariana Gil',
            text: 'Me encanta el corte oversize 😍',
            createdAt: minutesAgo(85)
          }
        ]
      },
      {
        id: 'post3',
        author: 'Mateo Gómez',
        avatar: 'MG',
        content: 'Café de especialidad donde quieras ☕ Con la Cafetera Espresso Portátil preparas tu taza en menos de 2 minutos.',
        createdAt: minutesAgo(210),
        likes: 47,
        productId: 'p4',
        comments: []
      }
    ],
    orders: [
      {
        id: 'ord-1001',
        buyerName: 'Laura Méndez',
        address: 'Calle 85 #14-32, Bogotá',
        paymentMethod: 'Tarjeta de crédito',
        items: [
          {
            productId: 'p1',
            name: 'Auriculares Pro Bluetooth',
            price: 189900,
            quantity: 1,
            subtotal: 189900
          }
        ],
        total: 189900,
        status: 'Confirmado',
        createdAt: minutesAgo(60)
      }
    ],
    reels: createInitialReels(minutesAgo)
  };
}

export function validateDatabase(db) {
  const errors = [];

  if (!db || typeof db !== 'object' || Array.isArray(db)) {
    return {
      valid: false,
      stats: { users: 0, products: 0, streams: 0, posts: 0, orders: 0, reels: 0 },
      errors: ['La base de datos debe ser un objeto JSON válido.']
    };
  }

  const collections = ['users', 'products', 'streams', 'posts', 'orders', 'reels'];
  for (const key of collections) {
    if (!Array.isArray(db[key])) {
      errors.push(`La colección "${key}" debe ser un arreglo.`);
    }
  }

  const stats = {
    users: Array.isArray(db.users) ? db.users.length : 0,
    products: Array.isArray(db.products) ? db.products.length : 0,
    streams: Array.isArray(db.streams) ? db.streams.length : 0,
    posts: Array.isArray(db.posts) ? db.posts.length : 0,
    orders: Array.isArray(db.orders) ? db.orders.length : 0,
    reels: Array.isArray(db.reels) ? db.reels.length : 0
  };

  if (errors.length > 0) {
    return { valid: false, stats, errors };
  }

  // Validate users
  const userIds = new Set();
  const userEmails = new Set();
  db.users.forEach((u, idx) => {
    const label = `users[${idx}]`;
    if (!u || typeof u !== 'object') {
      errors.push(`${label}: debe ser un objeto.`);
      return;
    }
    if (typeof u.id !== 'string' || !u.id.trim()) {
      errors.push(`${label}: id obligatorio.`);
    } else if (userIds.has(u.id)) {
      errors.push(`${label}: id duplicado "${u.id}".`);
    } else {
      userIds.add(u.id);
    }
    if (typeof u.name !== 'string' || !u.name.trim()) {
      errors.push(`${label}: name obligatorio.`);
    }
    if (typeof u.email !== 'string' || !EMAIL_REGEX.test(u.email.trim())) {
      errors.push(`${label}: email inválido "${u.email}".`);
    } else {
      const normalizedEmail = u.email.trim().toLowerCase();
      if (userEmails.has(normalizedEmail)) {
        errors.push(`${label}: email duplicado "${normalizedEmail}".`);
      } else {
        userEmails.add(normalizedEmail);
      }
    }
    if (!VALID_ROLES.has(u.role)) {
      errors.push(`${label}: role inválido "${u.role}".`);
    }
    if (typeof u.passwordSalt !== 'string' || !u.passwordSalt.trim()) {
      errors.push(`${label}: passwordSalt obligatorio.`);
    }
    if (typeof u.passwordHash !== 'string' || u.passwordHash.length < 64) {
      errors.push(`${label}: passwordHash inválido.`);
    }
  });

  // Validate products
  const productIds = new Set();
  db.products.forEach((p, idx) => {
    const label = `products[${idx}]`;
    if (!p || typeof p !== 'object') {
      errors.push(`${label}: debe ser un objeto.`);
      return;
    }
    if (typeof p.id !== 'string' || !p.id.trim()) {
      errors.push(`${label}: id obligatorio.`);
    } else if (productIds.has(p.id)) {
      errors.push(`${label}: id duplicado "${p.id}".`);
    } else {
      productIds.add(p.id);
    }
    if (typeof p.name !== 'string' || !p.name.trim()) {
      errors.push(`${label}: name obligatorio.`);
    }
    if (typeof p.price !== 'number' || !Number.isFinite(p.price) || p.price <= 0) {
      errors.push(`${label}: price debe ser un número > 0.`);
    }
    if (typeof p.stock !== 'number' || !Number.isInteger(p.stock) || p.stock < 0) {
      errors.push(`${label}: stock debe ser un entero >= 0.`);
    }
    if (typeof p.category !== 'string' || !p.category.trim()) {
      errors.push(`${label}: category obligatorio.`);
    }
    if (typeof p.sellerName !== 'string' || !p.sellerName.trim()) {
      errors.push(`${label}: sellerName obligatorio.`);
    }
  });

  // Validate streams
  const streamIds = new Set();
  db.streams.forEach((s, idx) => {
    const label = `streams[${idx}]`;
    if (!s || typeof s !== 'object') {
      errors.push(`${label}: debe ser un objeto.`);
      return;
    }
    if (typeof s.id !== 'string' || !s.id.trim()) {
      errors.push(`${label}: id obligatorio.`);
    } else if (streamIds.has(s.id)) {
      errors.push(`${label}: id duplicado "${s.id}".`);
    } else {
      streamIds.add(s.id);
    }
    if (typeof s.title !== 'string' || !s.title.trim()) {
      errors.push(`${label}: title obligatorio.`);
    }
    if (typeof s.sellerName !== 'string' || !s.sellerName.trim()) {
      errors.push(`${label}: sellerName obligatorio.`);
    }
    if (s.region !== undefined && (typeof s.region !== 'string' || !s.region.trim())) {
      errors.push(`${label}: region debe ser un texto no vacío.`);
    }
    if (typeof s.isLive !== 'boolean') {
      errors.push(`${label}: isLive debe ser booleano.`);
    }
    if (typeof s.viewers !== 'number' || !Number.isFinite(s.viewers) || s.viewers < 0) {
      errors.push(`${label}: viewers debe ser >= 0.`);
    }
    if (!s.reactions || typeof s.reactions !== 'object' || Array.isArray(s.reactions)) {
      errors.push(`${label}: reactions debe ser un objeto.`);
    }
    if (!Array.isArray(s.chat)) {
      errors.push(`${label}: chat debe ser un arreglo.`);
    }
    if (s.pinnedProductId !== null && s.pinnedProductId !== undefined) {
      if (typeof s.pinnedProductId !== 'string' || !productIds.has(s.pinnedProductId)) {
        errors.push(`${label}: pinnedProductId "${s.pinnedProductId}" no referencia un producto existente.`);
      }
    }
  });

  // Validate posts
  const postIds = new Set();
  db.posts.forEach((post, idx) => {
    const label = `posts[${idx}]`;
    if (!post || typeof post !== 'object') {
      errors.push(`${label}: debe ser un objeto.`);
      return;
    }
    if (typeof post.id !== 'string' || !post.id.trim()) {
      errors.push(`${label}: id obligatorio.`);
    } else if (postIds.has(post.id)) {
      errors.push(`${label}: id duplicado "${post.id}".`);
    } else {
      postIds.add(post.id);
    }
    if (typeof post.author !== 'string' || !post.author.trim()) {
      errors.push(`${label}: author obligatorio.`);
    }
    if (typeof post.content !== 'string' || !post.content.trim()) {
      errors.push(`${label}: content obligatorio.`);
    }
    if (typeof post.likes !== 'number' || !Number.isInteger(post.likes) || post.likes < 0) {
      errors.push(`${label}: likes debe ser un entero >= 0.`);
    }
    if (!Array.isArray(post.comments)) {
      errors.push(`${label}: comments debe ser un arreglo.`);
    }
    if (post.productId !== null && post.productId !== undefined) {
      if (typeof post.productId !== 'string' || !productIds.has(post.productId)) {
        errors.push(`${label}: productId "${post.productId}" no referencia un producto existente.`);
      }
    }
  });

  // Validate orders
  const orderIds = new Set();
  db.orders.forEach((ord, idx) => {
    const label = `orders[${idx}]`;
    if (!ord || typeof ord !== 'object') {
      errors.push(`${label}: debe ser un objeto.`);
      return;
    }
    if (typeof ord.id !== 'string' || !ord.id.trim()) {
      errors.push(`${label}: id obligatorio.`);
    } else if (orderIds.has(ord.id)) {
      errors.push(`${label}: id duplicado "${ord.id}".`);
    } else {
      orderIds.add(ord.id);
    }
    if (typeof ord.buyerName !== 'string' || !ord.buyerName.trim()) {
      errors.push(`${label}: buyerName obligatorio.`);
    }
    if (typeof ord.address !== 'string' || !ord.address.trim()) {
      errors.push(`${label}: address obligatorio.`);
    }
    if (typeof ord.total !== 'number' || !Number.isFinite(ord.total) || ord.total <= 0) {
      errors.push(`${label}: total debe ser un número > 0.`);
    }
    if (!Array.isArray(ord.items) || ord.items.length === 0) {
      errors.push(`${label}: items debe ser un arreglo no vacío.`);
    } else {
      ord.items.forEach((item, itemIdx) => {
        if (!item || typeof item !== 'object') {
          errors.push(`${label}.items[${itemIdx}]: debe ser un objeto.`);
          return;
        }
        if (typeof item.productId !== 'string' || !productIds.has(item.productId)) {
          errors.push(
            `${label}.items[${itemIdx}]: productId "${item.productId}" no referencia un producto existente.`
          );
        }
        if (typeof item.quantity !== 'number' || !Number.isInteger(item.quantity) || item.quantity <= 0) {
          errors.push(`${label}.items[${itemIdx}]: quantity debe ser un entero > 0.`);
        }
      });
    }
  });

  // Validate reels
  const reelIds = new Set();
  db.reels.forEach((reel, idx) => {
    const label = `reels[${idx}]`;
    if (!reel || typeof reel !== 'object') {
      errors.push(`${label}: debe ser un objeto.`);
      return;
    }
    if (typeof reel.id !== 'string' || !reel.id.trim()) {
      errors.push(`${label}: id obligatorio.`);
    } else if (reelIds.has(reel.id)) {
      errors.push(`${label}: id duplicado "${reel.id}".`);
    } else {
      reelIds.add(reel.id);
    }
    if (typeof reel.title !== 'string' || !reel.title.trim()) {
      errors.push(`${label}: title obligatorio.`);
    }
    if (typeof reel.creatorName !== 'string' || !reel.creatorName.trim()) {
      errors.push(`${label}: creatorName obligatorio.`);
    }
    if (typeof reel.region !== 'string' || !reel.region.trim()) {
      errors.push(`${label}: region obligatorio.`);
    }
    if (typeof reel.category !== 'string' || !reel.category.trim()) {
      errors.push(`${label}: category obligatorio.`);
    }
    if (reel.videoDataUrl !== null && typeof reel.videoDataUrl !== 'string') {
      errors.push(`${label}: videoDataUrl debe ser string o null.`);
    }
    if (typeof reel.likes !== 'number' || !Number.isInteger(reel.likes) || reel.likes < 0) {
      errors.push(`${label}: likes debe ser un entero >= 0.`);
    }
    if (typeof reel.views !== 'number' || !Number.isInteger(reel.views) || reel.views < 0) {
      errors.push(`${label}: views debe ser un entero >= 0.`);
    }
    if (reel.productId !== null && reel.productId !== undefined) {
      if (typeof reel.productId !== 'string' || !productIds.has(reel.productId)) {
        errors.push(`${label}: productId "${reel.productId}" no referencia un producto existente.`);
      }
    }
  });

  return {
    valid: errors.length === 0,
    stats,
    errors
  };
}

function saveState(nextState) {
  const validation = validateDatabase(nextState);
  if (!validation.valid) {
    throw new Error(`Validación de base de datos fallida: ${validation.errors.join('; ')}`);
  }

  fs.mkdirSync(__dirname, { recursive: true });
  const serialized = JSON.stringify(nextState, null, 2);
  fs.writeFileSync(DB_TMP_PATH, serialized, 'utf8');
  fs.renameSync(DB_TMP_PATH, DB_PATH);
}

function loadState() {
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw);

      // Smoothly migrate older db.json files that lacked `reels` or stream `region`
      let migrated = false;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (!Array.isArray(parsed.reels)) {
          const now = Date.now();
          const minutesAgo = (m) => new Date(now - m * 60_000).toISOString();
          const existingProductIds = new Set(
            Array.isArray(parsed.products) ? parsed.products.map((p) => p?.id).filter(Boolean) : []
          );
          const fallbackProductId = Array.isArray(parsed.products) ? parsed.products[0]?.id || null : null;
          parsed.reels = createInitialReels(minutesAgo).map((r) => ({
            ...r,
            productId: existingProductIds.has(r.productId) ? r.productId : fallbackProductId
          }));
          migrated = true;
        }
        if (Array.isArray(parsed.streams)) {
          for (const s of parsed.streams) {
            if (s && typeof s === 'object' && (!s.region || typeof s.region !== 'string')) {
              s.region = 'Toda la región';
              migrated = true;
            }
          }
        }
      }

      const validation = validateDatabase(parsed);
      if (validation.valid) {
        if (migrated) {
          saveState(parsed);
        }
        return parsed;
      }
      console.error(
        '[Store] db.json falló validación estructural, regenerando datos iniciales:',
        validation.errors.join(' | ')
      );
    } catch (err) {
      console.error('[Store] Error leyendo db.json, regenerando datos iniciales:', err.message);
    }
  }

  const initial = createInitialState();
  saveState(initial);
  return initial;
}

const state = loadState();

export function getState() {
  return state;
}

export function validateCurrentDatabase() {
  return validateDatabase(state);
}

// --- Auth & Persistent Session helpers ---

function createSessionForUser(user) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    userId: user.id,
    createdAt: new Date().toISOString()
  });
  saveSessions();
  return token;
}

export function registerUser({ name, email, password, role }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');
  const cleanRole = VALID_ROLES.has(role) ? role : 'comprador';

  if (!cleanName || cleanName.length < 2) {
    return { error: 'El nombre debe tener al menos 2 caracteres.' };
  }
  if (!EMAIL_REGEX.test(cleanEmail)) {
    return { error: 'El formato del correo electrónico no es válido.' };
  }
  if (rawPassword.length < 6) {
    return { error: 'La contraseña debe tener al menos 6 caracteres.' };
  }

  const exists = state.users.some((u) => u.email.toLowerCase() === cleanEmail);
  if (exists) {
    return { error: 'Ya existe una cuenta registrada con ese correo electrónico.', status: 409 };
  }

  const { salt, hash } = hashPassword(rawPassword);
  const user = {
    id: generateId('u'),
    name: cleanName,
    email: cleanEmail,
    avatar: getInitials(cleanName),
    role: cleanRole,
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: new Date().toISOString()
  };

  state.users.push(user);
  saveState(state);

  const token = createSessionForUser(user);
  return { token, user: sanitizeUser(user) };
}

export function loginUser({ email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');

  if (!EMAIL_REGEX.test(cleanEmail) || !rawPassword) {
    return { error: 'Correo o contraseña inválidos.' };
  }

  const user = state.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user || !verifyPassword(rawPassword, user.passwordSalt, user.passwordHash)) {
    return { error: 'Correo o contraseña incorrectos.' };
  }

  const token = createSessionForUser(user);
  return { token, user: sanitizeUser(user) };
}

export function getUserByToken(token) {
  if (!token || typeof token !== 'string') return null;
  const session = sessions.get(token);
  if (!session) return null;
  const user = state.users.find((u) => u.id === session.userId);
  if (!user) {
    sessions.delete(token);
    saveSessions();
    return null;
  }
  return sanitizeUser(user);
}

export function logoutToken(token) {
  if (!token) return false;
  const deleted = sessions.delete(token);
  if (deleted) {
    saveSessions();
  }
  return deleted;
}

// --- Domain operations ---

export function createStream({ title, sellerName, category, region, pinnedProductId }) {
  let validPinnedId = null;
  if (pinnedProductId && state.products.some((p) => p.id === pinnedProductId)) {
    validPinnedId = pinnedProductId;
  } else if (state.products[0]) {
    validPinnedId = state.products[0].id;
  }

  const cleanSeller = String(sellerName || 'Vendedor').trim();
  const stream = {
    id: generateId('s'),
    title: String(title).trim(),
    sellerName: cleanSeller,
    category: String(category || 'General').trim(),
    region: String(region || 'Toda la región').trim() || 'Toda la región',
    viewers: Math.floor(Math.random() * 40) + 12,
    reactions: {
      '❤️': 0,
      '🔥': 0,
      '👏': 0,
      '😍': 0
    },
    pinnedProductId: validPinnedId,
    isLive: true,
    startedAt: new Date().toISOString(),
    chat: [
      {
        id: generateId('c'),
        author: cleanSeller,
        text: '¡Transmisión iniciada! Pregunta por cualquier producto del catálogo.',
        isSeller: true,
        time: formatTime()
      }
    ]
  };

  state.streams.unshift(stream);
  saveState(state);
  return stream;
}

export function endStream(streamId) {
  const stream = state.streams.find((s) => s.id === streamId);
  if (!stream) return null;
  stream.isLive = false;
  saveState(state);
  return stream;
}

export function addChatMessage(streamId, { author, text, isSeller }) {
  const stream = state.streams.find((s) => s.id === streamId);
  if (!stream) return null;

  const message = {
    id: generateId('c'),
    author: String(author || 'Usuario').trim(),
    text: String(text).trim(),
    isSeller: Boolean(isSeller),
    time: formatTime()
  };

  stream.chat.push(message);
  if (stream.chat.length > 200) {
    stream.chat = stream.chat.slice(-200);
  }
  saveState(state);
  return { stream, message };
}

export function addReaction(streamId, emoji) {
  const stream = state.streams.find((s) => s.id === streamId);
  if (!stream) return null;

  const key = String(emoji || '❤️').trim();
  if (!stream.reactions || typeof stream.reactions !== 'object') {
    stream.reactions = {};
  }
  stream.reactions[key] = (stream.reactions[key] || 0) + 1;
  saveState(state);
  return {
    stream,
    emoji: key,
    count: stream.reactions[key],
    reactions: stream.reactions
  };
}

export function pinProduct(streamId, productId) {
  const stream = state.streams.find((s) => s.id === streamId);
  if (!stream) return { error: 'STREAM_NOT_FOUND' };

  let product = null;
  if (productId) {
    product = state.products.find((p) => p.id === productId);
    if (!product) return { error: 'PRODUCT_NOT_FOUND' };
  }

  stream.pinnedProductId = product ? product.id : null;
  saveState(state);
  return { stream, product };
}

export function createProduct({
  name,
  price,
  stock,
  category,
  sellerName,
  description,
  imageEmoji,
  badge
}) {
  const product = {
    id: generateId('p'),
    name: String(name).trim(),
    price: Number(price),
    stock: Number.isFinite(Number(stock)) ? Math.max(0, Math.floor(Number(stock))) : 1,
    category: String(category || 'General').trim(),
    sellerName: String(sellerName || 'Vendedor').trim(),
    description: String(description || 'Producto disponible en VivoMarket.').trim(),
    imageEmoji: String(imageEmoji || '🛍️').trim(),
    badge: String(badge || 'Nuevo').trim()
  };

  state.products.unshift(product);
  saveState(state);
  return product;
}

export function createOrder({ items, buyerName, address, paymentMethod }) {
  if (!Array.isArray(items) || items.length === 0) {
    return { error: 'Debes incluir al menos un producto en el pedido.' };
  }

  const normalizedItems = [];
  const productQuantities = new Map();

  for (const item of items) {
    const productId = String(item?.productId || '').trim();
    const quantity = Math.floor(Number(item?.quantity));
    if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
      return { error: 'Cada artículo debe tener un productId válido y cantidad mayor a 0.' };
    }
    productQuantities.set(productId, (productQuantities.get(productId) || 0) + quantity);
  }

  // Validate existence and stock before mutating
  for (const [productId, totalQty] of productQuantities.entries()) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) {
      return { error: `Producto no encontrado: ${productId}` };
    }
    if (product.stock < totalQty) {
      return {
        error: `Stock insuficiente para "${product.name}". Disponible: ${product.stock}, solicitado: ${totalQty}.`
      };
    }
  }

  let total = 0;
  const updatedProducts = [];

  for (const [productId, totalQty] of productQuantities.entries()) {
    const product = state.products.find((p) => p.id === productId);
    product.stock -= totalQty;
    updatedProducts.push(product);

    const subtotal = product.price * totalQty;
    total += subtotal;
    normalizedItems.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity: totalQty,
      subtotal
    });
  }

  const order = {
    id: generateId('ord'),
    buyerName: String(buyerName || 'Comprador').trim(),
    address: String(address || 'Dirección por confirmar').trim(),
    paymentMethod: String(paymentMethod || 'Tarjeta de crédito').trim(),
    items: normalizedItems,
    total,
    status: 'Confirmado',
    createdAt: new Date().toISOString()
  };

  state.orders.unshift(order);
  saveState(state);
  return { order, updatedProducts };
}

export function createPost({ author, content, productId }) {
  let validProductId = null;
  if (productId) {
    if (!state.products.some((p) => p.id === productId)) {
      return { error: 'El producto referenciado no existe.' };
    }
    validProductId = productId;
  }

  const authorName = String(author || 'Usuario').trim();
  const post = {
    id: generateId('post'),
    author: authorName,
    avatar: getInitials(authorName),
    content: String(content).trim(),
    createdAt: new Date().toISOString(),
    likes: 0,
    productId: validProductId,
    comments: []
  };

  state.posts.unshift(post);
  saveState(state);
  return { post };
}

export function likePost(postId) {
  const post = state.posts.find((p) => p.id === postId);
  if (!post) return null;
  post.likes = (post.likes || 0) + 1;
  saveState(state);
  return post;
}

// --- Reels (Short Videos) operations ---

export function createReel({
  title,
  creatorName,
  region,
  category,
  productId,
  videoDataUrl,
  thumbnailEmoji
}) {
  let validProductId = null;
  if (productId) {
    if (!state.products.some((p) => p.id === productId)) {
      return { error: 'El producto referenciado no existe.' };
    }
    validProductId = productId;
  }

  const reel = {
    id: generateId('reel'),
    title: String(title).trim(),
    creatorName: String(creatorName || 'Creador').trim(),
    region: String(region || 'Toda la región').trim() || 'Toda la región',
    category: String(category || 'General').trim() || 'General',
    videoDataUrl: typeof videoDataUrl === 'string' && videoDataUrl.trim() ? videoDataUrl.trim() : null,
    thumbnailEmoji: String(thumbnailEmoji || '🎬').trim() || '🎬',
    productId: validProductId,
    likes: 0,
    views: 0,
    createdAt: new Date().toISOString()
  };

  state.reels.unshift(reel);
  saveState(state);
  return { reel };
}

export function likeReel(reelId) {
  const reel = state.reels.find((r) => r.id === reelId);
  if (!reel) return null;
  reel.likes = (reel.likes || 0) + 1;
  saveState(state);
  return reel;
}

export function viewReel(reelId) {
  const reel = state.reels.find((r) => r.id === reelId);
  if (!reel) return null;
  reel.views = (reel.views || 0) + 1;
  saveState(state);
  return reel;
}
