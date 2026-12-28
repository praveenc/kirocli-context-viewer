<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-dark.webp">
    <img src=".github/images/hero-light.webp" width="640" alt="Un fantasma simpático mira con una lupa un panel de bloques de colores">
  </picture>
</p>

<p align="center">
  <a href="README.md">English</a> · Español · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a>
</p>

# kirocli-context-viewer

[![verify](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml)
[![Release](https://img.shields.io/github/v/release/praveenc/kirocli-context-viewer)](https://github.com/praveenc/kirocli-context-viewer/releases/latest)
[![Node.js 22.12+](https://img.shields.io/badge/node-%E2%89%A522.12-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

*Esta es una traducción. Si difiere del [README en inglés](README.md), prevalece la versión en inglés. La interfaz y la guía de usuario están en inglés.*

Descubre qué llena la ventana de contexto de una sesión de Kiro CLI, y cuánto cuesta, mientras la sesión está en marcha.

El visor lee los archivos de sesión que Kiro CLI escribe en tu equipo. Muestra cada parte de la ventana como un bloque: las instrucciones del sistema, los archivos de steering, los esquemas de herramientas, las skills, los prompts, las respuestas, las llamadas a herramientas y sus resultados. De cada bloque ves el tamaño y qué parte de la ventana ocupa. La página se abre con cinco cifras y una lista de lo que conviene corregir. Con un clic abres el turno, la solicitud o el bloque que hay detrás de cada elemento.

Úsalo cuando modifiques un agente. Ejecuta una sesión con el cambio y compara el contexto y los créditos que consume antes de hacer push.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/session-view-dark.png">
  <img src="docs/images/session-view.png" alt="El panel de una sesión: cinco cifras, What to fix, un gráfico del contexto después de cada solicitud y lo que añadió cada turno">
</picture>

Abre cualquier bloque para ver por qué está ahí, cómo reducirlo y qué contiene:

![El inspector sobre el panel: una ejecución de pruebas que ocupa el 55 % de la ventana usada, con el motivo y una solución](docs/images/inspector.png)

Las capturas muestran datos de prueba. Todos los nombres y números que aparecen son inventados.

## Antes de empezar

Necesitas:

- **Node.js 22.12 o posterior**, con npm. Para comprobarlo, ejecuta `node --version`.
- **Kiro CLI 3.14** o una versión cercana. El visor lee el almacén de sesiones de `~/.kiro/sessions/`. No lee el almacén antiguo de `~/.kiro/sessions/cli/`.
- **Linux o macOS** y un navegador actual: Chrome 123, Firefox 120, Safari 17.5 o posterior.
- **Un equipo que solo uses tú.** El visor no tiene inicio de sesión. Consulta [Privacidad y seguridad](docs/guide.md#privacy-and-security).

## Instalación

1. Obtén el código:

   ```sh
   git clone https://github.com/praveenc/kirocli-context-viewer.git
   cd kirocli-context-viewer
   ```

2. Instala las dependencias. Este paso también compila el visor.

   ```sh
   npm install
   ```

Para actualizarlo más adelante, ejecuta `git pull` y luego `npm install` en la misma carpeta.

## Inicio

1. En la carpeta del repositorio, inicia el visor:

   ```sh
   npm start
   ```

   El comando muestra la dirección en la que escucha y una URL:

   ```text
   kcv listening on 127.0.0.1:4680
   http://127.0.0.1:4680/
   ```

2. Abre la URL en un navegador.
3. Elige una sesión de la lista. La última que iniciaste aparece arriba.
   - Para buscar una sesión, escribe en el cuadro de búsqueda. Pulsa `/` para ir al cuadro y Enter para abrir la única coincidencia.
   - Para acotar la lista, elige un agente, una carpeta, un intervalo de tiempo o un estado. Haz clic en el nombre de un agente de la lista para mostrar solo sus sesiones.
   - Haz clic en el encabezado de una columna para ordenar por ella.
4. Usa Kiro CLI como siempre. La vista se actualiza a medida que Kiro CLI escribe en la sesión. No hace falta recargar la página.
5. Para volver a la lista de sesiones, haz clic en **Kiro context viewer**, arriba a la izquierda.
6. Para detener el visor, pulsa Ctrl+C.

Para pasar una opción a `npm start`, pon `--` delante, por ejemplo `npm start -- --port 4600`.

Para abrir otra sesión sin volver a la lista, haz clic en **Sessions** en la barra superior. La lista se abre sobre la vista y conserva tus filtros. Pulsa Escape para cerrarla.

![La lista de sesiones con su cuadro de búsqueda y sus filtros](docs/images/session-list.png)

Las sesiones que aún no tienen ninguna solicitud al modelo están ocultas. Selecciona *Show sessions with no model request* para verlas.

### Opcional: ejecutarlo como `kcv` desde cualquier carpeta

`npm start` solo funciona en la carpeta del repositorio. Para iniciar el visor desde cualquier carpeta con el comando corto `kcv`:

1. En la carpeta del repositorio, ejecuta:

   ```sh
   npm link
   ```

   Es posible que el comando termine sin mostrar nada. Es normal.

2. Abre una nueva ventana de terminal.
3. Ejecuta `kcv --version`. El comando muestra la versión, por ejemplo `0.3.0`.

Si el paso 3 muestra `command not found`, la carpeta donde npm coloca los comandos no está en tu `PATH`:

1. Ejecuta `npm prefix -g`. El comando muestra una carpeta, por ejemplo `/opt/homebrew` o `~/.nvm/versions/node/v22.12.0`.
2. Si instalaste Node.js con mise, ejecuta `mise reshim`. Si lo instalaste con asdf, ejecuta `asdf reshim nodejs`. Después, repite el paso 3.
3. Si no, añade a tu `PATH` la subcarpeta `bin` de esa carpeta. En zsh, el shell predeterminado de macOS, ejecuta este comando y abre una nueva ventana de terminal:

   ```sh
   echo 'export PATH="$(npm prefix -g)/bin:$PATH"' >> ~/.zshrc
   ```

Siempre puedes usar `npm start --` en lugar de `kcv`. En el resto de este README, `kcv` y `npm start --` hacen lo mismo.

### Opciones

| Opción | Uso |
|---|---|
| `--port 4680` | Escucha en otro puerto. `--port 0` elige un puerto libre. |
| `--session sess_<id>` | Muestra una URL que abre esta sesión. |
| `--open` | Abre la URL en tu navegador predeterminado. |
| `--kiro-home ~/.kiro` | Lee un directorio principal de Kiro CLI situado en otra carpeta. |
| `--help` | Muestra todos los comandos y opciones. |

### Ver desde otro equipo

El visor escucha solo en 127.0.0.1. Para verlo desde tu portátil mientras se ejecuta en un equipo remoto, redirige el puerto por SSH. No abras el puerto a la red.

1. En tu portátil, ejecuta:

   ```sh
   ssh -L 4680:127.0.0.1:4680 you@devbox
   ```

2. En el equipo remoto, en esa sesión SSH, ve a la carpeta del repositorio y ejecuta `npm start`.
3. En tu portátil, abre `http://127.0.0.1:4680/`.

### Si algo va mal

| Mensaje o síntoma | Qué hacer |
|---|---|
| `kcv: port 4680 is in use` | Otro programa usa el puerto. Ejecuta `npm start -- --port 4700`, o `npm start -- --port 0` para usar cualquier puerto libre. |
| `kcv: no session store at …/sessions` | Kiro CLI todavía no ha escrito ninguna sesión. Ejecuta `kiro-cli` una vez. Si el directorio principal de Kiro CLI está en otra carpeta, pasa `--kiro-home`. |
| `kcv: command not found` | Usa `npm start --` en la carpeta del repositorio, o consulta [Opcional: ejecutarlo como `kcv` desde cualquier carpeta](#opcional-ejecutarlo-como-kcv-desde-cualquier-carpeta). |
| La lista de sesiones está vacía | El visor solo muestra sesiones V3. Comprueba que `~/.kiro/sessions/` contiene archivos. |
| La página dice "This session does not exist" | El enlace es incorrecto o los archivos de la sesión ya no existen. Haz clic en *Show all sessions*. |
| Los números parecen incorrectos tras actualizar Kiro CLI | Ejecuta `kcv doctor`. Consulta [Después de actualizar Kiro CLI](docs/guide.md#after-a-kiro-cli-upgrade). |

## Más información

La [guía de usuario](docs/guide.md) (en inglés) contiene el resto:

- [Leer la vista](docs/guide.md#read-the-view): cada panel y de dónde sale cada número.
- [Después de actualizar Kiro CLI](docs/guide.md#after-a-kiro-cli-upgrade): comprueba el visor con `kcv doctor`.
- [Añadir un tipo de bloque](docs/guide.md#add-a-block-type): añade o renombra tipos de bloque sin cambiar el código.
- [Límites](docs/guide.md#limits): lo que Kiro CLI no registra y lo que el visor no puede mostrar.
- [Privacidad y seguridad](docs/guide.md#privacy-and-security): lo que el visor lee, guarda y enmascara.
- [Desarrollo](docs/guide.md#develop): ejecuta las pruebas y la verificación completa.

## Contribuir

Los informes de errores y las pull requests son bienvenidos. Lee primero [CONTRIBUTING.md](CONTRIBUTING.md). Nunca publiques contenido de sesiones reales: puede contener secretos.

## Licencia

MIT. Consulta [LICENSE](LICENSE). La página usa las fuentes Inter y JetBrains Mono, bajo la [SIL Open Font License](src/web/fonts/).
