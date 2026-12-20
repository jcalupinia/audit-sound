#pragma once

// AutoMix: cerebro autónomo (port del Auto DJ de Mixxx, issue M3). Maneja 2 decks
// del motor, encadena pistas y conduce el crossfade por posición. No toca audio:
// solo lee estado de los decks (dj_position/dj_playing) y mueve el crossfader.

#include "dj_engine.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef void* AutoMix;

// Proveedor de la siguiente pista: rellena path_out (hasta cap bytes) y devuelve 1
// si entregó una pista, 0 si no hay. Lo provee el selector (carpeta, Subsonic, …).
// Devolver 2 indica que la pista viene de la cola del agente (una orden explícita): AutoMix la
// respeta en automix_requeue(); con 1 es una elección automática que una cola nueva puede reemplazar.
typedef int (*AutoMixNextTrackFn)(void* user, char* path_out, int cap);

AutoMix automix_create(DjEngine engine);
void automix_destroy(AutoMix am);

void automix_set_next_track(AutoMix am, AutoMixNextTrackFn cb, void* user);
void automix_set_transition_time(AutoMix am, double seconds);  // default 8
void automix_set_mode(AutoMix am, int mode);  // 0 = skip-silence, 1 = pista completa

int automix_enable(AutoMix am, int on);  // arranca/para el hilo (servidor/Android). 1 = ok
void automix_skip(AutoMix am);           // fuerza la transición ya
// La cola del agente cambió: si la pista ya preparada en el otro deck la eligió el selector
// automático (no la cola), se descarta y se carga la siguiente de la cola nueva. No toca la
// pista que suena ni una transición en curso. Seguro desde cualquier hilo (lo aplica tick()).
void automix_requeue(AutoMix am);
int automix_state(AutoMix am);           // 0 disabled, 1 idle, 2 fading

// Ruta sin hilo (navegador/WASM): begin() prepara la sesión (adopta el deck que ya
// suena o carga la primera pista) y tick() avanza una iteración; el Worker la llama
// periódicamente. end() deja de conducir el crossfader sin cortar el audio.
int automix_begin(AutoMix am);   // 1 = listo, 0 = sin pista inicial
void automix_tick(AutoMix am);
void automix_end(AutoMix am);

// Telemetría para la Control API (M5).
int automix_current_path(AutoMix am, char* out, int cap);  // ruta de la pista que suena
double automix_get_transition_time(AutoMix am);
int automix_get_mode(AutoMix am);
int automix_from_deck(AutoMix am);  // índice del deck que suena (0/1)
int automix_deck_path(AutoMix am, int deck, char* out, int cap);  // ruta cargada por AutoMix en ese deck

#ifdef __cplusplus
}
#endif
