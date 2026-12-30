# Habit Tracker

Una app web para registrar hábitos diarios, pensada para el celular. Nació de una tabla que llevaba a mano en un cuaderno: una fila por día, una columna por hábito y un gráfico al costado con los hábitos cumplidos.

### [▶ Probar la demo](https://italosilva-code.github.io/habit-tracker/)

La demo funciona en el navegador, sin registrarse. Usa datos ficticios y se reinicia al recargar, así que puedes tocar todo.

[![La tabla del mes, el editor de hábitos y el modo oscuro](capturas/app.png)](https://italosilva-code.github.io/habit-tracker/)

## Qué se puede hacer

- **Marcar hábitos con un toque**, hoy o en días anteriores
- **Ver el avance del mes** en un gráfico diario y con el total de cada hábito
- **Personalizar los hábitos:** nombre, color y orden
- **Quitar un hábito sin perder su historial**, recuperarlo después o borrarlo por completo
- **Usarla como app** desde la pantalla de inicio del celular, en modo claro u oscuro

## Tecnologías

| Parte | Tecnología |
| --- | --- |
| Frontend | HTML, CSS y JavaScript, sin frameworks |
| Backend | Cloudflare Workers |
| Base de datos | Cloudflare D1 (SQLite) |
| Deploy | Automático desde GitHub con cada `push` |

## Cómo funciona

```mermaid
flowchart LR
  A[Navegador] -->|API REST| B[Cloudflare Worker]
  B -->|SQL| C[(Base de datos D1)]
```

El Worker entrega la página y expone una API para leer el mes, guardar marcas y administrar los hábitos.

### Decisiones técnicas

- **Respuesta inmediata:** la casilla se pinta al tocarla y el cambio se guarda en segundo plano. Si el guardado falla, la app avisa.
- **Orden de los hábitos en una sola operación:** al mover un hábito se guarda la lista completa. Antes se intercambiaban dos posiciones por separado y, con toques rápidos, dos hábitos podían quedar en la misma y trabarse.
- **Acceso con clave:** la sesión usa una cookie firmada con HMAC que JavaScript no puede leer, y hay un límite de intentos por conexión.
- **Validación en el servidor:** la API revisa cada dato y usa consultas SQL con parámetros.

### La demo

La carpeta `docs/` tiene la misma interfaz, pero reemplaza la API por una versión en memoria. No se conecta a la base de datos ni a la app real.

## Estructura

```
├── index.html       Interfaz de la app
├── worker.js        API, inicio de sesión y consultas a la base de datos
├── icono.js         Ícono de la app
├── wrangler.jsonc   Configuración de Cloudflare
├── docs/            Demo con datos ficticios (GitHub Pages)
└── capturas/        Imágenes de este README
```

## Instalación

Necesitas [Node.js](https://nodejs.org) y, para publicarla, una cuenta de Cloudflare.

**En tu computadora**

1. Clona el repositorio:

   ```bash
   git clone https://github.com/italosilva-code/habit-tracker.git
   cd habit-tracker
   ```

2. Crea un archivo `.dev.vars` con una clave de prueba de al menos 8 caracteres. No lo subas a GitHub.

   ```
   CLAVE="una-clave-de-prueba"
   ```

3. Inicia la app y abre la dirección que aparece en la terminal:

   ```bash
   npx wrangler dev
   ```

**En Cloudflare**

1. Importa el repositorio desde **Workers & Pages**, con el nombre `mis-habitos`. La base de datos se crea en el primer deploy.
2. En **Settings > Variables & Secrets**, agrega un secreto llamado `CLAVE`. Será la clave para entrar a la app.

## Próximos pasos

- [ ] Agrupar los hábitos en categorías con su propio color

## Autor

**Italo Silva**, estudiante de Ingeniería de Sistemas · [@italosilva-code](https://github.com/italosilva-code)
