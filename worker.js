import pagina from "./index.html";
import icono from "./icono.js";

const DIAS_SESION = 180;
const COLORES = ["azul", "celeste", "verde", "amarillo", "naranja", "rojo", "rosa", "morado"];

const json = (x, status = 200, headers = {}) =>
  new Response(JSON.stringify(x), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });
const malo = (texto) => json({ error: texto }, 400);

// ---------- Base de datos ----------
let lista;
const preparar = (db) =>
  (lista ??= db
    .batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS habitos (
        id TEXT PRIMARY KEY, nombre TEXT NOT NULL, orden REAL NOT NULL,
        color TEXT NOT NULL DEFAULT 'azul', archivado INTEGER NOT NULL DEFAULT 0, desde TEXT NOT NULL)`),
      db.prepare(`CREATE TABLE IF NOT EXISTS marcas (
        fecha TEXT NOT NULL, habito TEXT NOT NULL, PRIMARY KEY (fecha, habito))`),
      db.prepare(`CREATE TABLE IF NOT EXISTS intentos (
        ip TEXT PRIMARY KEY, n INTEGER NOT NULL, hasta INTEGER NOT NULL)`),
    ])
    .catch((e) => { lista = undefined; throw e; }));

// ---------- Validación ----------
const esMes = (x) => typeof x === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(x);
const esFecha = (x) => typeof x === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(x);
const esId = (x) => typeof x === "string" && /^[\w-]{1,64}$/.test(x);
const REGLAS = {
  nombre: (v) => typeof v === "string" && v.trim().length > 0 && v.length <= 40,
  orden: Number.isFinite,
  color: (v) => COLORES.includes(v),
  archivado: (v) => typeof v === "boolean",
  desde: esMes,
};
const valido = (h) => h && esId(h.id) && Object.keys(REGLAS).every((k) => REGLAS[k](h[k]));
const insertar = (db, h) =>
  db.prepare("INSERT INTO habitos (id, nombre, orden, color, archivado, desde) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(h.id, h.nombre.trim(), h.orden, h.color, +h.archivado, h.desde);

// ---------- Sesión: cookie firmada con la clave ----------
const texto = new TextEncoder();
const hmac = async (clave, dato) => {
  const k = await crypto.subtle.importKey("raw", texto.encode(clave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const f = await crypto.subtle.sign("HMAC", k, texto.encode(dato));
  return [...new Uint8Array(f)].map((b) => b.toString(16).padStart(2, "0")).join("");
};
const iguales = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};
const conSesion = async (req, clave) => {
  const [, vence, firma] = (req.headers.get("cookie") || "").match(/(?:^|;\s*)sesion=(\d+)\.([0-9a-f]{64})/) || [];
  return !!vence && +vence > Date.now() && iguales(firma, await hmac(clave, "sesion:" + vence));
};

async function entrar(req, env, cuerpo) {
  const ip = req.headers.get("cf-connecting-ip") || "local", ahora = Date.now();
  // Máximo 8 intentos cada 15 minutos por conexión
  const r = await env.DB.prepare(`INSERT INTO intentos (ip, n, hasta) VALUES (?1, 1, ?2)
    ON CONFLICT (ip) DO UPDATE SET n = CASE WHEN hasta < ?3 THEN 1 ELSE n + 1 END,
      hasta = CASE WHEN hasta < ?3 THEN ?2 ELSE hasta END RETURNING n`)
    .bind(ip, ahora + 9e5, ahora).first();
  if (r.n > 8) return json({ error: "Demasiados intentos. Espera 15 minutos." }, 429);
  const dada = typeof cuerpo?.clave === "string" ? cuerpo.clave : "";
  if (!iguales(await hmac(env.CLAVE, "x" + dada), await hmac(env.CLAVE, "x" + env.CLAVE)))
    return json({ error: "Esa clave no es correcta." }, 403);
  await env.DB.prepare("DELETE FROM intentos WHERE ip = ? OR hasta < ?").bind(ip, ahora).run();
  const vence = String(ahora + DIAS_SESION * 864e5);
  return json({ ok: true }, 200, {
    "set-cookie": `sesion=${vence}.${await hmac(env.CLAVE, "sesion:" + vence)}; Path=/; Max-Age=${DIAS_SESION * 86400}; HttpOnly; Secure; SameSite=Strict`,
  });
}

// ---------- API ----------
async function api(req, env, url) {
  const db = env.DB, ruta = `${req.method} ${url.pathname}`;
  if (!env.CLAVE || env.CLAVE.length < 8)
    return json({ error: "Falta configurar el secreto CLAVE (mínimo 8 caracteres) en Cloudflare." }, 503);
  await preparar(db);
  let cuerpo = null;
  if (req.method !== "GET" && req.method !== "DELETE") {
    try { cuerpo = await req.json(); } catch { return malo("Datos no válidos"); }
  }
  if (ruta === "POST /api/entrar") return entrar(req, env, cuerpo);
  if (!(await conSesion(req, env.CLAVE))) return json({ error: "Inicia sesión" }, 401);

  if (ruta === "GET /api/datos") {
    const mes = url.searchParams.get("mes");
    if (!esMes(mes)) return malo("Mes no válido");
    const [h, m] = await db.batch([
      db.prepare("SELECT * FROM habitos ORDER BY orden, id"),
      db.prepare("SELECT fecha, habito FROM marcas WHERE fecha BETWEEN ?1 || '-01' AND ?1 || '-31'").bind(mes),
    ]);
    const dias = {};
    for (const x of m.results) (dias[+x.fecha.slice(8)] ??= {})[x.habito] = true;
    return json({ habitos: h.results.map((x) => ({ ...x, archivado: !!x.archivado })), dias });
  }

  // cambios: [[fecha, habito, true|false], ...]
  if (ruta === "PUT /api/marcas") {
    const c = cuerpo?.cambios;
    if (!Array.isArray(c) || c.length > 500 || !c.every((x) => Array.isArray(x) && esFecha(x[0]) && esId(x[1]) && typeof x[2] === "boolean"))
      return malo("Marcas no válidas");
    const j = JSON.stringify(c.map(([f, h, v]) => [f, h, +v]));
    await db.batch([
      db.prepare(`INSERT OR IGNORE INTO marcas (fecha, habito)
        SELECT value ->> 0, value ->> 1 FROM json_each(?)
        WHERE value ->> 2 = 1 AND value ->> 1 IN (SELECT id FROM habitos)`).bind(j),
      db.prepare(`DELETE FROM marcas WHERE (fecha, habito) IN
        (SELECT value ->> 0, value ->> 1 FROM json_each(?) WHERE value ->> 2 = 0)`).bind(j),
    ]);
    return json({ ok: true });
  }

  if (ruta === "POST /api/habitos") {
    const h = { ...cuerpo, id: crypto.randomUUID(), archivado: false };
    if (!valido(h)) return malo("Hábito no válido");
    await insertar(db, h).run();
    return json({ ok: true });
  }

  // ids: todos los hábitos en su nuevo orden. Se guarda completo de una vez,
  // así dos hábitos nunca quedan con la misma posición.
  if (ruta === "PUT /api/orden") {
    const ids = cuerpo?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every(esId)) return malo("Orden no válido");
    await db.prepare(`UPDATE habitos SET orden = (SELECT key + 1 FROM json_each(?1) WHERE value = habitos.id)
      WHERE id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids)).run();
    return json({ ok: true });
  }

  const id = url.pathname.match(/^\/api\/habitos\/([\w-]{1,64})$/)?.[1];
  if (id && req.method === "PATCH") {
    const campos = Object.keys(REGLAS).filter((k) => cuerpo && k in cuerpo);
    if (!campos.length || !campos.every((k) => REGLAS[k](cuerpo[k]))) return malo("Cambio no válido");
    await db.prepare(`UPDATE habitos SET ${campos.map((k) => k + " = ?").join(", ")} WHERE id = ?`)
      .bind(...campos.map((k) => (k === "archivado" ? +cuerpo[k] : cuerpo[k])), id).run();
    return json({ ok: true });
  }
  if (id && req.method === "DELETE") {
    await db.batch([
      db.prepare("DELETE FROM marcas WHERE habito = ?").bind(id),
      db.prepare("DELETE FROM habitos WHERE id = ?").bind(id),
    ]);
    return json({ ok: true });
  }

  // Solo con la app vacía, para no mezclar ni pisar datos
  if (ruta === "POST /api/importar") {
    const { habitos: H, marcas: M } = cuerpo || {};
    if (!Array.isArray(H) || !H.length || H.length > 40 || !H.every(valido) || !Array.isArray(M) || !M.every((x) => Array.isArray(x) && esFecha(x[0]) && esId(x[1])))
      return malo("Ese archivo no es un respaldo válido.");
    if (await db.prepare("SELECT 1 FROM habitos LIMIT 1").first()) return malo("Ya tienes hábitos creados.");
    await db.batch([
      ...H.map((h) => insertar(db, h)),
      db.prepare(`INSERT OR IGNORE INTO marcas (fecha, habito) SELECT value ->> 0, value ->> 1 FROM json_each(?)`).bind(JSON.stringify(M)),
    ]);
    return json({ ok: true });
  }
  return json({ error: "No existe" }, 404);
}

const MANIFIESTO = {
  name: "Mis hábitos", short_name: "Hábitos", lang: "es", start_url: "/", display: "standalone",
  background_color: "#ffffff", theme_color: "#ffffff",
  icons: [{ src: "/icono.png", sizes: "512x512", type: "image/png" }],
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) {
      try { return await api(req, env, url); }
      catch (e) { console.error(e); return json({ error: "Error del servidor" }, 500); }
    }
    if (url.pathname === "/icono.png")
      return new Response(Uint8Array.from(atob(icono), (c) => c.charCodeAt(0)), {
        headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" },
      });
    if (url.pathname === "/manifest.json") return json(MANIFIESTO);
    if (url.pathname !== "/") return new Response("No existe", { status: 404 });
    return new Response(pagina, {
      headers: {
        "content-type": "text/html; charset=utf-8", "cache-control": "no-cache",
        "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer",
        "x-robots-tag": "noindex",
      },
    });
  },
};
