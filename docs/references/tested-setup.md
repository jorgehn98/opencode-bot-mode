# Configuración probada

Fecha: 30 de diciembre de 2026. Las demás configuraciones no están comprobadas, salvo donde se indica.

| Ajuste | Valor usado |
|---|---|
| OpenCode | 2.7.0, aplicación de escritorio y servidor |
| Sistema | Fedora 44, Wayland. En macOS y Windows no se ha probado |
| Contrato de plugins de interfaz | 1.22, experimental |
| Diseño | **Barra lateral** (Ajustes > Preferencias > General > Diseño), con sesiones recientes |
| Idioma | Español. Las pantallas, también en inglés, francés, alemán y árabe, y cambiando de idioma con la aplicación abierta. En los demás solo se ha comprobado que no falta ningún texto |

## Qué hace falta

| | Qué | Para qué |
|---|---|---|
| **Necesario** | OpenCode 2.7.0, aplicación de escritorio | Con una versión anterior no funcionan ni el arrastre de las fijadas ni la búsqueda, y la sección de los bots se coloca mal |
| **Necesario** | Diseño de barra lateral | Ahí viven los iconos de modo y la lista de bots |
| **Necesario** | Un proveedor con al menos un modelo | Los bots usan los ya conectados |
| **Opcional** | Engram 3.9.0, como conector llamado `engram` | Memoria a largo plazo. Sin él todo lo demás funciona |
| **Opcional** | Un modelo barato para los títulos (`agents.title.model`) | Pone nombre a las sesiones sin gastar el modelo principal |

## Cómo se ha probado

- **Recorridos automáticos:** en un entorno aislado y limpio, con un modelo falso y el `engram` real sobre una base vacía. Ventanas de 1300 y 900 de ancho, el panel en su mínimo y su máximo, tema claro y oscuro.
- **A mano:** bots con modelos reales de DeepSeek, en chats, encargos, tarjetas y automatizaciones.
- **Desde el paquete:** instalado, usado y desinstalado siguiendo el README, con un plugin de npm y otro de Git activados solo en un bot.
- **Con una suscripción de Claude:** el bot General, en un chat.
- **Sin probar:** macOS y Windows.

## Otras configuraciones

- **Pestañas arriba (Diseño: Pestañas).** OpenCode no tiene ahí el hueco del panel: no aparecen los iconos de modo ni la lista de bots. No forma parte del alcance actual.
- **Lista lateral manual.** Se ve igual que con sesiones recientes.
