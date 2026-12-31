#pragma once

// Cliente OneDrive / Microsoft Graph de SOLO LECTURA para el servidor.
// Autenticación OAuth2 por *refresh token* delegado (scopes Files.Read +
// offline_access). Lista la carpeta configurada y descarga el archivo original
// a una ruta (en producción, respaldada por RAM) para que el motor lo
// decodifique — mismo patrón que el cliente Subsonic (engine/catalog/subsonic).
//
// Microsoft rota el refresh token en cada refresco: si se configura
// tokenStorePath, el nuevo refresh token se persiste ahí y se prefiere sobre el
// de arranque.

#include <cstdint>
#include <string>
#include <vector>

struct OneDriveSong {
  std::string id;      // id del DriveItem en Graph
  std::string name;    // nombre de archivo, p. ej. "Artista - Tema.mp3"
  std::string suffix;  // extensión sin punto: mp3, flac, m4a, …
};

// Parser LIBRE y testeable sin red: extrae los archivos reproducibles (audio Y
// video, para VJ) de una respuesta `children` de Microsoft Graph. Filtra por
// extensión conocida e ignora subcarpetas y archivos no reproducibles.
std::vector<OneDriveSong> onedrive_parse_children(const std::string& json);

// Ids de las SUBCARPETAS presentes en una respuesta `children` (para recorrer
// la biblioteca organizada por género). Testeable sin red.
std::vector<std::string> onedrive_parse_child_folders(const std::string& json);

class OneDriveClient {
 public:
  // tenant   : id de directorio (GUID) o dominio.
  // clientId : id de aplicación (Entra ID).
  // refreshToken : refresh token delegado inicial.
  // driveId / folderId : la carpeta de música en OneDrive.
  // clientSecret : vacío para cliente público (device code); con valor para
  //                cliente confidencial.
  // tokenStorePath : archivo donde persistir el refresh token rotado (opcional).
  OneDriveClient(std::string tenant, std::string clientId, std::string refreshToken,
                 std::string driveId, std::string folderId, std::string clientSecret = "",
                 std::string tokenStorePath = "");

  // Refresca el access token si faltan ≤60 s para expirar (o si no hay).
  // Adopta y persiste el refresh token si Graph lo rota. err opcional.
  bool ensureToken(std::string* err = nullptr);

  // Verifica token + acceso de lectura a la carpeta (una llamada children
  // acotada). true aunque la carpeta esté vacía; false si hay error de acceso.
  bool ping(std::string* err = nullptr);

  // Archivos reproducibles (audio + video) de la carpeta y TODAS sus
  // subcarpetas, de forma recursiva (sigue @odata.nextLink en cada nivel).
  // Vacío si falla o no hay medios. err opcional recibe el motivo de un fallo.
  std::vector<OneDriveSong> listSongs(std::string* err = nullptr);

  // Descarga el archivo ORIGINAL de la canción a outPath. Graph responde 302 a
  // una URL pre-autenticada con soporte de rangos; se sigue el redirect.
  // Devuelve true si se escribió un archivo no vacío.
  bool download(const OneDriveSong& song, const std::string& outPath);

 private:
  bool refresh(std::string* err);
  // GET autenticado; devuelve el cuerpo. httpCode opcional recibe el estado.
  std::string graphGet(const std::string& url, long* httpCode, std::string* err);

  std::string tenant_, clientId_, refreshToken_, driveId_, folderId_, clientSecret_, tokenStore_;
  std::string accessToken_;
  int64_t accessExpiryEpoch_ = 0;
};
