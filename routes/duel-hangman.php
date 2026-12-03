<?php

const TRIVIA_HANGMAN_TIME = 45000;
const TRIVIA_HANGMAN_LIMIT = 6;

function triviaHangman(array $used = []): array
{
    // The keyboard omits accents and includes Ñ.
    $bank = [
        'AJOLOTE' => 'Anfibio emblemático de Xochimilco.',
        'CHOCOLATE' => 'Dulce que se hace con cacao.',
        'NOPALERA' => 'Lugar donde crecen muchos nopales.',
        'PIÑATA' => 'En las posadas se rompe para repartir dulces.',
        'JARANA' => 'Instrumento de cuerda del son jarocho.',
        'MARIMBA' => 'Instrumento de láminas que se toca con baquetas.',
        'ALEBRIJE' => 'Figura artesanal de un animal fantástico.',
        'PAPALOTE' => 'Vuela con el viento y se controla con un hilo.',
        'COYOTE' => 'Pariente silvestre del perro que aúlla.',
        'JAGUAR' => 'El felino más grande de América.',
        'TLACUACHE' => 'Marsupial que puede hacerse el muerto al sentirse amenazado.',
        'ARMADILLO' => 'Mamífero que lleva placas como armadura.',
        'QUETZAL' => 'Ave de plumaje verde y cola larga.',
        'MURCIELAGO' => 'Mamífero que vuela y suele salir de noche.',
        'CAMOTE' => 'Raíz dulce que se vende en carritos con silbato.',
        'GUAJOLOTE' => 'Ave conocida también como pavo.',
        'TROMPO' => 'Juguete que gira cuando se desenrolla su cuerda.',
        'CANICA' => 'Esfera de vidrio para jugar en el suelo.',
        'VOLCAN' => 'Montaña que puede expulsar lava.',
        'CENOTE' => 'Pozo natural de agua común en la península de Yucatán.',
        'OCEANO' => 'Gran extensión de agua salada.',
        'ESTRELLA' => 'El Sol es un ejemplo de este tipo de astro.',
        'TELESCOPIO' => 'Sirve para observar objetos muy lejanos.',
        'ASTRONAUTA' => 'Persona entrenada para viajar al espacio.',
        'BRUJULA' => 'Instrumento que señala el norte.',
        'RELAMPAGO' => 'Destello luminoso que aparece durante una tormenta.',
        'PALETA' => 'Dulce o helado que suele venir en un palito.',
        'TORTILLA' => 'Base de maíz o harina con la que se envuelve un taco.',
        'MOLCAJETE' => 'Utensilio de piedra para moler los ingredientes de una salsa.',
        'CAJETA' => 'Dulce tradicional que suele prepararse con leche de cabra.',
        'GUACAMOLE' => 'Preparación de aguacate que se come con totopos.',
        'CHAPULIN' => 'Insecto saltador que también se come tostado.',
    ];
    $word = triviaPickDuel($bank, $used);
    return ['id' => bin2hex(random_bytes(8)), 'key' => $word, 'hint' => $bank[$word], 'letters' => mb_str_split($word)];
}

function triviaHangmanView(array $puzzle, array $guessed): array
{
    $wrong = array_diff($guessed, $puzzle['letters']);
    return [
        'hint' => $puzzle['hint'],
        'slots' => array_map(static fn (string $letter): ?string => in_array($letter, $guessed, true) ? $letter : null, $puzzle['letters']),
        'guessed' => $guessed,
        'mistakes' => count($wrong),
        'limit' => TRIVIA_HANGMAN_LIMIT,
    ];
}

