// Audit Sound · Karaoke Engine — Componente integrable <audit-karaoke>.
//
// Un elemento propio que encapsula el motor completo. Se inserta en cualquier
// pagina con UNA etiqueta, sin tocar su maquetacion, sus estilos ni su
// estructura:
//
//   <script type="module" src=".../audit-karaoke.js"></script>
//   <audit-karaoke
//       catalogo="/catalogo/catalogo.json"
//       cancion="ya-viene-el-ninito"
//       acordes compacto></audit-karaoke>
//
// Para que existe
// ---------------
// La Novena al Nino Jesus 2026 sera una APLICACION CLIENTE de este motor, no
// una version del motor. Este componente es lo que lo permite: se anade a la
// pagina de la novena junto a sus nueve imagenes, sus lecturas y sus
// oraciones, SIN sustituir nada de lo que ya hay. El Shadow DOM aisla sus
// estilos, de modo que no puede alterar el aspecto del proyecto anfitrion ni
// este el suyo.
//
// Atributos
//   catalogo   URL del catalogo JSON (obligatorio si no se usa la API)
//   cancion    id de la cancion a cargar
//   acordes    si esta presente, muestra los acordes
//   compacto   oculta los controles avanzados (velocidad, tono)
//   autoarranque  intenta reproducir al cargar (los navegadores suelen exigir
//                 un gesto del usuario, asi que normalmente NO funcionara)
//   tema       "oscuro" | "claro" | ausente = sigue al sistema
//
// Eventos (burbujean, con `detail`)
//   as-listo    { cancion, duracion, frases }
//   as-frase    { indice, texto, total }
//   as-estado   { tiempo, duracion, reproduciendo }
//   as-fin      { cancion }
//   as-error    { mensaje }
//
// API
//   el.cargarCancion(id) · el.play() · el.pause() · el.seek(s)
//   el.fraseSiguiente() · el.fraseAnterior() · el.transponer(n)
//   el.player  (acceso al KaraokePlayer para integraciones avanzadas)

import { parseLyrics } from '../engine/lyrics.js';
import { KaraokePlayer } from '../engine/player.js';
import { GraphAudio } from '../engine/adapters.js';
import { Catalogo, resumenDerechos } from '../engine/catalog.js';
import { KaraokeRenderer, BarraProgreso, formatoReloj } from '../ui/renderer.js';

const BASE_CSS = new URL('../ui/karaoke.css', import.meta.url).href;

const PLANTILLA = `
<style>
  :host {
    display: block;
    --as-alto: 42vh;
    --as-panel: rgba(0,0,0,.06);
    --as-borde: rgba(0,0,0,.14);
    --as-tinta: inherit;
    --as-acento: #b4521a;
    container-type: inline-size;
  }
  :host([tema="oscuro"]) {
    --as-panel: rgba(255,255,255,.06);
    --as-borde: rgba(255,255,255,.14);
    --as-acento: #ffc857;
  }
  .caja {
    border: 1px solid var(--as-borde);
    border-radius: 12px;
    overflow: hidden;
    background: var(--as-panel);
    font-family: inherit;
  }
  .cabecera {
    display: flex; align-items: baseline; gap: .6rem;
    padding: .55rem .8rem; border-bottom: 1px solid var(--as-borde);
    font-size: .82rem; min-width: 0;
  }
  .cabecera strong { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cabecera em { font-style: normal; opacity: .62; font-size: .9em; white-space: nowrap; }
  .derechos {
    margin-left: auto; font-size: .64rem; font-weight: 700; text-transform: uppercase;
    letter-spacing: .06em; opacity: .75; white-space: nowrap;
  }
  .letra { height: var(--as-alto); min-height: 170px; }
  .pie { padding: .4rem .8rem .6rem; border-top: 1px solid var(--as-borde); }
  .reloj { display: flex; justify-content: space-between; font-size: .68rem; opacity: .6;
           font-variant-numeric: tabular-nums; margin-top: .15rem; }
  .mandos { display: flex; align-items: center; gap: .3rem; margin-top: .35rem; flex-wrap: wrap; min-width: 0; }
  button {
    min-width: 42px; min-height: 42px; padding: 0 .55rem;
    border: 1px solid var(--as-borde); border-radius: 9px;
    background: transparent; color: inherit; font: inherit; font-size: .95rem;
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
    -webkit-tap-highlight-color: transparent;
  }
  button:hover { background: var(--as-borde); }
  button[aria-pressed="true"] { background: var(--as-acento); color: #fff; border-color: var(--as-acento); }
  button:focus-visible { outline: 3px solid var(--as-acento); outline-offset: 2px; }
  .hueco { flex: 1 1 auto; }
  .lectura { font-size: .7rem; opacity: .7; min-width: 2.6em; text-align: center;
             font-variant-numeric: tabular-nums; }
  .error { padding: .8rem; font-size: .8rem; color: #a33; }
  :host([compacto]) .avanzado { display: none; }
  @container (max-width: 380px) { .avanzado { display: none; } }
</style>
<div class="caja">
  <div class="cabecera">
    <strong part="titulo"></strong><em part="detalle"></em><span class="derechos" part="derechos"></span>
  </div>
  <div class="letra" part="letra" tabindex="0" aria-label="Letra sincronizada"></div>
  <div class="pie">
    <div class="barra"></div>
    <div class="reloj"><span class="pos">0:00</span><span class="dur">0:00</span></div>
    <div class="mandos">
      <button class="prev" aria-label="Frase anterior" title="Frase anterior">⏮</button>
      <button class="play" aria-label="Reproducir" title="Reproducir o pausar">▶</button>
      <button class="next" aria-label="Frase siguiente" title="Frase siguiente">⏭</button>
      <button class="rep" aria-label="Repetir" aria-pressed="false" title="Repetir">🔁</button>
      <button class="ac avanzado" aria-label="Acordes" aria-pressed="false" title="Mostrar acordes">♯</button>
      <span class="hueco"></span>
      <span class="avanzado" style="display:contents">
        <button class="menos" aria-label="Bajar medio tono" title="Bajar medio tono">♭</button>
        <span class="lectura tono">0</span>
        <button class="mas" aria-label="Subir medio tono" title="Subir medio tono">♯</button>
      </span>
    </div>
  </div>
</div>`;

export class AuditKaraoke extends HTMLElement {
  static get observedAttributes() { return ['cancion', 'acordes', 'tema']; }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._listo = false;
    this._grafo = false;
    this._modos = ['off', 'song', 'line'];
    this._modo = 0;
  }

  async connectedCallback() {
    if (this._montado) return;
    this._montado = true;

    // La hoja base del motor se carga dentro del Shadow DOM: asi el componente
    // trae su propio estilo y no depende de que la pagina anfitriona lo enlace,
    // ni lo filtra hacia ella.
    const enlace = document.createElement('link');
    enlace.rel = 'stylesheet';
    enlace.href = this.getAttribute('css') || BASE_CSS;
    this.shadowRoot.append(enlace);
    this.shadowRoot.innerHTML += PLANTILLA;

    this.$ = (sel) => this.shadowRoot.querySelector(sel);
    this._letra = this.$('.letra');
    if (this.getAttribute('tema') === 'oscuro') this._letra.dataset.tema = 'oscuro';

    this.audio = new GraphAudio();
    this.player = new KaraokePlayer(this.audio);
    this.vista = new KaraokeRenderer(this._letra, { mostrarAcordes: this.hasAttribute('acordes') });
    this.barra = new BarraProgreso(this.$('.barra'), { onSeek: (s) => this.player.seek(s) });

    this._conectarMandos();
    this._conectarMotor();

    const url = this.getAttribute('catalogo');
    if (url) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.catalogo = new Catalogo(await res.json(), { baseUrl: url.replace(/\/[^/]*$/, '') });
        const id = this.getAttribute('cancion');
        const song = id ? this.catalogo.porId(id) : this.catalogo.reproducibles[0];
        if (!song) throw new Error(`La canción "${id}" no está en el catálogo o tiene derechos sin resolver.`);
        await this.cargarCancion(song.id);
      } catch (err) { this._error(`No se pudo cargar el catálogo: ${err.message}`); }
    }
  }

  async attributeChangedCallback(nombre, viejo, nuevo) {
    if (!this._montado || viejo === nuevo) return;
    if (nombre === 'cancion' && nuevo) await this.cargarCancion(nuevo);
    if (nombre === 'acordes' && this.player && this.player.sync) {
      this.vista.opt.mostrarAcordes = this.hasAttribute('acordes');
      this.vista.montar(this.player.sync.timeline);
    }
    if (nombre === 'tema') this._letra.dataset.tema = nuevo || '';
  }

  // ------------------------------------------------------------------ API

  async cargarCancion(id) {
    const song = typeof id === 'object' ? id : (this.catalogo && this.catalogo.porId(id));
    if (!song) { this._error(`Canción desconocida: ${id}`); return; }

    const ruta = song.letras.json || song.letras.lrc || song.letras.vtt;
    const res = await fetch(ruta);
    if (!res.ok) { this._error(`No se pudo leer la letra: ${ruta}`); return; }
    const crudo = ruta.endsWith('.json') ? await res.json() : await res.text();
    const timeline = parseLyrics(crudo);

    await this.player.load(song, timeline);
    this.vista.montar(timeline);
    this.barra.marcarFrases(timeline, this.player.duration);

    this.shadowRoot.querySelector('[part="titulo"]').textContent = song.titulo;
    this.shadowRoot.querySelector('[part="detalle"]').textContent =
      [song.tonalidad, song.tempoBpm && `${song.tempoBpm} bpm`].filter(Boolean).join(' · ');
    const d = resumenDerechos(song);
    this.shadowRoot.querySelector('[part="derechos"]').textContent = d.etiqueta;
    this.$('.dur').textContent = formatoReloj(this.player.duration);

    this._listo = true;
    this._emitir('as-listo', { cancion: song, duracion: this.player.duration, frases: timeline.lines.length });
    this.vista.render(this.player.sync.stateAt(0));
  }

  async play() {
    if (!this._grafo) { await this.audio.enableGraph(); this._grafo = true; }
    await this.player.play();
  }
  pause() { this.player.pause(); }
  seek(s) { return this.player.seek(s); }
  fraseSiguiente() { return this.player.nextLine(); }
  fraseAnterior() { return this.player.previousLine(); }
  transponer(n) { const r = this.player.applyTranspose(n); this._pintarTono(r); return r; }
  get reproduciendo() { return this.player ? this.player.playing : false; }

  // -------------------------------------------------------------- interno

  _conectarMandos() {
    this.$('.play').onclick = () => (this.player.playing ? this.pause() : this.play());
    this.$('.prev').onclick = () => this.fraseAnterior();
    this.$('.next').onclick = () => this.fraseSiguiente();
    this.$('.rep').onclick = (ev) => {
      this._modo = (this._modo + 1) % this._modos.length;
      const m = this._modos[this._modo];
      this.player.setRepeat(m);
      ev.currentTarget.setAttribute('aria-pressed', String(m !== 'off'));
      ev.currentTarget.textContent = m === 'line' ? '🔂' : '🔁';
    };
    this.$('.ac').onclick = (ev) => {
      const on = ev.currentTarget.getAttribute('aria-pressed') !== 'true';
      ev.currentTarget.setAttribute('aria-pressed', String(on));
      this.vista.opt.mostrarAcordes = on;
      if (this.player.sync) {
        this.vista.montar(this.player.sync.timeline);
        this.vista.render(this.player.sync.stateAt(this.player.currentTime));
      }
    };
    this.$('.mas').onclick = () => this.transponer(this.player.semitones + 1);
    this.$('.menos').onclick = () => this.transponer(this.player.semitones - 1);
    this.vista.alPulsarFrase((i) => this.player.seekToLine(i));

    this._letra.addEventListener('keydown', (ev) => {
      const a = { ' ': () => (this.player.playing ? this.pause() : this.play()),
        ArrowLeft: () => this.fraseAnterior(), ArrowRight: () => this.fraseSiguiente() }[ev.key];
      if (a) { a(); ev.preventDefault(); }
    });
  }

  _conectarMotor() {
    this.player.on('state', (s) => {
      this.barra.actualizar(this.player.currentTime, this.player.duration);
      this.$('.pos').textContent = formatoReloj(this.player.currentTime);
      this.vista.render(s);
      this._emitir('as-estado', { tiempo: this.player.currentTime, duracion: this.player.duration,
        reproduciendo: this.player.playing });
    });
    this.player.on('line', (s) => {
      if (s.lineIndex >= 0) {
        this._emitir('as-frase', { indice: s.lineIndex, texto: s.line.text, total: this.player.sync.lineCount });
      }
    });
    this.player.on('play', () => { this.$('.play').textContent = '⏸'; this.$('.play').setAttribute('aria-label', 'Pausar'); });
    this.player.on('pause', () => { this.$('.play').textContent = '▶'; this.$('.play').setAttribute('aria-label', 'Reproducir'); });
    this.player.on('ended', (e) => { this.$('.play').textContent = '▶'; this._emitir('as-fin', e); });
    this.player.on('error', (e) => this._error(e.message || String(e)));
  }

  _pintarTono(r) {
    this.$('.tono').textContent = r.semitones > 0 ? `+${r.semitones}` : String(r.semitones);
    this.$('.tono').title = r.independent
      ? 'Transposición sin alterar el tempo'
      : 'Este dispositivo cambia también la velocidad al transponer';
  }

  _error(mensaje) {
    const caja = this.shadowRoot.querySelector('.caja');
    if (caja && !caja.querySelector('.error')) {
      const p = document.createElement('p');
      p.className = 'error';
      p.textContent = mensaje;
      caja.prepend(p);
    }
    this._emitir('as-error', { mensaje });
  }

  _emitir(nombre, detail) {
    this.dispatchEvent(new CustomEvent(nombre, { detail, bubbles: true, composed: true }));
  }

  disconnectedCallback() { if (this.player) this.player.destroy(); }
}

if (!customElements.get('audit-karaoke')) {
  customElements.define('audit-karaoke', AuditKaraoke);
}
