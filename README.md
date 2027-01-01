<p align="center"><img src="docs/img/logo.png" alt="Logo de ColegasCo" width="120"></p>

# ColegasCo

Plataforma de pequeñas apps para compañeros de piso y amigos, con una misma cuenta, una misma
interfaz y un único frontend (PWA). La primera pantalla es la lista de **grupos** (casa, amigos, viaje…);
al entrar en un grupo aparecen las apps (cesta, gastos, favores, viajes, contadores), cada una con los datos de ese grupo.
Los grupos se comparten por invitación.

<p align="center">
  <img src="docs/img/panel.jpg" alt="Panel de apps de un grupo" width="19%">
  <img src="docs/img/notas.jpg" alt="NotasCo: listas del grupo" width="19%">
  <img src="docs/img/gastos.jpg" alt="GastosCo: gastos compartidos" width="19%">
  <img src="docs/img/favores.jpg" alt="FavoresCo: favores y puntuación" width="19%">
  <img src="docs/img/viaje.jpg" alt="ViajesCo: resumen del viaje con mapa" width="19%">
  <img src="docs/img/contadores.jpg" alt="ContadoresCo: contadores compartidos" width="19%">
</p>

| App | Estado |
|---|---|
| 🧺 **NotasCo** — listas (supermercado, frutería, tareas…) y notas (markdown) compartidas | funcional |
| 💸 **GastosCo** — gastos compartidos (estilo Splitwise/Tricount) | funcional |
| 🤝 **FavoresCo** — favores entre amigos, con puntuación manual o por IA | funcional |
| ✈️ **ViajesCo** — planes de viaje en grupo | funcional |
| 🔢 **ContadoresCo** — contadores compartidos (rondas, vidas de un juego…) | funcional |

## Estructura (npm workspaces)

| Paquete | Descripción |
|---|---|
| `apps/web` | React + Vite + PWA. Login, grupos, y un módulo por app en `src/apps/<app>/`. Datos locales en IndexedDB (Dexie). |
| `apps/api` | Fastify + PostgreSQL. Una sola API/BD; los grupos son independientes de las apps y cada tabla de datos (items, gastos, favores) cuelga de `group_id`. Migraciones en `apps/api/sql`. |
| `packages/shared` | Tipos y esquemas zod compartidos (`APP_IDS`, contrato de la API). |
| `deploy/` | Dockerfiles, Caddyfile (HTTPS automático) y compose de producción. |

## Versión

La versión de la app (formato `AA.MM.NN`: año y mes del commit y un consecutivo de 01 a 99 que vuelve a 01 cada mes) está en `packages/shared/src/version.ts` y se muestra en el menú de usuario.

## Marca e iconos

- Los logos están en `apps/web/src/assets/logos/` (el de la plataforma y uno por app) y cada app tiene su color en `apps/web/src/apps/registry.tsx`.
- Los colores de acento son libres: `color.ts` calcula el color del texto sobre cada uno (claro u oscuro, según el contraste WCAG) y una variante legible del color para usarlo como texto, en modo claro y oscuro.
- Los iconos de la PWA (192, 512, *maskable*, Apple y favicon) se generan a partir de las imágenes originales:
  `python3 apps/web/scripts/generate-icons.py <carpeta con los PNG>` (requiere Pillow).
- El service worker precachea los logos para que la app se vea igual sin conexión.

## Añadir una app nueva

1. Añade su id a `APP_IDS` en `packages/shared/src/index.ts`.
2. Crea su módulo en `apps/web/src/apps/<id>/` con un componente de contenido de grupo (rutas `/g/:id/<id>`).
3. Regístrala en `apps/web/src/apps/registry.tsx` (nombre, logo, color, `Content`, y opcionalmente `Badge` y `Settings`).
   Grupos, invitaciones, miembros, ajustes y tema de color vienen gratis; la app aparece sola en cada grupo.
4. Si necesita datos propios, añade tablas/rutas en la API (como hace CestaCo con `items`).

## GastosCo: cómo funciona

- Pestañas **Gastos** (lista local-first con botón de sincronizar, como CestaCo) y **Saldos**.
- Un gasto: descripción, importe, categoría, fecha, quién pagó y entre quiénes se reparte (a partes iguales).
- Todo se calcula en **céntimos enteros**; los céntimos sobrantes se reparten de forma determinista, así que
  todos los dispositivos calculan exactamente los mismos saldos.
- **Saldar deudas** propone el mínimo de transferencias: exacto (programación dinámica sobre subconjuntos) hasta
  18 personas con saldo; voraz a partir de ahí. "Pagado" registra la transferencia como un gasto de pago.
- La lógica está en `packages/shared/src/gastoco.ts` con tests: `npm test -w @colegasco/shared`.

## FavoresCo: cómo funciona

- Pestañas **Favores** (lista local-first con sincronización automática) y **Ranking** (clasificación de amistad + sorteo de la próxima tarea).
- Un favor: descripción, **quién lo hizo** (una o varias personas; cada una recibe los puntos; un favor siempre afecta al grupo), fecha y puntuación de **−10 a +10**.
- La puntuación es **manual** (deslizador) o la pone una **IA**, que además escribe un comentario y le asigna un mote a quien hizo el favor (solo si lo hizo una persona).
- **Ranking**: suma de puntos por persona; el sorteo reparte la próxima tarea con probabilidad **inversa** a los puntos (`packages/shared/src/favorco.ts`, con tests).

### Funciones con IA

Sirven para puntuar favores y para auto-completar itinerarios en ViajesCo. Hay dos formas de tenerlas:

**IA incluida** (recomendada: los grupos no configuran nada). Se activa con una clave en el `.env` del servidor, que paga quien lo administra:

| Variable | Qué es |
|---|---|
| `AI_API_KEY` | Clave de OpenAI o de Anthropic. Vacía = sin IA incluida. |
| `AI_PROVIDER` | `openai` (por defecto) o `anthropic` (Claude). |
| `AI_MODEL` | Opcional. Por defecto `gpt-6-luna` o `claude-haiku-5-5`. |
| `AI_MONTHLY_FAVORS`, `AI_MONTHLY_PLANS` | Tope de usos de **cada grupo** al mes (por defecto 200 favores y 20 itinerarios; `0` lo desactiva). Los intentos fallidos no cuentan. |

Después de cambiar el `.env`: `dc up -d`. Pon también un límite de gasto en la cuenta del proveedor: el tope es por grupo, no global.
Los errores de clave, modelo o cuota se ven en `dc logs api` («IA incluida: error del proveedor»).

**Clave propia** (opcional; por defecto está marcada la IA de ColegasCo). Tiene prioridad sobre la incluida y no tiene tope mensual; al volver a la de ColegasCo se borra. El **creador del grupo** la configura en *Ajustes → Funciones con IA → Mi propia clave API* (endpoint, modelo y clave de una API **compatible con OpenAI**: OpenAI, OpenRouter, Groq, Mistral…).

- La clave de un grupo se guarda **cifrada** (AES-256-GCM) en la base de datos y **nunca se envía a ningún cliente**: la llamada al LLM la hace el servidor.
  Requiere `SECRETS_KEY` en el `.env` del servidor (`openssl rand -hex 32`). **Guárdala**: si cambia, hay que volver a introducir las claves.
- Al puntuar se envía al proveedor la descripción del favor, el nombre del grupo y los **nombres de usuario** de las personas implicadas (y los últimos favores de quien lo hizo, para el mote).
- Cada sesión puede puntuar como máximo 30 favores por hora (la cuota es de quien pone la clave).
- **Protección SSRF**: como el endpoint lo elige un usuario, el servidor solo conecta por **HTTPS al puerto 443 de direcciones públicas**; rechaza IPs internas, localhost y redirecciones, y lo comprueba sobre la IP real de la conexión (a prueba de DNS rebinding).
  Si quieres usar un modelo **local** (p. ej. Ollama en tu red) pon `LLM_ALLOW_PRIVATE=1` en la API: **desactiva esa protección**, úsalo solo si sabes lo que haces.
- Un favor puntuado por IA solo se vuelve a evaluar si cambias la descripción o quién lo hizo.

## ViajesCo: cómo funciona

- Lista de viajes del grupo (emoji, nombre, destino, fechas, descripción). Cada viaje tiene tres pestañas:
  **Resumen** (días, actividades y reservas por tipo, tareas con responsable y etiqueta, e ideas), **Itinerario** (un bloque por día; las actividades se crean
  nuevas o desde una idea) y **Reservas** (transportes, alojamientos y otros, con código, proveedor y adjuntos).
- Viaje, tareas, ideas, actividades y reservas son "documentos" de una única tabla (`trip_docs`) con el mismo sync local-first que el resto (LWW, borrado lógico).
- **Portada con foto**: al crear un viaje la app busca en Unsplash una foto con su nombre y la usa de portada (se puede cambiar en los ajustes del viaje).
  Necesita `UNSPLASH_ACCESS_KEY` en el `.env` (clave gratuita en https://unsplash.com/developers; la cuenta de demostración permite 50 búsquedas/hora, por eso el servidor guarda
  en caché cada búsqueda 6 h y limita 30/h por sesión). Sin clave todo funciona, solo que no hay fotos. Las fotos se enlazan desde `images.unsplash.com` con atribución al autor, como exigen sus condiciones.
- **Auto-completar itinerario con IA**: si el grupo tiene IA (la incluida o su propia clave, la misma de FavoresCo), la pestaña Itinerario muestra un botón al final. El servidor envía al LLM el itinerario actual
  (mismo JSON que la exportación, sin coordenadas; el nombre, la descripción y los títulos de los días indican el destino de cada día) y añade las actividades e ideas nuevas que proponga, más un título corto para los días que no tengan. Las coordenadas que devuelve el modelo son aproximadas. Máx. 10 usos por hora y sesión.
- Los **adjuntos** (PDF o imagen, máx. 5 MB, 5 por reserva) se suben al servidor (`trip_files`, en Postgres) y solo los ven los miembros del grupo. Subirlos requiere conexión.

## ContadoresCo: cómo funciona

- Cada tarjeta es un contador **simple** (un número común) o **por persona** (un número por miembro, con 👑 para quien va en cabeza), con valor inicial y botón de reiniciar.
- El título, las personas y el valor inicial se sincronizan como el resto (LWW, borrado lógico), pero **el valor no**: cada pulsación viaja como un incremento
  con id propio y el servidor los suma, así que si dos personas pulsan + a la vez cuentan las dos, también sin conexión. Los ids ya aplicados se guardan en `counter_ops`
  para no contar dos veces un reintento.
- Reiniciar pasa a la **partida** siguiente (`round`): las pulsaciones de la partida anterior que lleguen tarde se ignoran.
- Con la app abierta se consultan los cambios de los demás cada 4 segundos.
- La lógica está en `packages/shared/src/contadorco.ts` con tests.

## Notificaciones

- Cuando alguien añade un **gasto**, un **favor** o algo a una **lista**, el resto del grupo recibe una notificación push, aunque tenga la app cerrada. Editar, marcar o borrar no avisa.
- Cada persona las activa en cada dispositivo desde el menú de usuario → *Notificaciones*, donde también elige de qué quiere recibir avisos (vale para toda su cuenta). Los grupos archivados no avisan.
- Al entrar (tras el tutorial, si es la primera vez) se propone activarlas. Si se responde «Ahora no» o se desactivan, no se vuelve a proponer en ese dispositivo. No pueden venir activadas: el navegador exige que cada persona dé permiso.
- **iPhone/iPad**: solo funcionan con la app instalada en la pantalla de inicio (iOS 16.4 o posterior).
- Lo que una persona añade seguido se junta en un único aviso: se envía cuando pasan 20 s sin añadir nada más a las listas (5 s en gastos y favores).
- Usa Web Push. No hay que configurar nada: la API crea sus claves VAPID la primera vez que arranca y las guarda en la base de datos (`push_vapid`).
  **No borres esa fila**: los dispositivos dejarían de recibir avisos hasta volver a abrir la app. El servidor necesita salida HTTPS a los servicios push de Google, Mozilla, Apple y Microsoft; el contenido viaja cifrado de extremo a extremo.
- Las suscripciones cuelgan de la sesión: al cerrarla, caducar o cambiar la contraseña, ese dispositivo deja de recibir avisos.
- Con `npm run dev` no hay service worker; para probarlas: `npm run build && npm run preview -w @colegasco/web`.
- Código: `apps/api/src/notifications.ts`, textos en `apps/api/src/notifyText.ts` (con tests) y `apps/web/public/push-sw.js`.

## Cuentas: registro solo por invitación

No se puede crear una cuenta sin un código de invitación. Hay dos tipos, ambos válidos al registrarse:

- **Invitación de plataforma**: la crea cualquier usuario desde el menú de usuario → *Invitar a ColegasCo*. Un solo uso,
  caduca a los 7 días, máximo 5 sin usar a la vez. Se guarda quién invitó a cada usuario (`users.invited_by`).
- **Enlace de invitación a un grupo** (`/join/CÓDIGO`): quien no tiene cuenta se registra con él y entra directamente al grupo.

Los enlaces `/invite/CÓDIGO` (plataforma) y `/join/CÓDIGO` (grupo) abren el registro con el código ya puesto.

### El primer usuario

Para él no hay nadie que invite, así que su código se crea desde el servidor:

```bash
dc exec api npm run invite -w @colegasco/api     # en producción
npm run invite -w @colegasco/api     # en desarrollo
```

Imprime el código (10 caracteres, un solo uso, 7 días) y el enlace `https://TU_DOMINIO/invite/CÓDIGO`. Se puede pasar
el número de días de validez como argumento (p. ej. `npm run invite -w @colegasco/api 30`). El mismo comando sirve en cualquier momento para
recuperar el acceso a la plataforma si nadie tiene invitaciones disponibles.

`dc` es un alias de `docker compose -f deploy/docker-compose.prod.yml --env-file .env` (ver *Despliegue en VPS*).

### Sesiones y contraseñas

- Una sesión caduca a los **90 días sin usarse** (se renueva al usarla; el servidor limpia las caducadas).
- Cualquiera puede **cambiar su contraseña** desde el menú de usuario (cierra las sesiones de sus otros dispositivos).
- **Recuperar una contraseña** (no hay email): el **creador de un grupo** pulsa *Restablecer contraseña* junto a un miembro en los ajustes del grupo y le pasa el enlace
  `/reset/CÓDIGO`. Es de un solo uso, caduca en 1 hora, al usarlo se cierran todas las sesiones de esa cuenta y se guarda quién lo generó (`password_resets.created_by`).
  Ten en cuenta que quien tenga el enlace puede entrar en esa cuenta: hay que pasárselo solo a su dueño.
- Si nadie del grupo puede hacerlo, desde el servidor: `dc exec api npm run reset-password -w @colegasco/api USUARIO [minutos]` (en desarrollo: `npm run reset-password -w @colegasco/api USUARIO`).

### Límites

Intentos por IP (en memoria, se reinician con la API): 10 logins cada 15 min y 10 registros por hora.
La API confía en `X-Forwarded-For` (`trustProxy`), por lo que **solo debe ser accesible a través de Caddy**
(así es en `deploy/docker-compose.prod.yml`: la API no publica puertos).

## Desarrollo

```bash
cp .env.example .env
npm install
npm run db:up      # Postgres en docker
npm run dev        # API :3000 + web :5173 (proxy /api)
```

## NotasCo (antes CestaCo): cómo funciona el local-first

- Cada grupo tiene las **listas** que quiera (tabla `lists`), cada una en su tarjeta; al abrirla (`/g/:id/cestaco/:listId`) se ven sus items en un diálogo (`items.list_id`).
  La lista que había antes de poder crear varias tiene como id el del propio grupo; ahí van también los items de clientes antiguos que no envían `listId`.
- Borrar una lista borra sus items. Si alguien apunta algo en una lista que otra persona acaba de borrar, el servidor la recupera para que no se pierda.
- La UI **solo lee/escribe en IndexedDB**; añadir/marcar/borrar items funciona sin conexión.
- Cada item lleva `dirty=1` hasta que el servidor lo confirma.
- Se sincroniza (`POST /api/groups/:id/sync` los items y `/lists/sync` las listas) al **abrir el grupo**, al **volver la conexión** y con el
  botón **Sincronizar**. Cada petición envía los cambios locales y recibe los remotos.
- Conflictos: **last-write-wins** por `updatedAt` (reloj del cliente). Borrados lógicos (tombstones).
- El cursor es un `seq` de servidor por item; los sync de un mismo grupo se serializan con un
  advisory lock para que el cursor nunca se salte cambios.
- Crear grupo, invitar, unirse y salir **requieren conexión** (dependen de membresías en servidor).

## Despliegue en VPS

Requisitos: un VPS con Docker, un dominio con un registro `A` apuntando a su IP y los puertos 80 y 443 abiertos.

```bash
git clone https://github.com/javioroz/colegasco.git && cd colegasco
cp .env.example .env
# edita .env: POSTGRES_PASSWORD (genérala con `openssl rand -hex 24`; sin / + = que romperían la URL), DOMAIN
# y SECRETS_KEY (`openssl rand -hex 32`; necesaria para la IA de FavoresCo; guárdala)
chmod 600 .env

# alias práctico (añádelo a ~/.bashrc para que persista)
alias dc='docker compose -f ~/colegasco/deploy/docker-compose.prod.yml --env-file ~/colegasco/.env'

dc up -d --build          # construye y arranca db, api y web (Caddy)
dc ps                     # los tres deben estar "Up"
dc logs --tail 40 api     # deben verse las migraciones aplicadas
curl -s https://TU_DOMINIO/api/health     # {"ok":true}
```

Caddy sirve la web, proxya `/api` y gestiona el certificado HTTPS. Solo se publican los puertos 80 y 443:
la base de datos y la API no son accesibles desde Internet.

**Después del primer despliegue, crea tu invitación** (el registro está cerrado hasta que exista una) y regístrate con el enlace:

```bash
dc exec api npm run invite -w @colegasco/api
```

**Actualizar:** `cd ~/colegasco && git pull && dc up -d --build` (las migraciones se aplican solas al arrancar la API).

### Migrar desde la instalación antigua (CoPeroCo)

El esquema de la base de datos parte de cero (`apps/api/sql/001_init.sql`, equivalente a las 17 migraciones antiguas). Para traer los datos del despliegue anterior
sin tocarlo (sigue funcionando mientras tanto):

```bash
# 1) En el VPS, con el despliegue ANTIGUO: volcado solo de datos (sin la tabla de migraciones) con nombres de columna explícitos
cd ~/coperoco
docker compose -f deploy/docker-compose.prod.yml --env-file .env exec -T db \
  pg_dump -U coperoco coperoco --data-only --column-inserts --disable-triggers --exclude-table=_migrations \
  | gzip > ~/coperoco-data.sql.gz

# 2) Despliega el nuevo (ver «Despliegue en VPS»). Importante: en su .env pon la MISMA SECRETS_KEY que la antigua
#    (si no, las claves de IA guardadas no se pueden descifrar). Que la API arranque una vez para crear el esquema.
# 3) Carga los datos en la base nueva:
dc stop api
zcat ~/coperoco-data.sql.gz | dc exec -T db psql -U colegasco -d colegasco -v ON_ERROR_STOP=1 -q
dc start api
curl -s https://colegasco.com/api/health
```

Los usuarios deben instalar la PWA de nuevo desde el nuevo dominio (los datos locales y la sesión de cada dispositivo son por origen: tendrán que iniciar sesión otra vez).

### Limpieza de datos obsoletos

La API lo hace sola al arrancar y cada 6 horas (`apps/api/src/cleanup.ts`):

- **Borrados lógicos** (items, gastos, favores y documentos de viajes): los borrados se conservan **120 días** desde su última escritura en el servidor (columna `changed_at`)
  y luego se eliminan. Hacen falta para que un dispositivo que estuvo sin conexión se entere de lo borrado; pero uno que lleva más de 90 días sin sincronizar tiene la
  sesión caducada y, al volver, descarta sus datos locales y los baja de nuevo, así que ya no los necesita (los 30 días extra son margen).
- **Invitaciones**: las de grupo caducadas hace más de 7 días, y las de plataforma sin usar caducadas hace más de 30 (las usadas se conservan para saber quién invitó a quién).
- **Sesiones** caducadas y **enlaces de restablecimiento** de contraseña viejos.
- **Adjuntos de viajes huérfanos**: los que ninguna reserva referencia (con 1 día de margen tras subirlos). Los de una reserva borrada se liberan cuando se purga su marca de borrado.

Para ver qué se borraría sin borrar nada: `dc exec api npm run cleanup -w @colegasco/api -- --dry-run` (en desarrollo: `npm run cleanup -w @colegasco/api -- --dry-run`). Sin `--dry-run` la ejecuta a mano.

### Copias de seguridad

Los datos solo existen en el volumen de Postgres del servidor, así que hay un script (`deploy/backup.sh`) pensado para ejecutarse **cada hora por cron**:

- Crea la copia del día **una sola vez** (volcado comprobado: si falla o queda a medias, no se guarda) y una **semanal** cada 7 días.
- **Retención: 7 diarias + 7 semanales**, en el VPS y en la otra máquina.
- Siempre se guarda en local (`~/backups`) y **además se envía por SSH a otra máquina**. Si esa máquina no está encendida, no pasa nada: las copias quedan en el VPS y
  se envían todas las pendientes en la primera ejecución en que responda. Solo se escribe en el log al cambiar de estado (no una línea por hora).
- Guarda también una copia del `.env` (`env.backup`): contiene `SECRETS_KEY`, sin la cual las claves de IA guardadas en la base de datos no se pueden descifrar.
- **Las copias no van cifradas** (el volcado incluye los hashes de contraseñas, los adjuntos y el `.env`): protege bien la máquina de destino.

**Puesta en marcha** (en el VPS):

```bash
# 1) clave SSH sin contraseña para enviar a la otra máquina (que necesita tener rsync instalado)
ssh-keygen -t ed25519 -N "" -f ~/.ssh/colegasco_backup
ssh-copy-id -i ~/.ssh/colegasco_backup.pub usuario@otra-maquina

# 2) añade al .env del proyecto
#    BACKUP_REMOTE=usuario@otra-maquina:/ruta/colegasco-backups
#    BACKUP_SSH_KEY=/home/TU_USUARIO/.ssh/colegasco_backup
#    (opcional: BACKUP_DIR=/ruta/local, BACKUP_SSH_PORT=2222)

# 3) prueba y programa (crontab -e)
~/colegasco/deploy/backup.sh && ~/colegasco/deploy/backup.sh --status
17 * * * * ~/colegasco/deploy/backup.sh >/dev/null 2>&1       # el log queda en ~/backups/backup.log
```

Sin `BACKUP_REMOTE` solo se hacen copias locales. `deploy/backup.sh --status` muestra la última copia, el último envío y cuántas copias quedan pendientes de enviar.

**Restaurar** (una copia que nunca se ha restaurado no es de fiar: prueba de vez en cuando con `--test`):

```bash
deploy/restore.sh --test              # restaura la última copia en una base temporal y comprueba que hay datos (no toca la real)
deploy/restore.sh [archivo.sql.gz]    # SUSTITUYE la base real por la copia (pide confirmación; para y vuelve a arrancar la API)
```

Si el VPS se pierde: instala Docker, clona el repo, copia el `.env` desde `env.backup`, `dc up -d db`, y `deploy/restore.sh archivo.sql.gz` con una copia de la otra máquina; después `dc up -d --build`.

## Pendiente / ideas

- FavoresCo: soportar claves propias de APIs que no sean compatibles con OpenAI (p. ej. Anthropic; la IA incluida ya la admite), y un historial de qué se envió a la IA.
