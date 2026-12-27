# Mis hábitos

Tabla mensual para registrar hábitos, inspirada en un cuaderno: una fila por día, una columna por hábito y un gráfico con los hábitos cumplidos cada día.

## Qué hace

- Marcar y desmarcar hábitos con un toque
- Ver meses anteriores, totales por hábito y el gráfico diario
- Agregar, renombrar, ordenar, colorear, quitar y borrar hábitos
- Acceso con clave y modo claro u oscuro
- Se puede añadir a la pantalla de inicio del celular

## Tecnologías

- **Frontend:** HTML, CSS y JavaScript, sin frameworks
- **Backend:** Cloudflare Workers
- **Base de datos:** Cloudflare D1 (SQLite)

## Archivos

| Archivo | Contenido |
| --- | --- |
| `index.html` | La app que se ve en el navegador |
| `worker.js` | La API, el inicio de sesión y las consultas a D1 |
| `icono.js` | El ícono de la app |
| `wrangler.jsonc` | La configuración de Cloudflare |

## Deploy

1. Importa este repositorio en Cloudflare, en **Workers & Pages**. La base de datos se crea en el primer deploy y las tablas, en la primera visita.
2. En **Settings > Variables & Secrets** del Worker, agrega un secreto llamado `CLAVE`, de al menos 8 caracteres. Es la clave para entrar a la app.

La clave nunca se guarda en este repositorio.
