# Qué mirar en cada versión de OpenCode

El plugin copia o usa por dentro cosas que OpenCode puede cambiar. Esta es la lista, contrastada con la 2.7.0. Las rutas de OpenCode son relativas a su carpeta `packages/`.

## Pasos

1. **Leer su `CHANGELOG.md`** y comparar entre versiones los archivos de las tablas:
   ```sh
   git diff v2.7.0 vNUEVA --stat -- packages/plugin/src packages/schema/src packages/desktop/crates/opencode-plugin-spec/contract.json
   ```
   y lo mismo con los de cada tabla. Lo que no ha cambiado no hace falta mirarlo.
2. **Subir `@opencode/plugin`** a esa versión y pasar `pnpm typecheck`: avisa de parte de lo que se haya retirado. No ve las rutas HTTP, los nombres internos ni lo que el servidor usa sin tipos (encargos, tarjetas, repaso y `ctx.experimental`).
3. **Pasar las pruebas** con esa versión de la aplicación, de una en una:
   ```sh
   pnpm test
   pnpm test:app aislamiento
   pnpm test:app herramientas
   pnpm test:app uso
   pnpm test:app uso --dark
   ```
4. **Mirar las capturas junto a Normal.** Las pruebas no ven una diferencia de aspecto.
5. **Repasar a mano** lo que no tiene prueba (al final).
6. **Buscar apaños que ya sobren.** Los límites de `docs/architecture/overview.md` son los sitios donde OpenCode puede haber mejorado.
7. **Actualizar** [tested-setup.md](tested-setup.md) y esta lista.

## Puede romperse sin avisar

Lo primero que hay que comprobar: si cambia, no sale ningún error.

### Lo que separa a los bots del usuario

| De qué depende | En el plugin | En OpenCode | Si cambia |
|---|---|---|---|
| Nombres internos de las piezas que se apagan (`-opencode.config.skill`, `-opencode.tools`…) | `server/isolation/config.ts` | `core/src/config/plugin/`, `core/src/plugin/`, `core/src/tool/plugin/` | Llegan a los bots las reglas, skills o herramientas del usuario |
| Piezas internas **nuevas**, que nadie ha apagado | el mismo | los mismos | Igual. Hay que leer las que aparezcan |
| Permiso `opencode_api` | el mismo | `core/src/codemode/fetch.ts` | Un bot puede leer y escribir en cualquier sesión |
| Políticas `mcp.use`, `skill.use` y `plugin.use`: en un archivo gana la última; entre archivos, el que se carga antes | el mismo | `core/src/managed-policy.ts`, `core/src/config/plugin/policy.ts`, `core/src/plugin/module.ts` | Entran conectores, skills o plugins del usuario |
| La clave `homeMemoryMaintenance` | `server/memory/review.ts` | `core/src/plugin/home-memory.ts` | La memoria personal del usuario lee las conversaciones de los bots |
| Cómo decide OpenCode qué es un proyecto | `server/isolation/repository.ts` | `core/src/project.ts`, `core/src/git.ts` | Con `~/.config` en git, los bots se mezclan en un proyecto |
| Búsqueda de `opencode.json` hacia arriba, y que gane el más cercano | `server/library/own.ts` | `core/src/config/discovery.ts`, `core/src/config/plugin/mcp.ts` | Un MCP del usuario ocupa el sitio de uno de los bots |
| `.opencode/plugins` como carpeta de plugins, con enlaces | `server/library/own.ts` | `core/src/config/plugin/source.ts`, `core/src/plugin/source-directory.ts` | Los plugins no cargan, o cargan dos veces |
| El aviso `config.updated` | `server/index.ts` | `schema/src/config.ts`, `core/src/config.ts` | Una skill asignada o quitada no llega hasta reiniciar |
| Lectura de `SKILL.md`, copiada | `server/library/skill-file.ts` | `core/src/config/plugin/skill-file.ts` | Una skill se carga distinto que en Normal |
| Al leer fuera de la carpeta de la sesión no se añaden `AGENTS.md` (sí con la carpeta de trabajo dentro de la del bot, o con `machines` y un `cd` a ella: aceptado) | `server/library/folder.ts` | `core/src/session/instructions.ts` | El de la carpeta de trabajo llega dos veces |
| Dónde se buscan las skills de una carpeta y cuál gana, copiado | `server/library/folder.ts` | `core/src/config/plugin/skill-scan.ts`, `skill.ts` y su orden en `core/src/plugin/internal.ts` | Las de la carpeta de trabajo no son las mismas que en Normal |

### Sesiones, tarjetas y automatizaciones

| De qué depende | En el plugin | En OpenCode | Si cambia |
|---|---|---|---|
| Cambiar `metadata` la sustituye entera | `server/index.ts`, `server/kanban/`, `gui/sessions/store.ts` | `core/src/session/session.ts` | Se pierden fijadas, no leídas y marcas de tarjetas |
| Un `metadata` de mensaje llega al gancho y al mensaje | `server/sessions/report.ts` | `core/src/session/prompt.ts` | Lo que envía un bot cuenta como escrito por el usuario |
| El identificador `ses_aut_` de una sesión de automatización, que el plugin también usa | `server/automations/inbox.ts` | `schema/src/automation.ts` | La bandeja deja de reconocer las que abre OpenCode |
| Una automatización de una sesión archivada salta igual | `server/kanban/cards.ts` | `core/src/automation.ts` | Las tarjetas con fecha no empiezan |
| Lo que copian «Bifurcar» y `/btw` de la sesión de origen | `server/sessions/`, `server/kanban/cards.ts` | `core/src/session/projector.ts`, `core/src/session/side.ts` | La copia se toma por la sesión de la tarjeta |
| `time.idle`, `time.viewed` y `outcome` | `server/sessions/time.ts`, `gui/sessions/state.ts` | `schema/src/session.ts`, `core/src/session/execution.ts` | Puntos y columnas equivocados |
| Gancho `experimental.idle` y sus trabajos en segundo plano | `server/kanban/cards.ts` | `plugin/src/effect/session.ts` | Una tarjeta que espera a un subagente pasa a «Te necesitan» |
| Gancho `permission.evaluate` y la herramienta `question` | `server/sessions/unattended.ts` | `core/src/permission.ts`, `core/src/tool/plugin/question.ts` | Un trabajo sin nadie delante se queda esperando |
| Nombres y campos de las herramientas (`workdir`, `path`, `patchText`) | `server/bots/workdir.ts` | `core/src/tool/plugin/` | El bot deja de trabajar en su carpeta de trabajo |
| Nombre de las herramientas de un conector, y los campos de Engram | `server/memory/engram.ts` | `core/src/tool/mcp.ts`; el esquema de Engram | Los recuerdos se guardan sin firma o en otro proyecto |
| Avisos `session.*`, `permission.*`, `form.*`, `project.*` y `mcp.status.changed` | `gui/sessions/state.ts`, `gui/bots/client.ts`, `gui/library/store.ts` | `schema/src/session-event.ts`, `schema/src/permission.ts`, `schema/src/form.ts`, `schema/src/mcp-event.ts` | Las listas y los puntos no se actualizan |
| Rutas HTTP de sesión, proyecto, modelo y MCP | `gui/sessions/store.ts`, `gui/sessions/actions.ts`, `gui/bots/client.ts`, `gui/bot-settings/model.ts`, `gui/library/store.ts` | `protocol/src/groups/` | No se guarda un nombre o un icono, o faltan modelos |
| API experimental de automatizaciones, con sus formas copiadas | `gui/automations/api.ts`, `gui/automations/schedule.ts` | `protocol/src/groups/automation.ts`, `schema/src/automation.ts` | Se guardan mal o no se ven |
| El comando `/automation` | `gui/automations/page.ts` | `core/src/tool/plugin/automation.ts` | «Nueva automatización» envía un mensaje corriente |
| `compaction.buffer` como porcentaje | `server/isolation/config.ts` | `schema/src/config/compaction.ts`, `core/src/session/compaction.ts` | Los bots se compactan en otro punto |
| `ctx.experimental.generate.text` | `server/memory/review.ts` | `plugin/src/effect/plugin.ts` | El repaso deja de hacerse; solo se ve en el registro |
| Límites del repaso de `MEMORY.md`, copiados | `server/memory/review.ts` | `core/src/plugin/home-memory.ts` | Nada se rompe: deja de repasar como OpenCode |

## Se vería en la pantalla

Las medidas de sitio están todas en `gui/native.ts`. Las de filas, tarjetas y textos, en [opencode-style.md](opencode-style.md).

| Pantalla | En el plugin | En OpenCode (`desktop/`) |
|---|---|---|
| Barra lateral: alto de la cabecera, cuatro acciones de 28 y sitio de los plugins | `gui/native.ts`, `gui/bots/list.ts` | `apps/desktop/src/shell/view/sidebar.rs`, `apps/desktop/src/shell/navigation/` |
| Inicio, y todo lo que se pinta en su sitio: columna de 256, corte en 1024 | `gui/native.ts`, `gui/home/home.ts` | `apps/desktop/src/shell/view/home.rs` y, en `home/`, `projects.rs`, `search.rs`, `list.rs` y `row.rs` |
| Panel de la página: márgenes de 8, ancho de la barra, 96 por encima de `home.main`, botón de mostrar la barra | `gui/native.ts` | `apps/desktop/src/shell/view/mod.rs`, `apps/desktop/src/shell/view/sidebar.rs`, `apps/desktop/src/shell/view/chrome.rs` |
| Borrador: fila del proyecto, que tapa el selector de bot | `gui/native.ts`, `gui/new-session/` | `apps/desktop/src/shell/view/draft.rs`, `apps/desktop/src/shell/view/draft_location.rs` |
| Ajustes: menú, título, degradado y corte en 1648 | `gui/native.ts`, `gui/bot-settings/` | `features/settings/src/shell.rs`, `features/settings/src/pages/mod.rs` |
| Extensiones de un bot: pestañas y filas | `gui/bot-settings/extensions.ts`, `gui/bot-settings/layout.ts` | `features/settings/src/pages/extensions.rs`, `features/settings/src/pages/project_extensions.rs` |
| Automatizaciones | `gui/automations/` | `features/automations/src/` |
| Buscador de sesiones | `gui/sessions/search.ts` | `features/switcher/src/` |
| Panel de modelos | `gui/bot-settings/model.ts` | `crates/opencode-pickers/src/` |
| Menú de un bot (botón derecho y tres puntos); mira cada 0,1 s si sigue abierto, porque no hay aviso de cierre | `gui/menu.ts` | `crates/opencode-ui/src/popover/`, `crates/opencode-ui/src/popup/` |
| Filas de los bots en Inicio, dibujadas como las de proyectos | `gui/home/home.ts` | `apps/desktop/src/shell/view/home/projects.rs` |
| Estados y radar | `gui/sessions/rows.ts`, `gui/icons/` | `crates/opencode-ui/src/style.rs`, `apps/desktop/src/shell/navigation/row/` |
| Iconos de los bots: cuánto guarda OpenCode antes de soltar una imagen, y que una suelta diga `failed` | `gui/bots/client.ts` | `crates/opencode-plugin-runtime/src/images/`, `apps/desktop/src/plugin_host/services/images.rs` |
| Formatos de imagen de un icono | `gui/bot-settings/bot.ts` | `features/settings/src/pages/project/avatar.rs` |
| Qué se pinta por encima de qué (`raise`, ventanas, menús) | `gui/native.ts` | `apps/desktop/src/plugin_host/ui/slots.rs` |

**Textos.** Un centenar de textos se toman de OpenCode por su clave, para que digan lo mismo y estén en su idioma. Si retiran una clave, en la pantalla sale su nombre (`automations.empty.title`). Están en `crates/opencode-i18n/locales/{official,fill,rune}/`. `home.sessions.empty` y `session.delete.title` son nuestras aunque OpenCode tenga las mismas. Los propios están en `gui/locales/`, un archivo por idioma de OpenCode; una clave que falte en uno sale en inglés. Los días del formulario de automatizaciones salen de `intl.date.weekdays.short`, una lista separada por `|` desde el domingo.

## Sin prueba automática

- `glob`, `grep`, `edit` y `patch` con una carpeta de trabajo elegida, en OpenCode real.
- Dos ventanas abiertas a la vez cambiando la misma sesión.
- Una tarjeta en la que el usuario ha escrito y el bot le hace una pregunta: tiene que estar en «Te necesitan».
- Un bot con la suscripción real de Claude: las pruebas usan un `claude` falso. Probado a mano en la 2.7.0.
- Los selectores de archivos y carpetas del sistema.

## Lo que cambió en la 2.7.0

| Cambio | Qué se hizo |
|---|---|
| Lo de los plugins va debajo de las cuatro acciones de la barra (#76756) | La sección sube 121 puntos |
| Code Mode llega a la API de OpenCode con un permiso propio | Se niega `opencode_api` |
| `/btw`, que copia los datos de la sesión | La sesión de una tarjeta se reconoce por su identificador |
| `ui.virtualList` dibuja imágenes (#76588) y `ui.frame` avisa del arrastre | Se quitaron los dos apaños |
| Claude Agent lee las instrucciones después de los plugins | Se quitó la copia que se añadía |

Por los dos últimos, **el plugin necesita la 2.7.0 o posterior**.
