# Trivia Rift en MySQL

Los datos del juego se guardan en MySQL cuando `TRIVIA_STORAGE=mysql`. Las imágenes, audios y videos permanecen en `public/media`; MySQL conserva sus rutas relativas. No se necesita Node, Redis ni un servidor de WebSockets para esta migración.

## Qué contiene cada tabla

- `trivia_questions`: todas las preguntas (incluidas las del juego original), categoría, dificultad, cuatro opciones, índice correcto, imágenes y pistas multimedia. Los identificadores anteriores se conservan.
- `trivia_rooms`: equipos, fichas reservadas, participantes, votos, tablero, tiempos, pausas y estado completo de cada partida/minijuego. Las modificaciones usan transacciones y bloqueos de fila para evitar que dos teléfonos sobrescriban sus acciones.
- `trivia_wins`: victorias por partida y nombre de equipo normalizado. Los empates conservan la regla existente y las prácticas quedan fuera. Una misma partida no suma otra victoria al refrescar.
- `trivia_state`: historial de rotación de preguntas y bloqueos internos.
- `trivia_migrations`: versión del esquema.

El Banco permite acceso local y acceso remoto autenticado por HTTPS. Consulta [Banco remoto y TV](BANCO-Y-TV.md) para configurarlo. Desde el momento del cambio, editar archivos PHP de preguntas o el catálogo anterior no modifica las preguntas de MySQL.

## Instalación inicial en cPanel con phpMyAdmin

1. Usa una base **exclusiva del juego**. En cPanel → Bases de datos MySQL crea la base y el usuario, y asigna ese usuario a esa base con todos los privilegios. Copia los nombres completos: algunas cuentas añaden un prefijo, por ejemplo `cuenta_trivia`. El host suele ser `localhost`; compruébalo en tu hosting.
2. Haz respaldo del despliegue y de los datos actuales del juego. Si el servidor ya contiene preguntas o victorias nuevas que no están en la copia local, no reemplaces su base con el SQL local: usa la importación de archivos del servidor descrita abajo o combina ambos orígenes en una copia de prueba.
3. Sube los cambios de código de este repositorio y conserva `public/media` completo. La raíz pública del subdominio debe apuntar a `public`. `storage`, `vendor`, `.env` y el SQL no deben ser públicos. Estos cambios pertenecen exclusivamente al juego, no al sitio principal de ForjaLab.
4. En phpMyAdmin selecciona **la base vacía del juego**, abre Importar y elige el SQL generado con `trivia:export-sql`. El SQL incluye tablas, preguntas, partidas y ranking. No contiene `DROP TABLE` ni cambia la base de otros proyectos. `INSERT IGNORE` evita duplicados si se repite, pero no fusiona ediciones ni sustituye registros existentes; úsalo como instalación inicial.
5. Crea o ajusta el archivo privado `.env` del juego:

```dotenv
APP_NAME="Trivia Rift"
APP_ENV=production
APP_KEY=base64:GENERAR_UNA_CLAVE_PROPIA_DEL_SERVIDOR
APP_DEBUG=false
APP_URL=https://juega.forjalab.com.mx
TRIVIA_STORAGE=mysql
DB_CONNECTION=mysql
DB_HOST=localhost
DB_PORT=3306
DB_DATABASE=trivia
DB_USERNAME=trivia
DB_PASSWORD="TU_CONTRASENA_REAL"
CACHE_STORE=file
SESSION_DRIVER=file
LOG_CHANNEL=single
```

Usa los nombres con prefijo si cPanel los muestra. No subas `.env` a Git ni compartas su contraseña. No copies las credenciales locales de Laragon al hosting. Si ya existe `APP_KEY`, consérvala.

6. PHP debe ser 8.2 o superior y tener PDO MySQL, mbstring, fileinfo, OpenSSL, DOM/XML; ZIP se usa para importar Excel/ZIP. Configura PHP solo para el subdominio del juego. `storage` y `bootstrap/cache` deben permitir escritura al usuario del hosting; no uses permisos 777.
7. Si tienes Terminal/SSH, ejecuta desde la raíz del proyecto (con el ejecutable PHP 8.2+ de tu hosting):

```sh
php artisan config:clear
php artisan trivia:database-status
php artisan migrate:status
```

Para generar una clave inicial, `php artisan key:generate --force` (solo si todavía no hay clave). Si no hay Terminal, configura una clave `base64:` de 32 bytes aleatorios mediante una herramienta local y elimina únicamente la caché `bootstrap/cache/config.php` del juego, si existe. No crees un instalador web público.

8. Comprueba desde computadora y teléfono: crear sala → dos equipos → fichas distintas → ambos listos → dado → pregunta y respuesta → pausa → duelo → terminar y consultar ranking. Si faltan imágenes, revisa `public/media/editor`, no la conexión MySQL.

## Alternativa: importar los archivos que ya están en el servidor

Úsala si tienes Terminal/SSH y quieres conservar los datos más recientes del servidor. El importador no depende de que esté activo el modo de archivos.

1. Detén las partidas y ediciones mientras haces la copia y el cambio.
2. Configura las credenciales MySQL en `.env`, manteniendo inicialmente `TRIVIA_STORAGE=files`.
3. Conserva los archivos originales de `storage/app` y todos los archivos multimedia.
4. Ejecuta:

```sh
php artisan config:clear
php artisan migrate --force
php artisan trivia:import-legacy --dry-run
php artisan trivia:import-legacy
php artisan trivia:database-status
```

5. Cambia a `TRIVIA_STORAGE=mysql` y ejecuta `php artisan config:clear`. Verifica las partidas nuevas antes de volver a jugar.

El importador lee el banco personalizado, las preguntas base, las dificultades, la lista opcional `trivia-musica.json`, las salas anteriores y su historial de rotación. No borra archivos y no sobrescribe identificadores que ya estén en MySQL. Puede recibir otra carpeta con `--path=/ruta/storage/app`. Copiar salas conserva sus claves de acceso: trata los respaldos como datos privados.

## Actualizaciones posteriores

- Actualizar código con Git no importa ni borra preguntas de MySQL. El `.env` y las bases permanecen en cada servidor.
- Los archivos antiguos quedan como respaldo. Tras el cambio ya no son el origen de lectura de preguntas o partidas; no los borres hasta verificar el despliegue.
- Para cambios del esquema usa `php artisan migrate --force`. Nunca uses `migrate:fresh`, `migrate:reset` ni `migrate:refresh` sobre una instalación con datos.
- Para un respaldo inicial/traslado: `php artisan trivia:export-sql /ruta/privada/trivia-respaldo.sql`. Para respaldos periódicos de una instalación activa usa además phpMyAdmin/cPanel y copia `public/media`; el SQL no contiene los archivos de audio o imagen.
- No reimportes el SQL inicial en cada actualización ni reemplaces la base del servidor con una copia local antigua.
- Local y servidor son bases independientes: las preguntas creadas localmente no se sincronizan solas. Para editar en el servidor configura el [acceso administrativo del Banco](BANCO-Y-TV.md).

## Verificación local

```sh
php tests/mysql-integration.php
php tests/mysql-concurrency.php
```

La prueba de integración usa la base exclusiva de Trivia y revierte sus cambios de prueba. La segunda usa un código de sala aleatorio, lanza cuatro clientes simultáneos y elimina solo esos datos al terminar. Ejecútalas en desarrollo, sin jugadores activos.
