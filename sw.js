// sw.js - Service Worker Optimizado para TPV Hostelería
// Versión PRO con cache inteligente y sincronización offline

const CACHE_VERSION = 'v1.2.0';
const CACHE_NAME = `tpv-hosteleria-${CACHE_VERSION}`;
const DATA_CACHE_NAME = `tpv-data-${CACHE_VERSION}`;

// Recursos esenciales que SIEMPRE deben estar en cache
const CORE_CACHE_FILES = [
    './',
    './index.html',
    './styles.css',
    './script.js',
    './DatabaseManager.js',
    './manifest.json',
    // Iconos principales
    './icons/icon-192x192.png',
    './icons/icon-512x512.png'
];

// Recursos secundarios (iconos adicionales)
const SECONDARY_CACHE_FILES = [
    './icons/icon-72x72.png',
    './icons/icon-96x96.png',
    './icons/icon-128x128.png',
    './icons/icon-144x144.png',
    './icons/icon-152x152.png',
    './icons/icon-384x384.png'
];

// URLs externas permitidas para cache
const EXTERNAL_CACHE_URLS = [
    'https://fonts.googleapis.com/',
    'https://fonts.gstatic.com/'
];

// ============================================
// INSTALACIÓN - Cache inicial
// ============================================
self.addEventListener('install', event => {
    console.log('🚀 TPV Service Worker: Instalando versión', CACHE_VERSION);

    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                // Primero cachear recursos críticos
                console.log('📦 Cacheando recursos críticos...');
                return cache.addAll(CORE_CACHE_FILES)
                    .then(() => {
                        // Luego intentar cachear recursos secundarios sin bloquear
                        console.log('📦 Cacheando recursos secundarios...');
                        return Promise.allSettled(
                            SECONDARY_CACHE_FILES.map(url =>
                                cache.add(url).catch(err =>
                                    console.warn(`⚠️ Recurso secundario no disponible: ${url}`)
                                )
                            )
                        );
                    });
            })
            .then(() => {
                console.log('✅ TPV instalado correctamente');
                // Forzar activación inmediata
                return self.skipWaiting();
            })
            .catch(err => {
                console.error('❌ Error en instalación:', err);
            })
    );
});

// ============================================
// ACTIVACIÓN - Limpieza de caches antiguos
// ============================================
self.addEventListener('activate', event => {
    console.log('⚡ TPV Service Worker: Activando versión', CACHE_VERSION);

    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cacheName => {
                    // Eliminar caches de versiones anteriores
                    if (cacheName !== CACHE_NAME && cacheName !== DATA_CACHE_NAME) {
                        console.log('🗑️ Eliminando cache antiguo:', cacheName);
                        return caches.delete(cacheName);
                    }
                })
            );
        }).then(() => {
            // Tomar control de todos los clientes inmediatamente
            console.log('✅ TPV Service Worker activo y controlando todas las páginas');
            return self.clients.claim();
        })
    );
});

// ============================================
// FETCH - Estrategias de cache inteligentes
// ============================================
self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);

    if (url.protocol === 'chrome-extension:' ||
        url.protocol === 'moz-extension:' ||
        url.protocol === 'ms-browser-extension:') {
        return;
    }

    // Ignorar peticiones que no son HTTP/HTTPS
    if (!url.protocol.startsWith('http')) {
        return;
    }

    // RESTO DEL CÓDIGO CONTINÚA IGUAL...
    // Ignorar peticiones que no sean GET
    if (request.method !== 'GET') {
        return;
    }

    // Ignorar peticiones que no sean GET
    if (request.method !== 'GET') {
        return;
    }

    // Estrategia para recursos estáticos (Cache First)
    if (isStaticResource(url)) {
        event.respondWith(
            caches.match(request)
                .then(response => {
                    if (response) {
                        // Actualizar cache en background si es HTML o JS
                        if (isHTMLorJS(url)) {
                            fetchAndUpdateCache(request);
                        }
                        return response;
                    }
                    // Si no está en cache, buscar en red y cachear
                    return fetchAndCache(request, CACHE_NAME);
                })
                .catch(() => {
                    // Si falla todo, devolver página offline básica
                    if (request.headers.get('accept').includes('text/html')) {
                        return createOfflineResponse();
                    }
                })
        );
        return;
    }

    // Estrategia para fuentes externas (Cache with Network Fallback)
    if (isExternalFont(url)) {
        event.respondWith(
            caches.match(request)
                .then(response => response || fetchAndCache(request, CACHE_NAME))
                .catch(() => {
                    console.warn('⚠️ Fuente no disponible offline:', url.href);
                })
        );
        return;
    }

    // Estrategia para API/datos (Network First con timeout)
    if (isAPIRequest(url)) {
        event.respondWith(
            networkFirstWithTimeout(request, 3000)
                .catch(() => {
                    // Si es una petición de datos, devolver respuesta vacía
                    return new Response(
                        JSON.stringify({
                            offline: true,
                            message: 'Modo offline - Los datos se sincronizarán cuando vuelva la conexión'
                        }),
                        { headers: { 'Content-Type': 'application/json' } }
                    );
                })
        );
        return;
    }

    // Default: Network First
    event.respondWith(
        fetch(request)
            .then(response => {
                // Solo cachear respuestas exitosas
                if (response.status === 200) {
                    const responseToCache = response.clone();
                    caches.open(CACHE_NAME)
                        .then(cache => cache.put(request, responseToCache));
                }
                return response;
            })
            .catch(() => caches.match(request))
    );
});

// ============================================
// SINCRONIZACIÓN EN BACKGROUND
// ============================================
self.addEventListener('sync', event => {
    console.log('🔄 Sincronización en background iniciada');

    if (event.tag === 'sync-ventas') {
        event.waitUntil(
            syncVentasPendientes()
                .then(() => {
                    console.log('✅ Ventas sincronizadas');
                    // Notificar al usuario
                    return self.registration.showNotification('TPV Sincronizado', {
                        body: 'Las ventas pendientes se han sincronizado correctamente',
                        icon: './icons/icon-192x192.png',
                        badge: './icons/icon-72x72.png',
                        vibrate: [200, 100, 200]
                    });
                })
                .catch(err => {
                    console.error('❌ Error sincronizando ventas:', err);
                })
        );
    }
});

// ============================================
// NOTIFICACIONES PUSH
// ============================================
self.addEventListener('push', event => {
    const options = {
        body: event.data ? event.data.text() : 'Nueva actualización disponible',
        icon: './icons/icon-192x192.png',
        badge: './icons/icon-72x72.png',
        vibrate: [200, 100, 200],
        data: {
            dateOfArrival: Date.now(),
            primaryKey: 1
        },
        actions: [
            {
                action: 'explore',
                title: 'Ver ahora',
                icon: './icons/icon-72x72.png'
            },
            {
                action: 'close',
                title: 'Cerrar',
                icon: './icons/icon-72x72.png'
            }
        ]
    };

    event.waitUntil(
        self.registration.showNotification('TPV Hostelería Pro', options)
    );
});

// ============================================
// MENSAJES DEL CLIENTE
// ============================================
self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        console.log('⏩ Forzando activación del nuevo Service Worker');
        self.skipWaiting();
    }

    if (event.data && event.data.type === 'CHECK_UPDATE') {
        checkForUpdates();
    }
});

// ============================================
// FUNCIONES AUXILIARES
// ============================================

function isStaticResource(url) {
    const staticExtensions = ['.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.ico', '.json'];
    return staticExtensions.some(ext => url.pathname.endsWith(ext));
}

function isHTMLorJS(url) {
    return url.pathname.endsWith('.html') || url.pathname.endsWith('.js');
}

function isExternalFont(url) {
    return EXTERNAL_CACHE_URLS.some(externalUrl => url.href.includes(externalUrl));
}

function isAPIRequest(url) {
    return url.pathname.includes('/api/') || url.pathname.includes('/data/');
}

async function fetchAndCache(request, cacheName) {
    const response = await fetch(request);

    // Solo cachear respuestas exitosas
    if (response.status === 200) {
        const responseToCache = response.clone();
        const cache = await caches.open(cacheName);
        await cache.put(request, responseToCache);
    }

    return response;
}

async function fetchAndUpdateCache(request) {
    try {
        const response = await fetch(request);
        if (response.status === 200) {
            const cache = await caches.open(CACHE_NAME);
            cache.put(request, response.clone());

            // Notificar a los clientes si hay actualización
            const clients = await self.clients.matchAll();
            clients.forEach(client => {
                client.postMessage({
                    type: 'CACHE_UPDATED',
                    url: request.url
                });
            });
        }
    } catch (err) {
        console.log('⚠️ No se pudo actualizar cache en background:', request.url);
    }
}

async function networkFirstWithTimeout(request, timeout) {
    return Promise.race([
        fetch(request),
        new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Timeout')), timeout)
        )
    ]);
}

function createOfflineResponse() {
    const html = `
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>TPV Offline</title>
            <style>
                body {
                    background: #0a0a0a;
                    color: #e0e0e0;
                    font-family: 'Inter', sans-serif;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    height: 100vh;
                    margin: 0;
                }
                .offline-container {
                    text-align: center;
                    padding: 40px;
                    background: rgba(30, 30, 30, 0.9);
                    border-radius: 20px;
                    border: 1px solid rgba(255, 107, 107, 0.3);
                }
                h1 {
                    color: #ff6b6b;
                    font-size: 3em;
                    margin-bottom: 20px;
                }
                p {
                    color: #888;
                    font-size: 1.2em;
                }
                button {
                    margin-top: 20px;
                    padding: 15px 30px;
                    background: linear-gradient(135deg, #ff6b6b, #ffa502);
                    color: white;
                    border: none;
                    border-radius: 10px;
                    font-size: 1.1em;
                    cursor: pointer;
                }
            </style>
        </head>
        <body>
            <div class="offline-container">
                <h1>📡 Modo Offline</h1>
                <p>El TPV está funcionando sin conexión</p>
                <p>Todas las operaciones se guardarán localmente</p>
                <button onclick="location.reload()">🔄 Reintentar</button>
            </div>
        </body>
        </html>
    `;

    return new Response(html, {
        headers: { 'Content-Type': 'text/html' }
    });
}

async function syncVentasPendientes() {
    // Esta función se comunicaría con tu backend cuando lo implementes
    // Por ahora solo simula la sincronización
    console.log('🔄 Sincronizando ventas pendientes con el servidor...');

    // Aquí irá la lógica para:
    // 1. Obtener ventas pendientes de IndexedDB
    // 2. Enviarlas al servidor
    // 3. Marcarlas como sincronizadas

    return Promise.resolve();
}

async function checkForUpdates() {
    try {
        const response = await fetch('./version.json');
        const data = await response.json();

        if (data.version !== CACHE_VERSION) {
            const clients = await self.clients.matchAll();
            clients.forEach(client => {
                client.postMessage({
                    type: 'UPDATE_AVAILABLE',
                    version: data.version
                });
            });
        }
    } catch (err) {
        console.log('⚠️ No se pudo verificar actualizaciones');
    }
}

console.log('✅ TPV Service Worker cargado - Versión:', CACHE_VERSION);