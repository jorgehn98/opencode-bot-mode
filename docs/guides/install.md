# Trabajar desde una copia del repositorio

Para usar el plugin basta el [README](../../README.md). Esta guía es para cambiarlo y probarlo. Las condiciones están en la [configuración probada](../references/tested-setup.md).

## Instalar

1. Clona el repositorio y ejecuta `pnpm install` dentro.
2. En `plugins` de `~/.config/opencode/opencode.json` pon la carpeta en lugar del paquete, sin quitar lo que ya tengas:

   ```json
   { "plugins": ["/ruta/a/opencode-bot-mode"] }
   ```

3. Abre OpenCode Desktop y pulsa **Habilitar** en el aviso del plugin «Bots».

Cada vez que cambian los archivos de la interfaz, OpenCode vuelve a pedir la aprobación.

## Con `~/.config` en git

Si guardas `~/.config` (o tu carpeta personal) en git, el plugin hace `git init` en cada carpeta de bot para aislarla, así que tu repositorio no incluirá su contenido. Lo demás de `~/.config/opencode-bots`, con las claves de los MCP en su `opencode.json`, sigue dentro de tu repositorio: exclúyelo (`opencode-bots/` en tu `.gitignore`) y comprueba que no haya nada ya rastreado. Si lo conviertes en repositorio cuando ya tienes bots, cierra OpenCode y ejecuta antes `for bot in ~/.config/opencode-bots/bots/*/; do git -C "$bot" init; done`.

## Probar un cambio

| Comando | Qué comprueba |
|---|---|
| `pnpm typecheck` | Tipos de las dos partes |
| `pnpm test` | Pruebas por dominio |
| `pnpm test:app <nombre>` | Un recorrido en OpenCode real y aislado: `aislamiento`, `herramientas` o `uso` (con ventana). De uno en uno: dos ventanas a la vez pueden colgar los gráficos |

Los recorridos necesitan `bwrap`, `kwin_wayland`, `dbus-run-session`, `opencode`, `engram` y el AppImage de OpenCode Desktop (variable `OPENCODE_APPIMAGE`, o `~/.local/opt/opencode/`). No tienen red ni usan tu configuración. `--dark` pinta en oscuro, `--keep` deja el entorno abierto y `BOT_MODE_SHOTS=<carpeta>` guarda las capturas.
