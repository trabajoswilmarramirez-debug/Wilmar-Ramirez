# 🛍️ VivoMarket — Red Social, Transmisiones en Vivo y Live Commerce

**VivoMarket** es una aplicación web estilo red social (inspirada en Facebook) que integra **transmisiones en vivo**, **publicaciones sociales**, **Marketplace**, **carrito de compras**, **checkout**, **autenticación de usuarios** y **auditoría de integridad de la base de datos**.

---

## 🤝 Arquitectura Multi-Agente (División del Trabajo)

El proyecto fue construido de forma paralela y coordinada por **3 agentes especializados**:

| Agente | Especialidad | Archivos a cargo | Responsabilidades principales |
| :--- | :--- | :--- | :--- |
| **Agente 1** | Backend, Tiempo Real, Autenticación y BD | `server.js`, `data/` | API REST, eventos en tiempo real (SSE/chat/reacciones), persistencia de datos, autenticación por Bearer Token (`/api/auth/*`) y validador de integridad de la base de datos (`/api/db/validate`). |
| **Agente 2** | Frontend Social, UI y En Vivo | `public/index.html`, `public/css/styles.css`, `public/js/live.js` | Interfaz estilo red social, feed de publicaciones, reproductor y transmisión en vivo con cámara/chat en directo, producto fijado en pantalla y modal de autenticación. |
| **Agente 3** | E-Commerce, Panel de Vendedor e Integración | `public/js/commerce.js`, `public/js/app.js`, `README.md` | Estado global (`AppState`), `apiFetch` con token automático, flujo de Login/Registro/Logout, Marketplace con filtros y búsqueda, carrito persistente en `localStorage`, checkout, pedidos, Panel de Vendedor con fijado en vivo y tarjeta de validación de BD. |

---

## 📁 Estructura de Carpetas

```text
vivomarket-app/
├── server.js               # Servidor HTTP/Express, API REST, auth y tiempo real
├── package.json            # Dependencias y scripts de inicio
├── README.md               # Documentación del proyecto
├── data/                   # Almacenamiento persistente de la base de datos
└── public/
    ├── index.html          # Estructura SPA (Feed, En Vivo, Marketplace, Vendedor, Pedidos)
    ├── css/
    │   └── styles.css      # Estilos generales, tarjetas, modales, drawer y tema visual
    └── js/
        ├── app.js          # Estado global, apiFetch, autenticación, pestañas y toasts
        ├── live.js         # Feed social, transmisiones en vivo, chat y reacciones
        └── commerce.js     # Marketplace, carrito, checkout, pedidos, Panel de Vendedor y validador BD
```

---

## 🚀 Cómo ejecutarlo en Antigravity

1. Abre una terminal en el directorio del proyecto:
   ```bash
   cd vivomarket-app
   ```
2. Inicia el servidor:
   ```bash
   node server.js
   ```
   *(También puedes usar `npm start` si está configurado en `package.json`.)*
3. Abre en tu navegador:
   ```text
   http://localhost:3000
   ```

---

## 🔐 Autenticación y Cuenta Demo

VivoMarket utiliza autenticación basada en token (`Authorization: Bearer <token>`), almacenado en el navegador bajo la clave `localStorage['vivomarket_token']`.

### Cuenta Demo preconfigurada
- **Correo:** `wilmar@vivomarket.com`
- **Contraseña:** `123456`

Si realizas una acción protegida (como publicar un producto, fijarlo en un En Vivo o confirmar un pedido) sin sesión iniciada, `window.apiFetch` detecta la respuesta `401 Unauthorized`, muestra un aviso y abre automáticamente el modal de inicio de sesión (`#auth-modal`).

### Endpoints de Autenticación

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Registra un nuevo usuario (`name`, `email`, `password`) y devuelve `{ token, user }`. |
| `POST` | `/api/auth/login` | Inicia sesión con `email` y `password`, devolviendo `{ token, user }`. |
| `GET` | `/api/auth/me` | Verifica el token enviado en `Authorization: Bearer <token>` y devuelve el usuario actual. |
| `POST` | `/api/auth/logout` | Invalida la sesión activa en el servidor. |

---

## 🛡️ Validador de Integridad de la Base de Datos

VivoMarket incluye un endpoint de auditoría para comprobar la consistencia e integridad de los datos almacenados:

- **Endpoint:** `GET /api/db/validate`
- **Qué verifica:** Integridad del esquema y conteo de registros en tiempo real para:
  - 👥 **Usuarios** (`users`)
  - 🛍️ **Productos** (`products`)
  - 📺 **Transmisiones en Vivo** (`streams`)
  - 📝 **Publicaciones** (`posts`)
  - 📦 **Pedidos** (`orders`)
- **Acceso desde la interfaz:** En la pestaña **Panel de Vendedor** (`studio`), haz clic en el botón **«🛡️ Validar Base de Datos»** para ejecutar el diagnóstico y ver el resumen directamente en pantalla.

---

## ✨ Funcionalidades Principales

- **Feed Social:** Publicaciones con productos etiquetados y búsqueda global en tiempo real.
- **Videos Cortos (Reels):** Clips cortos vinculados a productos del catálogo, conteo de vistas y enlaces compartibles directos (`?reel=<id>`).
- **Transmisiones en Vivo (Live Commerce):** Chat en vivo, selección de transmisiones activas, invitación universal (`?live=<id>`) y productos fijados con compra rápida.
- **Marketplace:** Filtros por categoría, buscador global, control de stock y botones *Agregar al carrito* y *Comprar ya*.
- **Carrito y Checkout:** Drawer lateral persistente en `localStorage`, ajuste de cantidades, cálculo de total y confirmación de pedidos (`POST /api/orders`).
- **Panel de Vendedor:** Estadísticas rápidas (incluyendo Videos Cortos y vistas totales), publicación de nuevos productos (`POST /api/products`), fijado de productos en el En Vivo (`POST /api/streams/:id/pin`), acceso rápido *Crear Video Corto* y auditoría de BD (`GET /api/db/validate`).
- **Historial de Pedidos:** Consulta detallada de todas las compras confirmadas.

---

## 🌍 Cómo llevar VivoMarket a toda la región (Internet público)

Puedes compartir tus transmisiones en vivo, videos cortos y tienda con otras personas en tres niveles de alcance:

### 1. Acceso inmediato en Wi-Fi local (misma red)
Ideal para pruebas rápidas con celulares o computadores conectados al mismo router:
1. Inicia el servidor con `node server.js`.
2. Abre cualquier En Vivo o Video Corto y haz clic en **Compartir / Invitar**: VivoMarket consulta `/api/network-info` y genera automáticamente tu enlace local:
   ```text
   http://<IP_LOCAL>:3000/?live=<ID>
   http://<IP_LOCAL>:3000/?reel=<ID>
   ```
3. También puedes enviarlo directo por **WhatsApp** desde el modal de compartir. *(Asegúrate de permitir el puerto `3000` en el firewall local si Windows lo solicita.)*

### 2. Túnel público instantáneo (compartir en Internet sin configurar servidores)
Para que cualquier persona en tu ciudad o país entre desde sus datos móviles en segundos:
1. Con `node server.js` corriendo en el puerto `3000`, ejecuta en otra terminal **Cloudflare Tunnel**:
   ```bash
   cloudflared tunnel --url http://localhost:3000
   ```
2. Cloudflare te entregará una URL HTTPS pública (`https://xxxx.trycloudflare.com`).
3. Abre esa URL en tu navegador y comparte los enlaces `?live=<ID>` o `?reel=<ID>` por WhatsApp o redes sociales. Al usar HTTPS, los navegadores móviles permiten activar cámara y micrófono sin restricciones.

### 3. Despliegue en producción + Streaming masivo regional
Cuando quieras operar VivoMarket 24/7 para cientos o miles de compradores simultáneos:
- **Alojamiento de la aplicación web y API:** Despliega este repositorio en plataformas PaaS con HTTPS automático como **Render**, **Railway** o **Fly.io** (configurando la variable de entorno `PORT` y una base de datos persistente como PostgreSQL o volumen persistente).
- **Video en vivo y Reels a gran escala:** Conecta un servicio especializado de streaming de baja latencia y CDN global como **Cloudflare Stream**, **Mux** o **Livepeer** para transmitir video HD desde el celular del vendedor hacia miles de espectadores concurrentes sin saturar el servidor Node.js.
