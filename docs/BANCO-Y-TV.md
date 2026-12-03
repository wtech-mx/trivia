# Banco remoto y desplazamiento en TV

## Desplegar esta actualización

Sube los cambios del repositorio `trivia` y actualiza solo el juego en `juega.forjalab.com.mx`. Esta actualización no cambia el esquema MySQL y no requiere reimportar el SQL de preguntas.

## Activar el banco remoto

El acceso local en `localhost` sigue funcionando como antes. En el servidor, `/banco` y sus operaciones requieren HTTPS, usuario y contraseña mediante el diálogo de autenticación del navegador. La contraseña del administrador es independiente de la contraseña MySQL.

En el `.env` privado del juego agrega:

```dotenv
TRIVIA_EDITOR_USERNAME=admin
TRIVIA_EDITOR_PASSWORD_HASH='$2y$...HASH_COMPLETO...'
```

Usa el hash completo generado para tu contraseña, con comillas simples. El ejemplo anterior no es una credencial válida. No guardes la contraseña en texto plano en `.env`, no uses la contraseña de MySQL para el banco y no publiques el archivo de acceso preparado.

Para crear/cambiar la contraseña desde Terminal/SSH, en la raíz del juego:

```sh
php artisan trivia:editor-password --user=admin
```

El comando pide y confirma la contraseña de forma oculta, guarda su hash en `.env` y limpia la caché de configuración. Requiere 12 caracteres como mínimo y 72 bytes como máximo.

Si configuraste las líneas manualmente en cPanel:

```sh
php artisan config:clear
```

Si no tienes Terminal y existe `bootstrap/cache/config.php` del juego, puedes eliminar únicamente ese archivo de caché desde el Administrador de archivos. Conserva `.env`, `bootstrap/cache` y los demás archivos.

Después abre `https://juega.forjalab.com.mx/banco`. El navegador pedirá las credenciales y las operaciones seguirán usando MySQL. Tras cambiar una contraseña, el navegador puede volver a pedirla; cerrar sus ventanas privadas elimina las credenciales que guardó para esa sesión. Para equipos compartidos conviene administrar desde una ventana privada y cerrarla al terminar.

Si no has configurado el hash, aparecerá una explicación de activación con estado 503. Sin credenciales se responde 401; diez intentos incorrectos desde una dirección producen una espera de diez minutos. Los cambios del editor también conservan la comprobación de cabecera del propio juego para evitar envíos desde otras páginas.

## Navegar en TV

El menú y la sala ahora tienen un contenedor desplazable dentro de la pantalla. Si el contenido supera la altura disponible y la pantalla es ancha o está en pantalla completa, aparecen `Ver más` y `Subir` en una esquina. Son botones que se pueden enfocar y activar con el control remoto.

También funciona el desplazamiento normal con rueda, gesto táctil o teclas RePág/AvPág. En el menú, las flechas verticales desplazan cuando no estás dentro de un control. Las flechas de los minijuegos conservan su función. Los diálogos y la pausa continúan superpuestos.

Si la TV conserva la versión vieja, recarga la página o cierra el navegador de la TV y vuelve a abrirlo. Se actualizaron las versiones de los recursos de pantalla para renovar su caché.

## Pruebas

`php tests/editor-access.php` verifica la protección, la edición remota y el límite de intentos, revirtiendo sus preguntas temporales al terminar. Ejecutar en desarrollo con la base exclusiva del juego.

## Ajuste automático de la pantalla principal

En pantallas de anfitrión con al menos 900 píxeles de ancho, el juego adapta el tamaño de la pregunta, los mensajes, la respuesta correcta y las pistas a la altura útil. Al cambiar de fase vuelve al inicio de la pantalla. El tablero reserva espacio para los equipos y los resultados antes de medir la animación de las fichas. El desplazamiento manual queda como respaldo para contenido excepcional.

Los iconos del menú, categorías, tablero, dado, fichas y avisos usan SVG locales: no dependen de los emojis o fuentes instalados en la televisión. Las letras y los números de las casillas conservan sus etiquetas.

Después de desplegar, recarga el navegador de la TV para cargar partida.js versión 43, iconos.js y tv-layout.js. No hay cambios en MySQL ni en los datos de preguntas para esta actualización.
