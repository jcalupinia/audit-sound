// Prueba del cliente OneDrive/Graph.
// - Sin argumentos ni env: pruebas OFFLINE del parser (sin red).
// - Con env OD_TENANT/OD_CLIENT_ID/OD_REFRESH_TOKEN/OD_DRIVE_ID/OD_FOLDER_ID:
//   prueba EN VIVO (refresco de token, listado y, si hay pistas, descarga a
//   /dev/shm).
#include "onedrive.h"

#include <cassert>
#include <cstdio>
#include <cstdlib>
#include <string>

// Respuesta `children` de ejemplo: 3 audios + 1 video + 1 PDF + 1 subcarpeta.
static const char* kSample = R"JSON({
  "@odata.context": "https://graph.microsoft.com/v1.0/$metadata#drives('d')/items('f')/children",
  "value": [
    { "id": "A1", "name": "Juan Gabriel - Querida.mp3", "size": 7340032, "file": { "mimeType": "audio/mpeg" } },
    { "id": "A2", "name": "Villancico.FLAC", "size": 31457280, "file": { "mimeType": "audio/flac" } },
    { "id": "F1", "name": "Portadas", "folder": { "childCount": 4 } },
    { "id": "D1", "name": "Notas de derechos.pdf", "size": 10240, "file": { "mimeType": "application/pdf" } },
    { "id": "V1", "name": "Daddy Yankee - Gasolina.mp4", "size": 103312994, "file": { "mimeType": "video/mp4" } },
    { "id": "A3", "name": "Mix \"Fin de año\".m4a", "size": 10485760, "file": { "mimeType": "audio/mp4" } }
  ]
})JSON";

static void testOffline() {
  auto v = onedrive_parse_children(kSample);
  std::printf("parse: %zu medios\n", v.size());
  assert(v.size() == 4);                          // 3 audio + 1 video; PDF y carpeta fuera
  assert(v[0].id == "A1" && v[0].suffix == "mp3");
  assert(v[1].suffix == "flac");                  // extensión en mayúsculas → normalizada
  assert(v[2].suffix == "mp4");                   // video (VJ) incluido
  assert(v[3].suffix == "m4a");                   // nombre con comillas escapadas
  for (auto& s : v) assert(!s.suffix.empty() && !s.id.empty());

  // Subcarpetas: devuelve los ids de carpeta (para el recorrido recursivo).
  auto folders = onedrive_parse_child_folders(kSample);
  assert(folders.size() == 1 && folders[0] == "F1");

  // Review Focus: respuesta con @odata.nextLink y 0 medios → vector vacío, sin crash.
  const char* empty = R"JSON({"value": [], "@odata.nextLink": "https://x/next"})JSON";
  assert(onedrive_parse_children(empty).empty());
  assert(onedrive_parse_child_folders(empty).empty());

  // Review Focus: solo subcarpetas / no-medios → sin medios, pero sí detecta la carpeta.
  const char* nomedia = R"JSON({"value":[{"id":"F","name":"Sub","folder":{"childCount":0}},
                                          {"id":"T","name":"leeme.txt","file":{}}]})JSON";
  assert(onedrive_parse_children(nomedia).empty());
  assert(onedrive_parse_child_folders(nomedia).size() == 1);

  std::puts("onedrive_test (offline) OK");
}

static std::string env(const char* k) {
  const char* v = std::getenv(k);
  return v ? v : "";
}

static int testLive() {
  OneDriveClient c(env("OD_TENANT"), env("OD_CLIENT_ID"), env("OD_REFRESH_TOKEN"),
                   env("OD_DRIVE_ID"), env("OD_FOLDER_ID"), env("OD_CLIENT_SECRET"),
                   env("OD_TOKEN_STORE"));
  std::string err;
  if (!c.ensureToken(&err)) {
    std::fprintf(stderr, "ensureToken falló: %s\n", err.c_str());
    return 1;
  }
  std::puts("ensureToken OK (refresh token válido)");
  auto songs = c.listSongs(&err);
  if (!err.empty()) {
    std::fprintf(stderr, "listSongs error: %s\n", err.c_str());
    return 1;
  }
  std::printf("listSongs: %zu pistas\n", songs.size());
  for (auto& s : songs) std::printf("  - %s (%s)\n", s.name.c_str(), s.suffix.c_str());
  if (!songs.empty()) {
    const std::string out = "/dev/shm/od_test." + songs[0].suffix;
    if (!c.download(songs[0], out)) {
      std::fprintf(stderr, "download falló\n");
      return 1;
    }
    std::printf("descargado a %s\n", out.c_str());
  } else {
    std::puts("(carpeta vacía: no hay pista que descargar)");
  }
  std::puts("onedrive_test (live) OK");
  return 0;
}

int main() {
  testOffline();
  if (!env("OD_TENANT").empty() && !env("OD_REFRESH_TOKEN").empty()) return testLive();
  return 0;
}
