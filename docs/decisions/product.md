# Cómo funciona el modo bots

Lo que hace el plugin. Si algo no está aquí, no se construye.

**Criterio:** sencillo y que funcione a la perfección. Lo que OpenCode ya hace, se usa. Ante la duda, fuera.

**Normal** es OpenCode como estaba; **Bots** es lo que añade el plugin. Lo que no se consigue separar del todo, porque OpenCode no deja a un plugin, está en los límites de [arquitectura](../architecture/overview.md#límites-aceptados).

## Bots y grupos

- Un bot tiene nombre, descripción, identidad, modelo, carpeta de trabajo, skills, conectores y plugins. Se crea en Inicio o en Ajustes, «Bots», y pide nombre y descripción; lo demás, el grupo incluido, se cambia después en sus ajustes.
- **Carpeta de trabajo:** el bot empieza siempre en ella, o en la suya si no se elige. Desde ahí puede leer, cambiar y ejecutar en cualquier otra, como una sesión normal.
- Tres niveles: todos los bots, grupo y bot. Lo de arriba llega abajo, y un bot puede quitarse algo.
- El grupo es opcional: uno o ninguno.
- Se puede renombrar y eliminar. Al eliminarlo desde la aplicación, su carpeta va a la papelera, sus chats se archivan y sus automatizaciones se borran.
- **General** viene de serie, no se elimina y sabe cómo se configura todo.

## Identidad y memoria

- Sus instrucciones se suman a las que OpenCode da a cualquier sesión, y salen de `AGENTS.md` (reglas comunes y de grupo), `SOUL.md` y `MEMORY.md`. Los vacíos no se envían.
- `SOUL.md` empieza vacío. Lo escribe el usuario, o el bot cuando se lo pide.
- En una conversación, el bot tiene la instrucción de añadir a `MEMORY.md` solo cuando el usuario lo pide.
- «Repaso diario de MEMORY.md», en los ajustes de todos los bots y apagado de serie, lo reescribe además cada día a partir de las conversaciones con algo nuevo: añade lo que merece estar siempre delante, sustituye lo que cambió, quita lo que sobra y lo deja corto, unos 2.000 caracteres como mucho. Es una llamada a un modelo por bot, sin sesión: el elegido ahí o, sin elegir, el del bot. El archivo anterior queda en `MEMORY.previous.md`.
- Si la llamada del repaso falla, se intenta en la siguiente vuelta, y si el usuario o el bot cambian el archivo mientras tanto, se deja como está.
- Las sesiones de los bots no entran en el repaso de la memoria personal de OpenCode.
- De la configuración normal de OpenCode, un bot recibe proveedores, modelos, agentes y permisos. Puede lo mismo que una sesión normal, con dos diferencias: en su carpeta de trabajo no se le pregunta, y no maneja sesiones de OpenCode (abrir, mover, escribir en otras, copias de trabajo), porque entre bots se hablan con encargos.
- Engram es opcional. Con él guarda en el proyecto de su grupo, o en el suyo si no tiene grupo, y firma con su nombre. Busca en ese proyecto, y en los demás si hace falta, diciendo de cuál sale.

## Skills, conectores y plugins

- Además de las que se le asignan, un bot tiene siempre las skills de su carpeta de trabajo, o de su propia carpeta si no tiene otra: las de `.opencode/skills`, `.opencode/skill`, `.agents/skills` y `.claude/skills` de esa carpeta misma, ni de las de arriba ni de las de abajo. No se asignan ni se apagan, se ven en los ajustes del bot, y una con el nombre de otra de la biblioteca la sustituye y sale solo ahí.
- Un bot recibe siempre, desde el primer mensaje, el `AGENTS.md` de su carpeta de trabajo, o de la suya si no tiene otra; sin él, el `CLAUDE.md`. Solo el de esa carpeta: ni los de arriba ni el global del usuario. No tiene interruptor.
- Lo que se asigna sale solo de `~/.config/opencode-bots`: las skills de `skills/`, los plugins de `plugins/` y, en `opencode.json`, los MCP con sus claves y los plugins de npm o Git. Lo del OpenCode del usuario no llega a un bot (salvo que su carpeta de trabajo sea la que lo tiene), y lo de los bots no llega a Normal.
- En los ajustes se dice **quién usa cada uno** con un interruptor: todos, un grupo o un bot, y un bot puede apagar uno compartido. Los tres van igual, también los plugins que son un archivo suelto.
- Cada cosa sale una sola vez, en el nivel más alto que la tiene (todos, grupo, bot), y lo asignado más abajo se conserva para cuando deje de venir de arriba.
- El inicio de sesión de un conector se hace en OpenCode. Dos cuentas del mismo servicio son dos conectores con nombres distintos.

## Ajustes

- Todo está en Ajustes, página «Bots», como los proyectos de OpenCode, en este orden: la lista de bots con su buscador, los grupos, lo de todos los bots y sus extensiones. Cada bot y cada grupo tiene su página, y la de un grupo enseña sus bots en General. «Ajustes del bot», en su menú, la abre. En una ventana ancha se ve como la de un proyecto: el menú de Ajustes cambia por «Volver a bots», General y Extensiones, con el nombre del bot o del grupo como título.
- Cada cosa se guarda al cambiarla; los textos, al salir del campo.
- Las extensiones van en secciones con su número, siempre plegadas al llegar: en un bot, las suyas, las de su carpeta de trabajo si tiene, las compartidas con todos, las compartidas con su grupo si está en uno, y las disponibles; en un grupo, las suyas, las compartidas con todos y las disponibles; en las de todos, las activadas y las disponibles. Una vacía sale igual y lo dice al abrirla; las disponibles dicen dónde se añaden más, haya o no.
- La carpeta de trabajo es una fila con la ruta que usa el bot, y la ruta es el botón. Elegir la suya es no tener otra.
- El icono de un bot es una imagen, con los formatos que admite OpenCode para un proyecto, o su inicial con color.
- El modelo se elige en un panel junto a su fila, como el del cuadro de escribir: buscador, recientes, los demás por proveedor y el razonamiento abajo. Sin elegir, la fila enseña el que se usaría. Si falla, pasa lo mismo que en una sesión normal.
- Una sesión nueva de un bot empieza con su modelo y su razonamiento; lo que se cambie ahí se respeta. Normal no cambia.
- **Configurar hablando:** los ajustes son archivos. Se le pide a General, o al propio bot, y los edita con las herramientas de OpenCode.

## Sesiones

- Un bot funciona como un proyecto de Normal. Pulsar su fila despliega o recoge sus sesiones, que empiezan desplegadas y se recuerdan así; el «+» que sale al pasar por encima abre una sesión nueva suya. Desplegado lleva la línea vertical junto a sus sesiones y plegado, cuántas tiene.
- No hay chat principal. Para hablar siempre en la misma sesión, se fija y no se archiva.
- Las fijadas de todos los bots salen juntas en «Fijadas», con el icono de su bot, y se reordenan arrastrando la fila, como en OpenCode. Las demás van bajo su bot, por última actividad.
- Clic derecho: renombrar, fijar, marcar como no leída, copiar, archivar y eliminar. Las archivadas se ven en Inicio.
- Una bifurcada sale como una sesión más de su bot; las conversaciones laterales de `/btw`, no, como en Normal.
- El estado de un chat se pinta como en OpenCode. Un bot plegado enseña el de sus chats si todos los que tienen algo que decir están igual, y, si no, un punto partido en dos con los colores del tema de los dos estados que más importan, por el orden de OpenCode (te necesita, trabajando, falló, terminado; trabajando, el color de su radar); desplegado, nada. Los fijados llevan el suyo y no cuentan para su bot.
- Compactación: un único porcentaje para todos los bots y sus subagentes, 60 % por defecto.

## Encargos entre bots

- Un encargo es un mensaje a una sesión de otro bot, como los mensajes entre sesiones de OpenCode, eligiendo antes el bot. Va a una sesión nueva, con título y modelo si se dicen (si no, el del bot), o a una que ya exista, también si la abrió el usuario, y puede esperar a que acabe lo que tiene.
- La respuesta no vuelve sola: quien la quiere la pide en el mensaje, y el otro la envía a su sesión.
- El bot que encarga recibe la sesión y puede seguir en ella; si abre una nueva o continúa lo decide el modelo.
- General puede elegir a cualquiera. Los demás, solo a bots de su grupo, a bots sin grupo y a General. A una sesión que te ha escrito se le puede contestar siempre.
- Sin topes: los bots hablan entre ellos lo que haga falta.
- Las sesiones de Normal no tienen encargos ni tarjetas.

## Automatizaciones, Kanban y bandeja

Un encargo es para pedir algo ahora; una tarjeta, para un trabajo que seguir en el tablero (tiene fecha, espera a otro, pasa por varios bots o la pide el usuario); una automatización, para lo que se repite o salta solo.

- **Automatizaciones:** las de OpenCode, de un bot, con mensaje o script, a una sesión nueva o a una concreta. La pantalla es como la de OpenCode, a todo el ancho: las activas por grupo y bot, y después «Pausada» y «Completada», plegada. Se filtran por grupo y por bot cuando hay de más de uno. Se crean como en OpenCode: una sesión nueva con `/automation` escrito, del bot de la elegida o del filtro, y si no, de General. La pantalla las edita.
- **Kanban:** una tarea es una tarjeta con su línea de tiempo. Columnas: Programadas, En cola, En curso, Te necesitan y Hechas.
  - Está hecha solo si su bot la termina. Si su turno acaba sin terminarla ni pasarla, falla o pregunta, te necesita, y también si se elimina su bot. Mientras espera a otro bot o a un subagente, sigue en curso.
  - Al terminarla, su resultado es obligatorio y llega al chat que la creó, que puede ser la sesión de otra tarjeta. Si la hizo el usuario en el tablero, o ese chat ya no está, se queda en la tarjeta. La que esperaba recibe el resultado de la anterior.
  - Lo que comentas le llega al bot que la tiene: con eso sigue, o la reabre si estaba hecha. Para dársela a otro, cambias su bot, y el que la tenía se detiene.
  - Un bot puede apuntar algo en la suya, pasarla a otro, programarla o terminarla. También comentar la de otro, que la lee y sigue o la reabre, igual que cuando comentas tú. Con los mismos destinos que los encargos y sin tope de pases.
  - Todos los bots pueden ver el tablero entero: las tarjetas con su bot, columna, fecha y a cuál esperan, y una con su descripción, comentarios y resultado.
  - Una tarjeta con fecha tiene su sesión desde que se programa, y no sale en ninguna lista hasta que empieza.
  - Las hechas salen del tablero a los siete días. Eliminar una archiva su sesión y arrancan las que la esperaban.
- **Bandeja:** las sesiones que abren las dos, con filtro por bot, por Automatizaciones y por Kanban. Al escribir en una, pasa a ser una sesión normal. Lo terminado se archiva a los siete días, salvo lo fijado y las tarjetas sin terminar. Su punto en el menú no enseña nunca el radar: las sesiones trabajando no cuentan.
- **Sin nadie delante:** en las sesiones que abren las tarjetas y las automatizaciones, mientras no escribas en ellas, en las sesiones nuevas que abran sus encargos y en sus subagentes, el bot no pregunta y lo que pediría permiso se niega, diciéndole por qué. Lo que ya permites en tus ajustes sigue permitido. Se le avisa de que decida lo razonable y, si no puede seguir sin ti, escriba qué necesita y termine. Una tarjeta así queda en «Te necesitan» con lo último que ha escrito a la vista, y sigue con tu comentario. Una automatización o un encargo dirigidos a un chat que ya existía no lo cambian.

## Interfaz

- Se ve como OpenCode, con sus componentes. Un icono enseña el modo en el que estás y al pulsarlo pasa al otro; vive en la cabecera del panel de la izquierda y se oculta con él.
- La cabecera del chat dice «nombre del bot / nombre de la sesión», con el icono del bot.
- Menú: Nueva sesión, Inicio, Buscar sesiones, Automatizaciones, Kanban, Bandeja de entrada y los bots por grupo.
- **Inicio** tiene la estructura del de OpenCode, con cada cosa en el mismo sitio:
  - A la izquierda, los bots por grupo en lugar de los proyectos, con un «+» para añadir uno, y debajo Automatizaciones, Kanban, Bandeja de entrada, Ajustes y Ayuda.
  - A la derecha, el buscador, que filtra la lista por título o nombre del bot, y las sesiones en Fijadas, Hoy, Ayer y Anteriores, las más recientes primero. En la línea del primer grupo, las archivadas y «Nueva sesión».
  - Al entrar salen las de todos los bots, con el icono y el nombre del suyo. Pulsar un bot deja solo las suyas y pulsarlo otra vez vuelve a todas. Las de la Bandeja no salen.
- **Buscar sesiones**, en Bots, busca solo en las sesiones de los bots, por título o nombre del bot. Sin escribir salen las recientes; al escribir, también las archivadas, en su grupo. En Normal es el de OpenCode.
- En Normal, «Nueva sesión» no acaba en un bot ni cambia de modo. Un borrador de bot con algo escrito se abre en Bots.
