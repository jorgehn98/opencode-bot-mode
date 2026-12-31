# Arquitectura

OpenCode pone el motor: sesiones, chat, modelos, permisos, skills, conectores, plugins, automatizaciones y compactación. El plugin pone lo que OpenCode no conoce, que es qué es un bot y un grupo, y las pantallas para verlos.

**Probado** significa ejecutado en OpenCode real y aislado, en la 2.7.0 salvo que se diga. **Leído** significa visto en su código. Qué volver a mirar cuando salga otra versión está en [actualizaciones de OpenCode](../references/opencode-updates.md).

## Partes

| Carpeta | Qué hace |
|---|---|
| `server/` | Vive en el servicio de OpenCode: datos, reglas y ganchos de los bots |
| `gui/` | Vive en la aplicación: pantallas, dibujadas por OpenCode con sus componentes |
| `contract/` | Lo que una parte puede pedir a la otra. Los esquemas van abiertos; las formas están en `types.ts`, sin importaciones |
| `tests/` | Pruebas por dominio, y `tests/app/` con OpenCode real aislado |

Tres archivos de `gui/` los usa también el servidor, porque la interfaz no puede cargar código de fuera de su carpeta: `gui/library/effective.ts`, la única función que dice qué recibe un bot según los tres niveles; `gui/kanban/column.ts`, la única que dice en qué columna está una tarjeta, y `gui/automations/schedule.ts`, las formas de una fecha o una repetición.

## Dónde vive cada dato

| Dato | Sitio |
|---|---|
| Ajustes de un bot | `~/.config/opencode-bots/bots/<id>/`: `bot.json`, `SOUL.md`, `MEMORY.md` cuando lo hay y un `opencode.json` generado |
| Grupos y ajustes comunes | `~/.config/opencode-bots/groups/<id>/` (`group.json`, `AGENTS.md`) y `~/.config/opencode-bots/common/` (`common.json`, `AGENTS.md`) |
| Skills, plugins y MCP de los bots, con sus claves | `~/.config/opencode-bots/skills/`, `plugins/` y `opencode.json`, que es del usuario: el plugin lo lee y no lo escribe |
| Bots y grupos eliminados | `~/.config/opencode-bots/trash/` |
| Tarjetas con su línea de tiempo, hasta dónde llega el repaso de cada `MEMORY.md` y qué bots ha habido, para no reutilizar un identificador | SQLite en `~/.local/share/opencode-bots/` |
| De qué bot es cada sesión, fijadas, no leídas y de qué tarjeta es | `metadata` de la sesión, que OpenCode sustituye entera |
| Nombre en la cabecera, color e imagen de cada bot | El proyecto de OpenCode de su carpeta (`name`, `icon`) |
| Conversaciones, automatizaciones e inicios de sesión de los conectores | OpenCode |

Las dos carpetas siguen `XDG_CONFIG_HOME` y `XDG_DATA_HOME` en todos los sistemas, como las de OpenCode. Las dice el servidor (`server/storage/folders.ts`) y la ventana las recibe.

`tools` y `without` nombran cada skill por su carpeta, cada conector por su nombre y cada plugin por su carpeta, archivo o paquete.

## Hechos que condicionan el código

### Aislamiento

- OpenCode separa skills, conectores y ajustes por carpeta. Por eso hay una por bot, y sus sesiones viven en ella. **Probado.**
- El `opencode.json` de cada bot aísla por sí solo, también con el plugin apagado (`server/isolation/config.ts`). En `plugins` apaga las piezas de OpenCode que cargan reglas, referencias, comandos, skills y la memoria personal del usuario, y las que manejan otras sesiones. Con `policies` deja fuera conectores, plugins y las skills de serie `browser` y `codemode-agents`, cuyas herramientas el bot conserva. **Probado.** Una política global que lo permita todo gana a la del bot. **Leído.**
- Deniega el permiso `opencode_api`, con el que Code Mode lee y escribe en cualquier sesión sin esas herramientas. No es una barrera contra la consola, que sigue pudiendo llamar a OpenCode. **Probado.**
- Los agentes y los permisos del usuario sí llegan. En los permisos del bot solo están esa denegación y no preguntar en su carpeta de trabajo. **Probado.**
- Dentro de un repositorio, como el de dotfiles sobre `~/.config`, OpenCode toma la carpeta de un bot por parte de él: todos serían un proyecto y el resto del repositorio dejaría de estar «fuera de la carpeta». Solo entonces el plugin hace `git init` en la carpeta del bot, sin commits (`server/isolation/repository.ts`): tiene el mismo proyecto que la carpeta sin git, así que se conservan chats, nombre e imagen. El repositorio de fuera deja de guardar el contenido de esas carpetas, pero no el resto de `~/.config/opencode-bots`, con las claves de los MCP: excluirlo es cosa del usuario. **Probado.**
- OpenCode carga una copia del plugin por carpeta abierta: lo compartido no puede vivir en memoria.
- Un fallo al arrancar apaga el plugin en esa carpeta. Todo se valida antes de añadirlo. **Probado.**

### Skills, conectores y plugins

- **Conectores:** OpenCode lee `~/.config/opencode-bots/opencode.json` desde la carpeta de cada bot, y de dos MCP con el mismo nombre gana el más cercano; en Normal no llega. **Probado.**
- **Plugins:** OpenCode no admite en `plugins` la ruta de un archivo suelto ni explora `~/.config/opencode-bots/plugins/`. El plugin crea `~/.config/opencode-bots/.opencode/plugins` → `../plugins`, por donde los descubre, y a cada bot solo se le permiten los suyos. Si ahí ya hay algo del usuario, no se toca y solo funcionan los plugins en carpeta. **Probado.**
- **Skills:** las del bot las añade el plugin (`ctx.skill.transform`), porque OpenCode no lee ninguna del disco en su carpeta. Las que traen sus plugins y sus MCP llegan solas. Se vuelven a leer, con su texto, al cambiar la configuración del bot o las carpetas de skills. **Probado.**
- **`AGENTS.md` de la carpeta de trabajo:** va con las reglas comunes y las del grupo, y se lee en cada petición. OpenCode no lo añade otra vez al leer en la carpeta, porque queda fuera de la carpeta de la sesión, donde no añade ninguno: tampoco los de sus subcarpetas. **Probado.** Sí puede repetirse si la carpeta de trabajo está dentro de la del bot, o si el usuario tiene `machines` activado y el bot hace `cd` a ella; se acepta. **Leído.**
- **Skills de la carpeta de trabajo:** el plugin las busca como OpenCode 2.7.0 y con su preferencia (`server/library/folder.ts`), y la copia del bot vigila esa carpeta. No se guardan en `bot.json`. **Probado.** Con el bot sin cargar, una skill añadida a su carpeta no se ve en Ajustes hasta volver a entrar; se acepta.
- Una política nueva tarda unos 5 segundos en quitar un MCP ya cargado. Por eso el plugin vigila `~/.config/opencode-bots` para reescribir las configuraciones y filtra también al cargar (`ctx.mcp.transform`). **Probado** en la 2.6.7.
- Una carpeta recién abierta contesta sin su configuración: la primera lista de skills o plugins puede venir vacía. **Probado.**
- La carpeta de trabajo y la firma de Engram se ponen en `tool.execute.before`, que alcanza también las llamadas desde Code Mode. **Probado.**
- **Engram:** lo que guarda con un proyecto, y lo que cambia o borra por su número, va siempre con el del bot (`server/memory/engram.ts`). **Probado.**

### Modelo

- Recién arrancado el servicio, `model.default()` contesta con el modelo de OpenCode y no con el del usuario. Por eso un chat nuevo lleva el modelo del bot o el que la ventana ya conoce. **Probado.**
- El razonamiento va como `proveedor/modelo#variante` en `opencode.json` y como `variant` en cada sesión que crea el plugin. **Probado.** Una sesión creada por la API sin modelo no lo lleva. **Leído.**
- Un borrador toma el modelo del agente del usuario, o el razonamiento usado por última vez, por encima del de la carpeta. La ventana pone en él lo elegido en el bot una sola vez (`gui/new-session/model.ts`). **Probado.**
- El panel de modelos de OpenCode es del cuadro de escribir y desde Ajustes no se dibuja: el de un bot es propio (`gui/bot-settings/model.ts`), con los recientes sacados de las últimas sesiones. **Probado.**
- Los subagentes trabajan en la carpeta del bot y se compactan con su porcentaje: `compaction.buffer: "40%"` compacta al 60 %. **Probado.**

### Encargos

- `delegate` (`server/delegation/errands.ts`) solo abre o elige la sesión y envía el mensaje; no guarda nada ni entrega respuestas.
- Quién escribe va en `metadata.note`, que el modelo lee y el chat no enseña. A quién se puede escribir lo pone en la descripción de la herramienta el gancho `context`.
- La sesión que recibe apunta quién le ha escrito (`metadata.bots.from`): a esas se les puede contestar aunque su bot no se pueda elegir. Solo se escribe en sesiones de bots, sin archivar y que no sean de subagentes.

### Automatizaciones y bandeja

- A qué bot pertenece cada automatización lo dice su carpeta. La ventana las maneja por HTTP, porque el servidor de un plugin solo puede crear, listar y borrar.
- La sesión en que se piden es la creadora: de ahí salen la carpeta y el permiso de un script. **Probado.**
- «Sesión nueva cada vez» es una acción `code` que llama a `tools.bots.new_session` y abre una sesión normal del bot. **Probado.** La que abriría OpenCode es de subagente y no deja seguir hablando. **Leído.**
- La bandeja son las sesiones cuyo identificador empieza por `ses_aut_` mientras no se escriba en ellas (`metadata.bots.replied`). Lo terminado hace siete días se archiva al listar las sesiones.
- OpenCode no avisa de cambios en las automatizaciones: la pantalla relee al abrirla, tras cada acción y con los avisos de ejecuciones.

### Kanban

- La columna no se guarda: sale de la fecha, de la tarjeta a la que espera y de la sesión. Si una sesión a la que escribió la suya está trabajando, o su turno acabó con algo en segundo plano (`metadata.bots.working`), sigue «En curso»; preguntar tiene prioridad.
- La sesión de una tarjeta es una `ses_aut_card…`, y por ese identificador se la reconoce: «Bifurcar» y `/btw` copian la `metadata`, pero no el identificador. **Probado.** Lo mismo con las de los encargos, `ses_err…`.
- La fecha es una automatización creada desde la propia sesión de la tarjeta, que nace archivada, así no sale en ninguna lista, y se desarchiva al empezar. OpenCode dispara igual la de una sesión archivada. **Probado.**
- El resultado va al chat que la creó como mensaje sintético (`server/sessions/report.ts`). Si ese chat está archivado o eliminado, se queda en la tarjeta y no se reintenta.
- **Sin nadie delante** (`server/sessions/unattended.ts`): un gancho convierte en negativa, con el motivo, lo que iba a pedir permiso, y otro quita `question` y añade el aviso. Alcanza a las sesiones nuevas que abren sus encargos y a sus subagentes. **Probado.**

### Repaso de `MEMORY.md`

- Solo repasa la copia del plugin de la carpeta raíz de los bots: un bot sin modelo se repasa con el predeterminado de quien lo pide, y ese es el que enseña Ajustes. Las demás hacen que OpenCode la cargue, y al cargarse mira: OpenCode descarga a los 60 minutos una carpeta sin sesiones.
- Copia el de la memoria personal de OpenCode: se mira cada hora con una carpeta abierta, toca a las 24 h y tiene sus mismos límites de texto. De las conversaciones con algo nuevo relee también lo anterior, recortado a esos límites. Va por `ctx.experimental.generate.text`, sin sesión. **Probado** con el modelo falso, y sus instrucciones, con dos modelos reales.
- Las sesiones de bots llevan `metadata.homeMemoryMaintenance`, la clave interna con la que OpenCode deja fuera de esa memoria las suyas. Una sesión de antes la recibe cuando el usuario vuelve a escribir en ella. **Probado.**

### Pantallas

- **Páginas.** Un plugin no tiene páginas propias: Inicio, Automatizaciones, Kanban y Bandeja se pintan sobre el Inicio de OpenCode (`home.main`) con `raise`, que las pone por encima de todo, también de sus ventanas y menús. Por eso, con una ventana de OpenCode abierta la página no se pinta, y con una del plugin, que sí queda encima, se oscurece. **Probado.**
- **Automatizaciones, de borde a borde.** OpenCode no le dice a un plugin cuánto mide el panel: sale del ancho de la ventana y del de la barra, que se mide con una caja cuadrada invisible dentro de ella (`gui/native.ts`). Tampoco le dice si la barra está escondida: entonces el contenido queda centrado y solo llegan a los bordes los fondos y las líneas. **Probado.**
- **Menú del botón derecho.** Es un desplegable del plugin (`gui/menu.ts`): el de OpenCode quedaría debajo de la página. **Probado.**
- **Barra lateral.** Lo de los plugins va debajo de las cuatro acciones de OpenCode: la sección de los bots sube 121 puntos a taparlas y ocupa todo el alto. Las tapadas siguen existiendo para el teclado. **Probado.**
- **Ajustes.** Una página de plugin lleva siempre su título y no cambia el menú de la izquierda. Con la ventana a 1648 o más, donde todo tiene sitio fijo, un bot o un grupo pinta encima su propio menú y su nombre; con menos van dentro de la página. El bot en el que se está lo recuerda el plugin, y volver a llamar a `Layout.OpenSettings` sube la página arriba. **Probado.**
- **Cabecera de Ajustes.** Con descripción, su degradado cae sobre la primera tarjeta: la descripción y el buscador de «Bots» los pinta el plugin. **Probado.**
- **Componentes propios.** Las pestañas de extensiones y el plegable no son `ui.tabs` ni `ui.collapsible`: uno dibuja un carril y el otro no enseña flecha cerrado. **Probado.**
- **Iconos de los bots.** OpenCode guarda en memoria las imágenes de los plugins ya descodificadas, y por encima de 16 MB suelta las que más llevan sin usarse: con iconos de 1024 puntos bastan tres. El plugin los pide a 96 (`gui/bots/client.ts`), menos los SVG, que OpenCode no reduce, y su estado va en `bots.changed.Version()`, para que lo ya pintado se repita cuando llega una o hay que volver a pedirla. **Probado.**
- **Radar de «trabajando».** No está en la API de plugins: son dos SVG animados superpuestos, porque un icono admite 16 animaciones y el radar tiene 24. **Probado.**
- **Búsqueda de Bots.** Diálogo propio que compara títulos y nombres de bot con lo que la ventana ya tiene, y pide las archivadas al abrirse. La API de OpenCode no busca dentro de los mensajes. **Leído.**
- **Estados.** `Sessions` solo sabe que una sesión falló si ha cargado su conversación, y no sabe cuál está sin ver: las listas siguen los avisos de OpenCode. **Leído.**
- **Formularios.** Uno que desaparece con el cursor dentro pierde lo que se teclea: al releer un bot, lo escrito sin guardar gana, y al cambiar de página se guarda antes. OpenCode conserva el texto de un campo al recargar el plugin, así que uno que aún no se ha rellenado no se guarda. **Probado.**

En reposo el plugin solo reacciona a los avisos de OpenCode. Además, una vez por hora, cada copia mira si quedó alguna tarjeta por arrancar y, con el repaso encendido, si toca alguno. Con 20 bots activos el servicio pasó de unos 150 a unos 600 MB, sin contar los conectores. **Probado** en una versión anterior.

## Fijo desde la primera versión

Queda guardado en el OpenCode de cada persona, así que cambiarlo deja sin funcionar lo que ya tiene:
- el texto exacto de `NEW_SESSION` (`gui/automations/api.ts`) y `START_CARD` (`gui/kanban/column.ts`), que es el código de sus automatizaciones y tarjetas con fecha;
- la clave `bots` de `metadata` en las sesiones;
- los comienzos `ses_aut_card` y `ses_err` de sus identificadores;
- las carpetas `opencode-bots` y las columnas de `bots.db`.

## Límites aceptados

Lo que se sabe y se deja así, casi siempre porque OpenCode no da otra opción a un plugin.

**Lo de los bots que se ve en Normal**
- Los bots usados salen en Proyectos, el selector de proyecto y el buscador, y `~/.config/opencode-bots` como «opencode-bots».
- Inicio enseña también sus sesiones, y Automatizaciones, las suyas y las alarmas de las tarjetas.
- Una sesión de Normal puede escribir en la de un bot con la herramienta de OpenCode entre sesiones.
- Una sesión de un bot movida a Normal sigue fuera de la memoria personal de OpenCode.

**Lo que puede llegar a un bot**
- Las instrucciones y skills que la organización del usuario publique en OpenCode Console: el plugin no puede distinguirlas. **Leído.**
- Un MCP del usuario, si en los bots hay otro con el mismo nombre y una configuración no válida, o si se quita a mano de `~/.config/opencode-bots` con el plugin apagado.
- Una herramienta recién quitada, unas décimas de segundo en un chat abierto.
- Las herramientas de Engram que no llevan proyecto (como fijar o fusionar) alcanzan a los de otros.
- Si `~/.config` pasa a ser un repositorio con OpenCode cerrado, un bot que ya existía y es lo primero que se abre queda sin proteger en ese arranque, y su chat, para siempre en el proyecto del repositorio. **Probado.** Se evita con `git init` en la carpeta de cada bot antes de abrir.
- En la carpeta `~/.config/opencode-bots` misma, que la ventana consulta, OpenCode carga todos los plugins de los bots.

**Pantalla**
- Con una ventana de OpenCode abierta sobre una página de Bots, detrás y oscurecido está el Inicio de OpenCode.
- Los submenús del menú de la aplicación, «Pestañas cerradas» y el panel de la izquierda cuando está oculto y se asoma con el ratón quedan tapados por una página de Bots, también por la de un bot en Ajustes en una ventana ancha. Sin `raise` se pintaría encima la cabecera fija del Inicio de OpenCode. **Probado.**
- El icono de modo va a la derecha de la cabecera, junto al de ocultar la barra: llevarlo junto al menú ocuparía el hueco desde el que se arrastra la ventana, porque OpenCode no deja arrastrar desde lo que pinta un plugin.
- Con menos de 1024 de ancho, Inicio conserva la columna de bots; el de OpenCode pasa a una sola, con los proyectos dentro del buscador.
- Con otro plugin que pinte en la misma parte de la barra lateral, la sección de los bots va primero y ocupa todo el alto: la del otro no se ve en Bots. Si el otro pide ir antes (`order` menor que −1000), la lista de bots baja y tapa el botón «Nueva sesión». **Probado.**
- Inicio, Kanban y Bandeja llevan los márgenes de Inicio. Automatizaciones va de borde a borde, salvo con la barra escondida: sus textos y botones quedan más adentro, a la mitad del ancho de la barra por cada lado.
- En Automatizaciones, los botones de arriba son algo más grandes que en Normal y el código de un script sale en un recuadro: son los componentes que OpenCode da a un plugin. Los textos largos salen enteros, sin «Leer más». No se enseñan la caducidad ni los argumentos de un script, ni está «Arreglar en una sesión». Una que empieza por su horario con la pantalla abierta no sale «En ejecución» hasta que algo recarga la lista.
- Con menos de 1024 de ancho se ve debajo el pie de OpenCode, cuyo «Automatizaciones» lleva a las de los bots; en una ventana estrecha asoma arriba su selector de proyectos.
- La página «Bots» sale al final del menú de Ajustes. Ajustes pone el teclado en su buscador: con el menú propio encima, lo que se teclee sin pulsar antes un campo va a él.
- En Ajustes, salir de «Bots» a otra página y volver al instante deja abiertas las secciones de extensiones que lo estaban: OpenCode tarda un momento en avisar del cambio. **Probado.**
- Ctrl+Mayús+F abre en Bots el buscador de OpenCode.
- «Fijar» de los tres puntos del chat usa las fijadas de OpenCode, que un plugin no puede leer: no salen en las de Bots. Exportar tampoco está en el botón derecho.
- El panel de modelos no tiene favoritos, y el modelo de un bot entra en los recientes de OpenCode.
- El icono de un bot es plano, sin el relieve del de un proyecto. Cambiar su nombre desde Proyectos se deshace: manda el del bot.
- El contador de un bot plegado sale siempre, aunque esté apagado en «Opciones de lista». Un lector de pantalla oye si la fila despliega o recoge, pero no su estado.
- La ventana carga como mucho 200 sesiones sin archivar y 200 archivadas por bot.

**Automatizaciones y tarjetas**
- Si se elimina la sesión en que se pidió una automatización, OpenCode pausa las de script y las de «sesión nueva» y no deja asignarles otra. Con una tarjeta con fecha, basta volver a guardar la fecha.
- Un script creado por el bot corre en la carpeta del bot, salvo que el comando entre en otra. Al guardarlo desde la pantalla pasa a empezar en la de trabajo, si hay una elegida.
- Un formulario de un MCP sin nadie delante espera hasta su tiempo máximo, 12 horas por defecto: OpenCode no lo asocia a ninguna sesión. **Leído.**
- Comentar una tarjeta desde el tablero no cuenta como escribir en su sesión: sigue sin poder preguntar.

**Archivos**
- Si el bot y tú cambiáis el mismo ajuste, gana el último.
- Al escribir sobre un `SOUL.md` o `MEMORY.md` enlazado, el enlace se sustituye por un archivo.
- Una skill, conector o plugin con `*` o `?` en el nombre no llega a ningún bot.
