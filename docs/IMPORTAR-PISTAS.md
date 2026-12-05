# Importar preguntas con pistas pendientes

Actualiza primero el código del servidor y recarga el banco (Ctrl+F5). No requiere migraciones ni cambios de estructura en MySQL.

La primera hoja del Excel conserva las ocho columnas anteriores. Ahora admite además:

- `tipo_pista`: `texto`, `imagen`, `audio` o `video`. Si falta, conserva el comportamiento anterior (texto, o imagen cuando hay `imagen_pista`).
- `id_importacion`: identificador estable de hasta 80 letras, números, guiones o guiones bajos. Obligatorio para audio/video. Reimportarlo en la misma categoría omite esa pregunta y conserva las ediciones y el archivo previamente cargado.
- `referencia`: nota privada de hasta 250 caracteres, obligatoria para audio/video. Visible solo en el banco, en la tarjeta y al editar; no viaja a las preguntas de las partidas.

Las pistas de audio/video se crean sin archivo y no entran a las partidas. En Mis preguntas, filtra Música y Audio. Verás la referencia y la etiqueta de archivo pendiente. Pulsa Editar, adjunta la grabación, selecciona el fragmento y guarda: la pregunta queda disponible para jugar.

Varias filas pueden tener el mismo enunciado si llevan distintos identificadores. La referencia sirve para identificar cada canción sin revelar su título en la pregunta. Después de importar, las nuevas preguntas aparecen primero y se limpian los filtros.

Las columnas anteriores de imágenes y ZIP siguen funcionando. La nueva plantilla incluye una fila de texto y una de audio como ejemplos: reemplázalas por tus preguntas antes de importar.

La tanda anterior de preguntas de texto no se elimina automáticamente. El SQL de limpieza preparado por separado sirve para retirar esa tanda.
