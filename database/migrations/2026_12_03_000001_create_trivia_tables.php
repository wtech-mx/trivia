<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('trivia_questions', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->string('id', 64)->primary();
            $table->string('source', 16);
            $table->string('pool_key', 100)->nullable();
            $table->string('category', 40);
            $table->string('difficulty', 20);
            $table->text('prompt');
            $table->json('options');
            $table->unsignedTinyInteger('correct');
            $table->json('option_images')->nullable();
            $table->json('media')->nullable();
            // Preserve exact array/key order used by the existing question fingerprints.
            $table->longText('payload');
            $table->timestamps();
            $table->index(['category', 'difficulty', 'source']);
        });
        Schema::create('trivia_rooms', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->string('code', 8)->primary();
            // Keep team insertion order; MySQL's native JSON sorts object keys.
            $table->longText('payload');
            $table->unsignedBigInteger('updated_ms');
            $table->unsignedBigInteger('finished_ms')->nullable()->index();
        });
        Schema::create('trivia_wins', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->string('room_code', 8);
            $table->string('team_key', 64);
            $table->string('team_name', 100);
            $table->unsignedBigInteger('finished_ms')->index();
            $table->primary(['room_code', 'team_key']);
            $table->foreign('room_code')->references('code')->on('trivia_rooms')->cascadeOnDelete();
        });
        Schema::create('trivia_state', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->string('key', 64)->primary();
            $table->json('payload');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('trivia_wins');
        Schema::dropIfExists('trivia_rooms');
        Schema::dropIfExists('trivia_questions');
        Schema::dropIfExists('trivia_state');
    }
};
