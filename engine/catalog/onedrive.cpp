// Cliente OneDrive / Microsoft Graph (solo lectura). libcurl + parseo JSON
// mínimo, al estilo de engine/catalog/subsonic.cpp. Solo extrae los campos que
// necesita (id/name de los DriveItem; access_token/refresh_token/expires_in del
// token). No incluye una librería JSON para no sumar dependencias.

#include "onedrive.h"

#include <curl/curl.h>

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <ctime>
#include <deque>
#include <fstream>

namespace {

size_t writeToString(void* ptr, size_t sz, size_t nm, void* ud) {
  ((std::string*)ud)->append((char*)ptr, sz * nm);
  return sz * nm;
}
size_t writeToFile(void* ptr, size_t sz, size_t nm, void* ud) {
  return std::fwrite(ptr, sz, nm, (FILE*)ud);
}

// Extensión (sin punto, en minúsculas) si el nombre es un medio reproducible
// (audio o video para VJ); "" si no.
std::string mediaSuffix(const std::string& name) {
  const size_t dot = name.rfind('.');
  if (dot == std::string::npos || dot + 1 >= name.size()) return "";
  std::string ext = name.substr(dot + 1);
  std::transform(ext.begin(), ext.end(), ext.begin(), ::tolower);
  static const char* ok[] = {// audio
                             "mp3", "flac", "m4a", "wav", "opus", "ogg", "aac",
                             // video (VJ)
                             "mp4", "m4v", "mov", "mkv", "webm", "avi"};
  for (const char* e : ok)
    if (ext == e) return ext;
  return "";
}

// Valor string de la clave "key" dentro de un fragmento JSON `obj` (primera
// aparición). Tolera espacios alrededor de ':' y maneja comillas escapadas.
std::string jsonStringField(const std::string& obj, const std::string& key) {
  const std::string kq = "\"" + key + "\"";
  size_t p = obj.find(kq);
  if (p == std::string::npos) return "";
  size_t i = p + kq.size();
  while (i < obj.size() && std::isspace((unsigned char)obj[i])) ++i;
  if (i >= obj.size() || obj[i] != ':') return "";
  ++i;
  while (i < obj.size() && std::isspace((unsigned char)obj[i])) ++i;
  if (i >= obj.size() || obj[i] != '"') return "";
  ++i;
  std::string out;
  for (; i < obj.size(); ++i) {
    char c = obj[i];
    if (c == '\\' && i + 1 < obj.size()) {  // desescape básico
      char n = obj[++i];
      switch (n) {
        case 'n': out += '\n'; break;
        case 't': out += '\t'; break;
        case '"': out += '"'; break;
        case '\\': out += '\\'; break;
        case '/': out += '/'; break;
        default: out += n; break;
      }
      continue;
    }
    if (c == '"') break;
    out += c;
  }
  return out;
}

// ¿El objeto declara la clave "key" (p. ej. "folder")?
bool jsonHasKey(const std::string& obj, const std::string& key) {
  return obj.find("\"" + key + "\"") != std::string::npos;
}

// Entero de la clave "key" (para expires_in). 0 si no está.
long jsonIntField(const std::string& body, const std::string& key) {
  const std::string kq = "\"" + key + "\"";
  size_t p = body.find(kq);
  if (p == std::string::npos) return 0;
  size_t i = p + kq.size();
  while (i < body.size() && (std::isspace((unsigned char)body[i]) || body[i] == ':')) ++i;
  long v = 0;
  bool any = false;
  for (; i < body.size() && std::isdigit((unsigned char)body[i]); ++i) {
    v = v * 10 + (body[i] - '0');
    any = true;
  }
  return any ? v : 0;
}

std::string curlEscape(CURL* c, const std::string& s) {
  char* e = curl_easy_escape(c, s.c_str(), (int)s.size());
  std::string out = e ? e : "";
  if (e) curl_free(e);
  return out;
}

}  // namespace

// ---------------------------------------------------------------------------
// Parser público (testeable sin red): recorre el arreglo "value" de la
// respuesta `children`, objeto por objeto (nivel 1 del arreglo), y devuelve los
// archivos de audio. Ignora subcarpetas (objetos con la clave "folder").
// ---------------------------------------------------------------------------
std::vector<OneDriveSong> onedrive_parse_children(const std::string& json) {
  std::vector<OneDriveSong> out;
  const size_t vp = json.find("\"value\"");
  if (vp == std::string::npos) return out;
  const size_t lb = json.find('[', vp);
  if (lb == std::string::npos) return out;

  int depth = 0;
  bool inStr = false;
  char prev = 0;
  size_t objStart = std::string::npos;
  for (size_t i = lb; i < json.size(); ++i) {
    const char c = json[i];
    if (inStr) {
      if (c == '"' && prev != '\\') inStr = false;
      prev = c;
      continue;
    }
    if (c == '"') {
      inStr = true;
      prev = c;
      continue;
    }
    if (c == '[' || c == '{') {
      ++depth;
      if (c == '{' && depth == 2) objStart = i;
    } else if (c == '}') {
      if (depth == 2 && objStart != std::string::npos) {
        const std::string obj = json.substr(objStart, i - objStart + 1);
        if (!jsonHasKey(obj, "folder")) {
          const std::string name = jsonStringField(obj, "name");
          const std::string id = jsonStringField(obj, "id");
          const std::string suf = mediaSuffix(name);
          if (!suf.empty() && !id.empty()) out.push_back({id, name, suf});
        }
        objStart = std::string::npos;
      }
      --depth;
    } else if (c == ']') {
      --depth;
      if (depth == 0) break;
    }
    prev = c;
  }
  return out;
}

// Ids de las subcarpetas de una respuesta `children` (objetos con la clave
// "folder"), para recorrer la biblioteca por género.
std::vector<std::string> onedrive_parse_child_folders(const std::string& json) {
  std::vector<std::string> out;
  const size_t vp = json.find("\"value\"");
  if (vp == std::string::npos) return out;
  const size_t lb = json.find('[', vp);
  if (lb == std::string::npos) return out;

  int depth = 0;
  bool inStr = false;
  char prev = 0;
  size_t objStart = std::string::npos;
  for (size_t i = lb; i < json.size(); ++i) {
    const char c = json[i];
    if (inStr) {
      if (c == '"' && prev != '\\') inStr = false;
      prev = c;
      continue;
    }
    if (c == '"') {
      inStr = true;
      prev = c;
      continue;
    }
    if (c == '[' || c == '{') {
      ++depth;
      if (c == '{' && depth == 2) objStart = i;
    } else if (c == '}') {
      if (depth == 2 && objStart != std::string::npos) {
        const std::string obj = json.substr(objStart, i - objStart + 1);
        if (jsonHasKey(obj, "folder")) {
          const std::string id = jsonStringField(obj, "id");
          if (!id.empty()) out.push_back(id);
        }
        objStart = std::string::npos;
      }
      --depth;
    } else if (c == ']') {
      --depth;
      if (depth == 0) break;
    }
    prev = c;
  }
  return out;
}

// ---------------------------------------------------------------------------
OneDriveClient::OneDriveClient(std::string tenant, std::string clientId,
                               std::string refreshToken, std::string driveId,
                               std::string folderId, std::string clientSecret,
                               std::string tokenStorePath)
    : tenant_(std::move(tenant)), clientId_(std::move(clientId)),
      refreshToken_(std::move(refreshToken)), driveId_(std::move(driveId)),
      folderId_(std::move(folderId)), clientSecret_(std::move(clientSecret)),
      tokenStore_(std::move(tokenStorePath)) {
  // Si hay un refresh token persistido (rotado en una corrida anterior), úsalo.
  if (!tokenStore_.empty()) {
    std::ifstream in(tokenStore_);
    std::string stored((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
    while (!stored.empty() && (stored.back() == '\n' || stored.back() == '\r' ||
                               stored.back() == ' '))
      stored.pop_back();
    if (!stored.empty()) refreshToken_ = stored;
  }
}

bool OneDriveClient::refresh(std::string* err) {
  CURL* c = curl_easy_init();
  if (!c) {
    if (err) *err = "curl init";
    return false;
  }
  std::string body = "grant_type=refresh_token&client_id=" + curlEscape(c, clientId_) +
                     "&refresh_token=" + curlEscape(c, refreshToken_) +
                     "&scope=" + curlEscape(c, "offline_access Files.Read");
  if (!clientSecret_.empty()) body += "&client_secret=" + curlEscape(c, clientSecret_);

  const std::string url =
      "https://login.microsoftonline.com/" + tenant_ + "/oauth2/v2.0/token";
  std::string resp;
  curl_easy_setopt(c, CURLOPT_URL, url.c_str());
  curl_easy_setopt(c, CURLOPT_POSTFIELDS, body.c_str());
  curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, writeToString);
  curl_easy_setopt(c, CURLOPT_WRITEDATA, &resp);
  curl_easy_setopt(c, CURLOPT_TIMEOUT, 30L);
  const CURLcode rc = curl_easy_perform(c);
  long http = 0;
  curl_easy_getinfo(c, CURLINFO_RESPONSE_CODE, &http);
  curl_easy_cleanup(c);
  if (rc != CURLE_OK) {
    if (err) *err = std::string("red: ") + curl_easy_strerror(rc);
    return false;
  }
  const std::string at = jsonStringField(resp, "access_token");
  if (at.empty() || http != 200) {
    if (err) *err = "token http " + std::to_string(http) + ": " + jsonStringField(resp, "error");
    return false;
  }
  accessToken_ = at;
  const long exp = jsonIntField(resp, "expires_in");
  accessExpiryEpoch_ = (int64_t)time(nullptr) + (exp > 0 ? exp : 3600);
  // Microsoft rota el refresh token: adoptar y persistir el nuevo.
  const std::string nrt = jsonStringField(resp, "refresh_token");
  if (!nrt.empty() && nrt != refreshToken_) {
    refreshToken_ = nrt;
    if (!tokenStore_.empty()) {
      std::ofstream out(tokenStore_, std::ios::trunc);
      out << refreshToken_;
    }
  }
  return true;
}

bool OneDriveClient::ensureToken(std::string* err) {
  if (!accessToken_.empty() && (int64_t)time(nullptr) < accessExpiryEpoch_ - 60) return true;
  return refresh(err);
}

std::string OneDriveClient::graphGet(const std::string& url, long* httpCode, std::string* err) {
  CURL* c = curl_easy_init();
  if (!c) {
    if (err) *err = "curl init";
    return "";
  }
  std::string resp;
  struct curl_slist* hdr = nullptr;
  const std::string auth = "Authorization: Bearer " + accessToken_;
  hdr = curl_slist_append(hdr, auth.c_str());
  curl_easy_setopt(c, CURLOPT_URL, url.c_str());
  curl_easy_setopt(c, CURLOPT_HTTPHEADER, hdr);
  curl_easy_setopt(c, CURLOPT_FOLLOWLOCATION, 1L);  // /content → 302 pre-autenticada
  curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, writeToString);
  curl_easy_setopt(c, CURLOPT_WRITEDATA, &resp);
  curl_easy_setopt(c, CURLOPT_TIMEOUT, 60L);
  const CURLcode rc = curl_easy_perform(c);
  long http = 0;
  curl_easy_getinfo(c, CURLINFO_RESPONSE_CODE, &http);
  if (httpCode) *httpCode = http;
  curl_slist_free_all(hdr);
  curl_easy_cleanup(c);
  if (rc != CURLE_OK && err) *err = std::string("red: ") + curl_easy_strerror(rc);
  return resp;
}

std::vector<OneDriveSong> OneDriveClient::listSongs(std::string* err) {
  std::vector<OneDriveSong> out;
  if (!ensureToken(err)) return out;
  // Recorrido en anchura de la carpeta y todas sus subcarpetas (por género).
  std::deque<std::string> folders{folderId_};
  int foldersVisited = 0;
  const int kMaxFolders = 20000;  // tope de seguridad contra bibliotecas patológicas
  while (!folders.empty() && foldersVisited < kMaxFolders) {
    const std::string fid = folders.front();
    folders.pop_front();
    ++foldersVisited;
    std::string url = "https://graph.microsoft.com/v1.0/drives/" + driveId_ + "/items/" +
                      fid + "/children?$select=id,name,size,folder,file&$top=200";
    for (int page = 0; page < 1000 && !url.empty(); ++page) {
      long http = 0;
      const std::string body = graphGet(url, &http, err);
      if (http != 200) {
        if (err && err->empty())
          *err = "children http " + std::to_string(http) + ": " + jsonStringField(body, "message");
        return out;  // error de red/token: devuelve lo acumulado hasta aquí
      }
      auto part = onedrive_parse_children(body);
      out.insert(out.end(), part.begin(), part.end());
      for (auto& sub : onedrive_parse_child_folders(body)) folders.push_back(sub);
      url = jsonStringField(body, "@odata.nextLink");  // "" si no hay más páginas
    }
  }
  return out;
}

bool OneDriveClient::ping(std::string* err) {
  if (!ensureToken(err)) return false;
  const std::string url = "https://graph.microsoft.com/v1.0/drives/" + driveId_ + "/items/" +
                          folderId_ + "/children?$select=id&$top=1";
  long http = 0;
  const std::string body = graphGet(url, &http, err);
  if (http != 200) {
    if (err && err->empty())
      *err = "children http " + std::to_string(http) + ": " + jsonStringField(body, "message");
    return false;
  }
  return true;
}

bool OneDriveClient::download(const OneDriveSong& song, const std::string& outPath) {
  std::string e;
  if (!ensureToken(&e)) return false;
  CURL* c = curl_easy_init();
  if (!c) return false;
  FILE* f = std::fopen(outPath.c_str(), "wb");
  if (!f) {
    curl_easy_cleanup(c);
    return false;
  }
  const std::string url = "https://graph.microsoft.com/v1.0/drives/" + driveId_ + "/items/" +
                          song.id + "/content";
  struct curl_slist* hdr = nullptr;
  const std::string auth = "Authorization: Bearer " + accessToken_;
  hdr = curl_slist_append(hdr, auth.c_str());
  curl_easy_setopt(c, CURLOPT_URL, url.c_str());
  curl_easy_setopt(c, CURLOPT_HTTPHEADER, hdr);
  curl_easy_setopt(c, CURLOPT_FOLLOWLOCATION, 1L);
  curl_easy_setopt(c, CURLOPT_WRITEFUNCTION, writeToFile);
  curl_easy_setopt(c, CURLOPT_WRITEDATA, f);
  curl_easy_setopt(c, CURLOPT_TIMEOUT, 120L);
  const CURLcode rc = curl_easy_perform(c);
  long http = 0;
  curl_easy_getinfo(c, CURLINFO_RESPONSE_CODE, &http);
  std::fclose(f);
  curl_slist_free_all(hdr);
  curl_easy_cleanup(c);
  if (rc != CURLE_OK || http >= 400) {
    std::remove(outPath.c_str());
    return false;
  }
  std::ifstream chk(outPath, std::ios::binary | std::ios::ate);
  return chk.good() && chk.tellg() > 0;
}
