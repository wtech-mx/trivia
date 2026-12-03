# Trivia Rift

## Almacenamiento MySQL y despliegue

El juego admite MySQL para preguntas, partidas, ranking e historial de rotación. Consulta [la guía de instalación en cPanel](docs/MYSQL-CPANEL.md). El modo se configura con TRIVIA_STORAGE en el archivo privado .env. Las instrucciones de archivos más abajo describen el modo anterior, disponible como respaldo durante la migración.


## Ver la pantalla ahora

En Laragon, abre `http://localhost/TriviaRift/public/`. Pulsa **Preparar partida** para generar una sala y una invitación.

Los teléfonos deben estar en la misma Wi-Fi que la computadora. Escanea el QR, escribe el nombre del equipo, elige una ficha y pulsa **Confirmar equipo**. La ficha se reserva al tocarla. Al confirmar todos, empieza automáticamente una cuenta regresiva de cinco segundos. En la pantalla principal puedes activar el sonido desde la sala de espera.

Si el QR apunta a otra interfaz de red, usa **Ajustar dirección para celulares** y escribe la IPv4 de Wi-Fi que muestra `ipconfig`. También puedes abrir el menú en la computadora usando esa IPv4 en lugar de `localhost`.

## Ejecutar con Laravel

Con PHP 8.2 o posterior y Composer disponibles, abre una terminal en esta carpeta:

```sh
composer install
php artisan serve
```

Abre http://127.0.0.1:8000. Para probar con otros dispositivos mediante Artisan, usa `php artisan serve --host=0.0.0.0`. La sala guarda su estado en `storage/app/trivia-rooms`; no necesita una base de datos.

## Ajustar el diseño

- `public/vista.html` contiene la estructura y los textos del menú.
- `public/juego.css` contiene los colores, el diseño adaptable y las animaciones.
- `public/juego.js` contiene el menú, los colores de categorías y la prueba del dado.

## Agregar canciones en español

Desde el menú en `localhost`, abre **Banco de preguntas**. Elige Música y una pista de audio, adjunta el audio y escribe las cuatro opciones. Puedes subir la canción completa y elegir el inicio y el fin del fragmento, por ejemplo 1:20 a 1:25. Puedes previsualizarlo antes de guardar. El editor también admite imágenes y videos en cualquier categoría. Los archivos de pista se guardan en `public/media/editor` y el catálogo en `storage/app/trivia-editor`.

El método de archivo sigue disponible para cargar varios fragmentos:

1. Guarda los fragmentos que quieras usar en `public/media/musica`. Se admiten MP3, WAV, OGG y M4A. Usa nombres de archivo con letras ASCII, números, guiones o guiones bajos.
2. Crea `storage/app/trivia-musica.json` en UTF-8. Añade una entrada por fragmento, con su duración real en segundos y cuatro títulos distintos. El título correcto va primero en el archivo. El juego mezcla las opciones al mostrarlas.

```json
[
  {
    "archivo": "fragmento-01.mp3",
    "segundos": 8,
    "opciones": ["Título correcto", "Otra canción", "Tercera canción", "Cuarta canción"]
  }
]
```

Puedes mezclar rancheras, pop, reguetón y baladas de distintas épocas en ese mismo archivo. Las entradas incompletas o con archivos ausentes se omiten.

## Importar preguntas desde Excel

Abre **Banco de preguntas → Importar desde Excel** y descarga la plantilla. Conserva los encabezados de la primera hoja, escribe una pregunta por fila y marca la respuesta correcta con A, B, C o D. También puedes usar CSV UTF-8 con coma o punto y coma.

El importador admite hasta 6,000 filas y omite preguntas repetidas dentro de la misma categoría. Si encuentra filas inválidas, indica sus números para que puedas corregirlas antes de guardar.

Para preguntas con imágenes, escribe los nombres en `imagen_pista` o `imagen_a` a `imagen_d` y adjunta un ZIP con los archivos JPG, PNG o WebP en su raíz. Usa el Banco para agregar pistas de audio y video.

Los niveles son Fácil, Medio y Difícil. Al preparar una sala, Mezclada combina los tres. Las preguntas anteriores sin dificultad se consideran de nivel Medio. +18 se activa manualmente y queda fuera de Fácil.

## Ranking mensual

El menú permite consultar las victorias del mes actual y cambiar de mes. El ranking cuenta una victoria por equipo y partida terminada. En caso de empate, se acredita a cada equipo que compartió el primer lugar. El mes se calcula con la hora de Ciudad de México.


