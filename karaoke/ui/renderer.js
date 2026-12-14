// Audit Sound · Karaoke Engine — Capa visual (DOM).
//
// Es la UNICA pieza del motor que toca el DOM. Recibe el estado que emite
// KaraokePlayer y pinta: frase actual con barrido progresivo, frase anterior y
// siguiente, desplazamiento automatico y barra de progreso interactiva.
//
// No impone maquetacion ni colores: inyecta las clases y deja el aspecto a la
// hoja de estilos (karaoke.css o la del proyecto anfitrion). Por eso el mismo
// renderizador sirve para un movil, un ordenador y un televisor.
//
// Tecnica del barrido: cada frase se pinta DOS veces, una encima de otra. La
// capa de abajo es el texto en reposo; la de arriba es el mismo texto en color
// de resalte, recortada por la derecha. Mover ese recorte de 0 a 100 % produce
// un relleno continuo de izquierda a derecha, no un salto palabra a palabra, y
// solo cambia una propiedad por fotograma.

const CLASES = {
  raiz: 'as-karaoke',
  pista: 'as-k-pista',
  frase: 'as-k-frase',
  activa: 'as-k-activa',
  previa: 'as-k-previa',
  siguiente: 'as-k-siguiente',
  cantada: 'as-k-cantada',
  entrante: 'as-k-entrante',
  base: 'as-k-base',
  relleno: 'as-k-relleno',
  palabra: 'as-k-palabra',
  acordes: 'as-k-acordes',
  cuenta: 'as-k-cuenta',
  progreso: 'as-k-progreso',
  progresoBarra: 'as-k-progreso-barra',
  progresoMarca: 'as-k-progreso-marca',
};

export class KaraokeRenderer {
  /**
   * @param {HTMLElement} contenedor  donde se monta la letra
   * @param {object} options
   *   autoScroll      desplaza la frase activa al centro (por defecto true)
   *   mostrarAcordes  pinta los acordes sobre la frase
   *   ventana         cuantas frases se ven por encima y por debajo
   *   clases          sobrescribe nombres de clase para integrarse en otro CSS
   */
  constructor(contenedor, options = {}) {
    if (!contenedor) throw new Error('KaraokeRenderer necesita un contenedor.');
    this.el = contenedor;
    this.opt = {
      autoScroll: options.autoScroll !== false,
      mostrarAcordes: !!options.mostrarAcordes,
      ventana: options.ventana || 2,
      suavizarScroll: options.suavizarScroll !== false,
      ...options,
    };
    this.clases = { ...CLASES, ...(options.clases || {}) };

    this.el.classList.add(this.clases.raiz);
    this.pista = document.createElement('div');
    this.pista.className = this.clases.pista;
    this.pista.setAttribute('role', 'list');
    this.el.appendChild(this.pista);

    this._frases = [];     // [{ raiz, base, relleno, palabras[] }]
    this._lineaActiva = -2;
    this._ultimoRelleno = -1;
    this._timeline = null;
  }

  /** Monta el DOM de una letra completa. Se llama al cargar cada cancion. */
  montar(timeline) {
    this._timeline = timeline;
    this.pista.textContent = '';
    this._frases = [];
    this._lineaActiva = -2;
    this._ultimoRelleno = -1;

    for (const linea of timeline.lines) {
      this._frases.push(this._crearFrase(linea));
    }
    // Relleno al final para que la ultima frase pueda centrarse.
    const cola = document.createElement('div');
    cola.className = 'as-k-cola';
    cola.setAttribute('aria-hidden', 'true');
    this.pista.appendChild(cola);
    return this;
  }

  _crearFrase(linea) {
    const raiz = document.createElement('div');
    raiz.className = this.clases.frase;
    raiz.dataset.linea = String(linea.index);
    raiz.setAttribute('role', 'listitem');

    if (this.opt.mostrarAcordes && linea.chords && linea.chords.length) {
      const ac = document.createElement('div');
      ac.className = this.clases.acordes;
      ac.textContent = linea.chords.map((c) => c.acorde).join('  ·  ');
      ac.setAttribute('aria-label', `Acordes: ${linea.chords.map((c) => c.acorde).join(', ')}`);
      raiz.appendChild(ac);
    }

    const texto = document.createElement('div');
    texto.className = 'as-k-texto';

    const base = document.createElement('span');
    base.className = this.clases.base;
    base.textContent = linea.text;

    const relleno = document.createElement('span');
    relleno.className = this.clases.relleno;
    relleno.textContent = linea.text;
    relleno.setAttribute('aria-hidden', 'true');   // el lector de pantalla lee la capa base
    relleno.style.width = '0%';

    texto.append(base, relleno);
    raiz.appendChild(texto);
    this.pista.appendChild(raiz);

    return { raiz, base, relleno, linea };
  }

  /**
   * Pinta un estado. Pensado para llamarse en cada fotograma: solo escribe en
   * el DOM cuando algo cambia de verdad.
   */
  render(estado) {
    const idx = estado.lineIndex;

    if (idx !== this._lineaActiva) {
      this._cambiarFrase(idx, estado);
      this._lineaActiva = idx;
      this._ultimoRelleno = -1;
    }

    if (idx >= 0 && this._frases[idx]) {
      // Redondeo a 0.5 %: por debajo de eso el cambio no se ve y solo genera
      // trabajo de composicion en el navegador.
      const pct = Math.round(estado.charProgress * 200) / 2;
      if (pct !== this._ultimoRelleno) {
        this._frases[idx].relleno.style.width = `${pct}%`;
        this._ultimoRelleno = pct;
      }
    }

    this._pintarCuenta(estado);
  }

  _cambiarFrase(idx, estado) {
    const { activa, previa, siguiente, cantada, entrante } = this.clases;

    for (let i = 0; i < this._frases.length; i++) {
      const f = this._frases[i];
      const cl = f.raiz.classList;
      cl.remove(activa, previa, siguiente, entrante);

      if (idx >= 0) {
        if (i === idx) cl.add(activa);
        else if (i === idx - 1) cl.add(previa);
        else if (i === idx + 1) cl.add(siguiente);
        cl.toggle(cantada, i < idx);
        if (i < idx) f.relleno.style.width = '100%';
        else if (i > idx) f.relleno.style.width = '0%';
      } else {
        // En un hueco instrumental: marcamos la frase que viene.
        const prox = estado.nextLine ? estado.nextLine.index : -1;
        if (i === prox) cl.add(estado.pending ? entrante : siguiente);
        else if (i === prox - 1) cl.add(previa);
        cl.toggle(cantada, prox >= 0 ? i < prox : false);
        f.relleno.style.width = (prox >= 0 && i < prox) ? '100%' : '0%';
      }
    }

    const objetivo = idx >= 0 ? idx : (estado.nextLine ? estado.nextLine.index : -1);
    if (this.opt.autoScroll && objetivo >= 0) this._centrar(objetivo);
  }

  _centrar(idx) {
    const f = this._frases[idx];
    if (!f) return;
    const cont = this.el;
    const destino = f.raiz.offsetTop - (cont.clientHeight / 2) + (f.raiz.offsetHeight / 2);
    const comportamiento = this.opt.suavizarScroll && !prefiereMenosMovimiento() ? 'smooth' : 'auto';
    if (typeof cont.scrollTo === 'function') {
      cont.scrollTo({ top: Math.max(0, destino), behavior: comportamiento });
    } else {
      cont.scrollTop = Math.max(0, destino);
    }
  }

  _pintarCuenta(estado) {
    if (!this.opt.cuentaAtras) return;
    const el = this.opt.cuentaAtras;
    if (estado.pending && estado.countdown > 0) {
      const puntos = Math.ceil(estado.countdown / 0.4);
      el.textContent = '•'.repeat(Math.min(puntos, 6));
      el.classList.add('as-k-cuenta-visible');
    } else {
      el.textContent = '';
      el.classList.remove('as-k-cuenta-visible');
    }
  }

  /** Vuelve al estado inicial sin desmontar (cambio de pista). */
  limpiar() {
    for (const f of this._frases) {
      f.raiz.className = this.clases.frase;
      f.relleno.style.width = '0%';
    }
    this._lineaActiva = -2;
    this._ultimoRelleno = -1;
  }

  /** Permite a la UI saltar a una frase pulsandola. */
  alPulsarFrase(cb) {
    this.pista.addEventListener('click', (ev) => {
      const frase = ev.target.closest(`.${this.clases.frase}`);
      if (frase && frase.dataset.linea !== undefined) cb(Number(frase.dataset.linea));
    });
    return this;
  }
}

// --------------------------------------------------------- barra de progreso

export class BarraProgreso {
  /**
   * Barra interactiva: muestra la posicion, deja arrastrar para buscar y marca
   * el inicio de cada frase, de modo que se ve la estructura de la cancion.
   */
  constructor(contenedor, { onSeek, clases } = {}) {
    this.cl = { ...CLASES, ...(clases || {}) };
    this.el = contenedor;
    this.el.classList.add(this.cl.progreso);
    this.el.setAttribute('role', 'slider');
    this.el.setAttribute('aria-label', 'Posición de la canción');
    this.el.setAttribute('tabindex', '0');

    this.barra = document.createElement('div');
    this.barra.className = this.cl.progresoBarra;
    this.marcas = document.createElement('div');
    this.marcas.className = 'as-k-progreso-marcas';
    this.el.append(this.marcas, this.barra);

    this.duracion = 0;
    this.onSeek = onSeek || (() => {});
    this._arrastrando = false;
    this._conectar();
  }

  _conectar() {
    const posicion = (ev) => {
      const r = this.el.getBoundingClientRect();
      const x = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      return Math.max(0, Math.min(1, r.width ? x / r.width : 0));
    };

    const mover = (ev) => {
      if (!this._arrastrando) return;
      const f = posicion(ev);
      this.barra.style.width = `${f * 100}%`;
      ev.preventDefault();
    };
    const soltar = (ev) => {
      if (!this._arrastrando) return;
      this._arrastrando = false;
      this.onSeek(posicion(ev) * this.duracion);
    };

    this.el.addEventListener('pointerdown', (ev) => {
      this._arrastrando = true;
      this.el.setPointerCapture && this.el.setPointerCapture(ev.pointerId);
      mover(ev);
    });
    this.el.addEventListener('pointermove', mover);
    this.el.addEventListener('pointerup', soltar);
    this.el.addEventListener('pointercancel', () => { this._arrastrando = false; });

    // Teclado: imprescindible para televisor y accesibilidad.
    this.el.addEventListener('keydown', (ev) => {
      const salto = ev.shiftKey ? 10 : 5;
      if (ev.key === 'ArrowRight') { this.onSeek(this._posicionActual + salto); ev.preventDefault(); }
      if (ev.key === 'ArrowLeft') { this.onSeek(Math.max(0, this._posicionActual - salto)); ev.preventDefault(); }
      if (ev.key === 'Home') { this.onSeek(0); ev.preventDefault(); }
    });
    this._posicionActual = 0;
  }

  /** Dibuja una marca por frase, para ver dónde empieza cada una. */
  marcarFrases(timeline, duracion) {
    this.duracion = duracion || 0;
    this.marcas.textContent = '';
    if (!this.duracion) return;
    for (const l of timeline.lines) {
      const m = document.createElement('span');
      m.className = this.cl.progresoMarca;
      m.style.left = `${(l.start / this.duracion) * 100}%`;
      this.marcas.appendChild(m);
    }
  }

  actualizar(segundos, duracion) {
    if (duracion) this.duracion = duracion;
    this._posicionActual = segundos;
    if (this._arrastrando || !this.duracion) return;
    const f = Math.max(0, Math.min(1, segundos / this.duracion));
    this.barra.style.width = `${f * 100}%`;
    this.el.setAttribute('aria-valuenow', String(Math.round(segundos)));
    this.el.setAttribute('aria-valuemax', String(Math.round(this.duracion)));
    this.el.setAttribute('aria-valuetext', `${formatoReloj(segundos)} de ${formatoReloj(this.duracion)}`);
  }
}

export function formatoReloj(segundos) {
  const s = Math.max(0, Math.floor(segundos || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function prefiereMenosMovimiento() {
  return typeof matchMedia === 'function'
    && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export { CLASES };
