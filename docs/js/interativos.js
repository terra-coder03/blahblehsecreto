/*
 * Mecânicas das páginas interativas. Só a mecânica fica aqui (público):
 * os dados de cada uma (planetas, palavras, sequência...) vêm do conteúdo
 * criptografado da página, em c.interativo.
 *
 * Cada função recebe (cfg, api) e devolve o elemento da mecânica.
 *   api.tentar(resposta, antes?)  confere como se ela tivesse digitado; true = acertou
 *   api.errar()                   conta um erro (o "?" aparece depois de 5)
 *   api.midia[nome].url           imagens/áudios já descriptografados
 *   api.aoSair(fn)                limpeza ao trocar de página
 *   api.revelar()                 com interativo.trava: mostra o resto da página
 */
(function () {
  'use strict';

  // tempo real (não encurta com 'reduzir movimento': é o ritmo da mecânica)
  function pausa(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  var audio = null; // um AudioContext só, criado no primeiro toque (exigência do iPhone)
  function ctxAudio() {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    return audio;
  }

  function nota(freq, dur) {
    var ctx = ctxAudio(), t = ctx.currentTime;
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (dur || 0.45));
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + (dur || 0.45) + 0.05);
  }

  // som de ocarina: senoide com vibrato e um pouco de sopro no ataque
  function ocarina(freq, quando, dur) {
    var ctx = ctxAudio(), t = quando || ctx.currentTime;
    dur = dur || 0.5;
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    var lfo = ctx.createOscillator(), prof = ctx.createGain();
    lfo.frequency.value = 5.5;
    prof.gain.setValueAtTime(0, t);
    prof.gain.linearRampToValueAtTime(freq * 0.012, t + 0.25); // vibrato entra devagar
    lfo.connect(prof).connect(osc.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.04);
    g.gain.setValueAtTime(0.3, t + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    var ruido = ctx.createBufferSource(), rb = ctx.createBuffer(1, ctx.sampleRate * 0.08, ctx.sampleRate);
    var dados = rb.getChannelData(0);
    for (var i = 0; i < dados.length; i++) dados[i] = (Math.random() * 2 - 1) * (1 - i / dados.length);
    ruido.buffer = rb;
    var filtro = ctx.createBiquadFilter(), gr = ctx.createGain();
    filtro.type = 'bandpass';
    filtro.frequency.value = freq * 2;
    gr.gain.value = 0.05;
    ruido.connect(filtro).connect(gr).connect(ctx.destination);
    [osc, lfo, ruido].forEach(function (n) { n.start(t); n.stop(t + dur + 0.05); });
  }

  // toca [freq, tempos] em sequência; devolve quanto tempo leva (ms)
  function melodia(notas, batida) {
    var ctx = ctxAudio(), t = ctx.currentTime + 0.05;
    notas.forEach(function (n) {
      ocarina(n[0], t, n[1] * batida * 0.95);
      t += n[1] * batida;
    });
    return (t - ctx.currentTime) * 1000;
  }

  function tom(freq, dur, tipo, atraso, vol) {
    var ctx = ctxAudio(), t = ctx.currentTime + (atraso || 0);
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = tipo || 'sine';
    osc.frequency.setValueAtTime(freq[0] || freq, t);
    if (freq[1]) osc.frequency.exponentialRampToValueAtTime(freq[1], t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
  var EFEITOS = {
    bip: function () { tom(1180, 0.12, 'triangle'); },
    doh: function () { tom([392, 330], 0.25, 'square', 0, 0.08); tom([330, 220], 0.4, 'square', 0.22, 0.08); },
    alarme: function () { for (var i = 0; i < 3; i++) tom(880, 0.14, 'square', i * 0.28, 0.07); },
    brilho: function () { [784, 988, 1175, 1568].forEach(function (f, i) { tom(f, 0.3, 'sine', i * 0.07, 0.12); }); },
    grave: function () { tom([110, 55], 1.6, 'sawtooth', 0, 0.08); },
    festa: function () { [523, 659, 784, 1047].forEach(function (f, i) { tom(f, 0.12, 'square', i * 0.1, 0.06); }); },
    geiger: function () { for (var i = 0; i < 14; i++) tom(2000 + Math.random() * 3000, 0.008, 'square', Math.random() * 0.9, 0.25); },
  };

  function tremer(el) {
    el.classList.remove('tremer');
    void el.offsetWidth;
    el.classList.add('tremer');
  }

  function imagem(api, nome, classe) {
    var m = api.midia[nome];
    if (!m) return null;
    var img = api.el('img', classe);
    img.src = m.url;
    img.alt = m.alt;
    return img;
  }

  var INTERATIVOS = {};

  /* ------------------------------------------------ ocarina ------ */
  INTERATIVOS.ocarina = function (cfg, api) {
    var BOTOES = [
      ['cima', '↑', 587.33], ['esquerda', '←', 493.88], ['direita', '→', 440.0],
      ['baixo', '↓', 349.23], ['a', 'A', 293.66],
    ];
    var tamanho = cfg.tamanho || 6;
    var raiz = api.el('div', 'ocarina');
    var cena = api.el('div', 'ocarina-cena');
    var antes = imagem(api, 'antes', 'ocarina-antes');
    var depois = imagem(api, 'depois', 'ocarina-depois');
    if (antes) cena.appendChild(antes);
    if (depois) { depois.hidden = true; cena.appendChild(depois); }
    raiz.appendChild(cena);

    var pauta = api.el('div', 'pauta');
    pauta.setAttribute('aria-live', 'polite');
    var casas = [];
    for (var i = 0; i < tamanho; i++) casas.push(pauta.appendChild(api.el('span', 'casa')));
    raiz.appendChild(pauta);

    var teclas = api.el('div', 'teclas');
    var tocadas = [], ocupado = false;

    async function tocar(b) {
      if (ocupado) return;
      ocarina(b[2]);
      casas[tocadas.length].textContent = b[1];
      tocadas.push(b[0]);
      if (tocadas.length < tamanho) return;
      ocupado = true;
      var ok = await api.tentar(tocadas.join(' '), async function () {
        // acertou: a Song of Healing inteira, e só então ele volta a ser gente
        var B = 493.88, A = 440, F = 349.23, E = 329.63, D = 293.66;
        await pausa(melodia([[B, 1], [A, 1], [F, 2], [B, 1], [A, 1], [F, 2], [B, 1], [A, 1], [E, 1], [D, 1], [E, 3]], 0.36));
        raiz.classList.add('curado');
        if (antes && depois) { antes.hidden = true; depois.hidden = false; }
        await pausa(1800);
      });
      if (ok) return;
      tremer(pauta);
      api.errar();
      await pausa(450);
      tocadas = [];
      casas.forEach(function (c) { c.textContent = ''; });
      ocupado = false;
    }

    var instr = imagem(api, 'ocarina', 'ocarina-img');
    if (instr && cfg.furos) { // botões em cima dos furos da ocarina
      teclas.className = 'teclas sobre-ocarina';
      teclas.appendChild(instr);
    }
    BOTOES.forEach(function (b, i) {
      var bt = api.el('button', 'tecla tecla-' + b[0], b[1]);
      bt.type = 'button';
      bt.setAttribute('aria-label', b[0] === 'a' ? 'botão A' : b[0]);
      if (instr && cfg.furos) {
        bt.style.left = cfg.furos[i][0] * 100 + '%';
        bt.style.top = cfg.furos[i][1] * 100 + '%';
      }
      bt.addEventListener('click', function () { tocar(b); });
      teclas.appendChild(bt);
    });
    raiz.appendChild(teclas);

    var MAPA = { ArrowUp: 0, ArrowLeft: 1, ArrowRight: 2, ArrowDown: 3, a: 4, A: 4 };
    function teclado(ev) {
      if (ev.target && ev.target.tagName === 'INPUT') return;
      if (ev.key in MAPA) { ev.preventDefault(); tocar(BOTOES[MAPA[ev.key]]); }
    }
    document.addEventListener('keydown', teclado);
    api.aoSair(function () { document.removeEventListener('keydown', teclado); });
    return raiz;
  };

  /* ------------------------------------------------ onduloscópio - */
  // Quanto mais perto do planeta certo, mais alto o som. Tocar nele aproxima.
  // O céu é maior que a tela: arrasta para olhar em volta. A mira fica no centro (como o
  // Sinaloscópio); quanto mais perto do alvo, mais alto o som e menos chiado.
  INTERATIVOS.onduloscopio = function (cfg, api) {
    var W = (cfg.mundo && cfg.mundo.w) || 2.6, H = (cfg.mundo && cfg.mundo.h) || 2.2;
    var ALCANCE = cfg.alcance || 1.3; // distância (em larguras de tela) em que o som some
    var raiz = api.el('div', 'ondulo');
    var ceu = api.el('div', 'ceu');
    ceu.tabIndex = 0;
    ceu.setAttribute('role', 'application');
    ceu.setAttribute('aria-label', 'céu com planetas. arraste (ou use as setas) para olhar em volta e procurar o sinal.');
    var mundo = api.el('div', 'ceu-mundo');
    mundo.style.width = W * 100 + '%';
    mundo.style.height = H * 100 + '%';
    ceu.appendChild(mundo);

    var alvo = null, arrastou = false, quanticas = [];
    (cfg.planetas || []).forEach(function (p) {
      var pl = api.el('button', 'planeta' + (p.classe ? ' ' + p.classe : ''));
      pl.type = 'button';
      pl.style.left = p.x * 100 + '%';
      pl.style.top = p.y * 100 + '%';
      pl.style.setProperty('--r', p.r / W); // r é em larguras de tela
      pl.setAttribute('aria-label', p.nome || 'planeta');
      var im = p.imagem && api.midia[p.imagem];
      if (im) { pl.classList.add('com-imagem'); pl.style.backgroundImage = 'url("' + im.url + '")'; }
      if (p.quantica) quanticas.push({ el: pl, visto: false });
      if (p.alvo) alvo = { el: pl, p: p };
      else pl.addEventListener('click', function () { if (!arrastou) abrir(p, pl); });
      mundo.appendChild(pl);
    });
    var borb = imagem(api, 'borboleta', 'ceu-borboleta');
    if (borb && cfg.borboleta) {
      borb.style.left = cfg.borboleta.x * 100 + '%';
      borb.style.top = cfg.borboleta.y * 100 + '%';
      borb.style.width = 12 / W + '%'; // ~12% da tela, não do céu inteiro
      if (cfg.coleta) borb.addEventListener('click', function () { if (!arrastou) api.coletar(borb, cfg.coleta.letra, cfg.coleta.pos); });
      mundo.appendChild(borb);
    }
    var mira = api.el('div', 'mira');
    ceu.appendChild(mira);
    var relogio = api.el('div', 'relogio', '22:00');
    ceu.appendChild(relogio);
    var cartao = api.el('div', 'ceu-cartao');
    cartao.hidden = true;
    ceu.appendChild(cartao);
    var zoom = api.el('div', 'ceu-zoom');
    var gnomos = imagem(api, 'zoom', 'ceu-gnomos');
    if (gnomos) zoom.appendChild(gnomos);
    zoom.hidden = true;
    ceu.appendChild(zoom);
    raiz.appendChild(ceu);
    var aviso = api.el('p', 'ondulo-aviso', 'arraste o céu para olhar em volta.');
    raiz.appendChild(aviso);

    // ---- som: a música em loop + chiado de rádio, os dois por GainNode (o iPhone ignora audio.volume)
    var ganho = null, chiado = null, fontes = [], carregando = false, sinal = 0;
    async function ligarSom() {
      if (ganho || carregando) return;
      carregando = true;
      var ctx = ctxAudio();
      var n = ctx.createBufferSource(), nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      var d = nb.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      n.buffer = nb;
      n.loop = true;
      var passa = ctx.createBiquadFilter();
      passa.type = 'bandpass';
      passa.frequency.value = 2400;
      chiado = ctx.createGain();
      chiado.gain.value = 0;
      n.connect(passa).connect(chiado).connect(ctx.destination);
      n.start();
      fontes.push(n);
      if (api.midia.som) {
        var buf = await (await fetch(api.midia.som.url)).arrayBuffer();
        var dec = await new Promise(function (ok, falha) { ctx.decodeAudioData(buf, ok, falha); });
        ganho = ctx.createGain();
        ganho.gain.value = 0;
        ganho.connect(ctx.destination);
        var f = ctx.createBufferSource();
        f.buffer = dec;
        f.loop = true;
        f.connect(ganho);
        f.start();
        fontes.push(f);
      }
      ouvir();
    }
    function ouvir() {
      if (!audio) return;
      if (ganho) ganho.gain.setTargetAtTime(sinal, audio.currentTime, 0.08);
      if (chiado) chiado.gain.setTargetAtTime(0.045 * (1 - sinal), audio.currentTime, 0.08);
    }

    // ---- arrastar o céu
    var px = 0, py = 0, iniciado = false, toque = null;
    function limitar() {
      var r = ceu.getBoundingClientRect();
      px = Math.min(0, Math.max(r.width - r.width * W, px));
      py = Math.min(0, Math.max(r.height - r.height * H, py));
      mundo.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0)';
      // a lua quântica: saiu de vista, muda de lugar (para um ponto fora da tela)
      quanticas.forEach(function (q) {
        var b = q.el.getBoundingClientRect();
        var aVista = b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom;
        if (q.visto && !aVista) mudarDeLugar(q.el, r);
        q.visto = aVista;
      });
      if (!alvo) return;
      // centro da tela, em coordenadas do mundo; distância medida em larguras de tela
      var cx = (r.width / 2 - px) / r.width, cy = (r.height / 2 - py) / r.width;
      var dx = cx - alvo.p.x * W, dy = cy - alvo.p.y * H * r.height / r.width;
      var dist = Math.sqrt(dx * dx + dy * dy);
      sinal = Math.pow(Math.max(0, 1 - dist / ALCANCE), 2.2);
      mira.style.setProperty('--sinal', sinal.toFixed(3));
      ouvir();
    }
    function mudarDeLugar(el, r) { // para um ponto do céu fora da tela
      for (var n = 0; n < 20; n++) {
        var nx = 0.08 + Math.random() * 0.84, ny = 0.08 + Math.random() * 0.84;
        var sx = nx * r.width * W + px, sy = ny * r.height * H + py; // onde cairia na tela
        if (sx < -r.width * 0.2 || sx > r.width * 1.2 || sy < -r.height * 0.2 || sy > r.height * 1.2) break;
      }
      el.style.left = nx * 100 + '%';
      el.style.top = ny * 100 + '%';
    }

    function comecar() {
      if (iniciado) return;
      var r = ceu.getBoundingClientRect();
      if (!r.width) return;
      iniciado = true;
      px = -(r.width * W - r.width) / 2; // começa no meio do céu
      py = -(r.height * H - r.height) / 2;
      limitar();
    }
    requestAnimationFrame(comecar);
    ceu.addEventListener('pointerdown', function (ev) {
      comecar();
      ligarSom();
      aviso.style.visibility = 'hidden'; // sem pular o layout
      toque = { x: ev.clientX, y: ev.clientY, px: px, py: py };
      arrastou = false;
    });
    ceu.addEventListener('pointermove', function (ev) {
      if (!toque) return;
      var dx = ev.clientX - toque.x, dy = ev.clientY - toque.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) arrastou = true;
      px = toque.px + dx;
      py = toque.py + dy;
      limitar();
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
      ceu.addEventListener(t, function () { toque = null; });
    });
    ceu.addEventListener('keydown', function (ev) {
      var passo = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[ev.key];
      if (!passo) return;
      ev.preventDefault();
      comecar();
      ligarSom();
      px += passo[0];
      py += passo[1];
      limitar();
    });

    // ---- planetas
    // easter eggs: cada planeta faz uma coisa com o céu
    var efeito = api.el('div', 'ceu-efeito');
    ceu.insertBefore(efeito, mira);
    var fimEfeito = null;
    function easterEgg(p, pl) {
      if (api.calmo) return;
      clearTimeout(fimEfeito);
      efeito.className = 'ceu-efeito';
      ceu.classList.remove('ef-pipboy');
      void efeito.offsetWidth; // reinicia a animação se tocar de novo
      if (p.som === 'brilho') { // a lua: some enquanto ela olha
        pl.classList.add('ef-some');
        fimEfeito = setTimeout(function () {
          mudarDeLugar(pl, ceu.getBoundingClientRect());
          pl.classList.remove('ef-some');
        }, 1300);
        return;
      }
      if (p.som === 'doh') { // fica amarelo
        pl.classList.add('ef-amarelo');
        setTimeout(function () { pl.classList.remove('ef-amarelo'); }, 2600);
        return;
      }
      if (p.som === 'geiger') ceu.classList.add('ef-pipboy');
      efeito.classList.add('ef-' + p.som); // alarme: vermelho; grave: luzes no escuro; festa: arco-íris
      fimEfeito = setTimeout(function () {
        efeito.className = 'ceu-efeito';
        ceu.classList.remove('ef-pipboy');
      }, 3000);
    }

    function abrir(p, pl) {
      (EFEITOS[p.som] || EFEITOS.bip)();
      easterEgg(p, pl);
      if (!p.nome && !p.texto) return;
      cartao.textContent = '';
      if (p.nome) cartao.appendChild(api.el('p', 'ceu-cartao-nome', p.nome));
      if (p.texto) cartao.appendChild(api.el('p', null, p.texto));
      cartao.hidden = false;
    }
    cartao.addEventListener('click', function (ev) { ev.stopPropagation(); cartao.hidden = true; });
    if (alvo) alvo.el.addEventListener('click', function () {
      if (arrastou) return;
      EFEITOS.bip();
      zoom.hidden = false;
      ceu.classList.add('perto');
    });
    zoom.addEventListener('click', function (ev) {
      ev.stopPropagation();
      zoom.hidden = true;
      ceu.classList.remove('perto');
    });

    // relógio de 22 minutos, em loop
    var inicio = Date.now();
    var tic = setInterval(function () {
      var resta = 22 * 60 - Math.floor((Date.now() - inicio) / 1000) % (22 * 60);
      relogio.textContent = String(Math.floor(resta / 60)).padStart(2, '0') + ':' + String(resta % 60).padStart(2, '0');
    }, 1000);

    api.aoSair(function () {
      clearInterval(tic);
      fontes.forEach(function (f) { try { f.stop(); } catch (_) {} });
    });
    return raiz;
  };

  /* ------------------------------------------------ terminal ---- */
  // Escolher a palavra certa envia a resposta. Errada mostra o Likeness.
  INTERATIVOS.terminal = function (cfg, api) {
    var SIMBOLOS = '!@#$%^&*()-_=+[]{}<>?/\\|;:\'",.`~';
    var LARGURA = 12;
    var raiz = api.el('div', 'terminal');
    var borb = imagem(api, 'borboleta', 'terminal-borboleta');
    if (borb && cfg.coleta) borb.addEventListener('click', function () { api.coletar(borb, cfg.coleta.letra, cfg.coleta.pos); });
    if (borb) raiz.appendChild(borb);
    var topo = api.el('div', 'terminal-topo');
    raiz.appendChild(topo);
    var corpo = api.el('div', 'terminal-corpo');
    raiz.appendChild(corpo);
    var log = api.el('div', 'terminal-log');
    log.setAttribute('aria-live', 'polite');
    raiz.appendChild(log);
    var tentativas, bloqueado;

    function lixo(n) {
      var s = '';
      for (var i = 0; i < n; i++) s += SIMBOLOS[Math.floor(Math.random() * SIMBOLOS.length)];
      return s;
    }
    function escrever(linhas) {
      linhas.forEach(function (t) { log.appendChild(api.el('div', null, '> ' + t)); });
      while (log.childNodes.length > 6) log.removeChild(log.firstChild);
    }
    function desenharTopo() {
      topo.textContent = 'ROBCO INDUSTRIES (TM) TERMLINK PROTOCOL\nENTER PASSWORD NOW\n\n' +
        tentativas + ' ATTEMPT(S) LEFT: ' + new Array(tentativas + 1).join('\u25A0 ');
    }

    function montar() {
      tentativas = cfg.tentativas || 4;
      bloqueado = false;
      corpo.textContent = '';
      log.textContent = '';
      desenharTopo();
      var palavras = cfg.palavras.slice().sort(function () { return Math.random() - 0.5; });
      var linhas = palavras.length + 4;
      var comPalavra = {};
      while (Object.keys(comPalavra).length < palavras.length) comPalavra[Math.floor(Math.random() * linhas)] = 1;
      var endereco = 0xF4A0 + Math.floor(Math.random() * 0x200) * 12;
      var p = 0;
      for (var i = 0; i < linhas; i++) {
        var linha = api.el('div', 'terminal-linha');
        linha.appendChild(api.el('span', 'terminal-end', '0x' + (endereco + i * LARGURA).toString(16).toUpperCase() + ' '));
        if (comPalavra[i]) {
          var w = palavras[p++];
          var antes = Math.floor(Math.random() * (LARGURA - w.length + 1));
          linha.appendChild(document.createTextNode(lixo(antes)));
          var bt = api.el('button', 'terminal-palavra', w);
          bt.type = 'button';
          bt.addEventListener('click', escolher.bind(null, w));
          linha.appendChild(bt);
          linha.appendChild(document.createTextNode(lixo(LARGURA - w.length - antes)));
        } else {
          linha.appendChild(document.createTextNode(lixo(LARGURA)));
        }
        corpo.appendChild(linha);
      }
    }

    async function escolher(w) {
      if (bloqueado) return;
      if (cfg.parecido[w] === w.length) {
        bloqueado = true;
        escrever([w, 'Exact match!', 'Please wait while system is accessed.']);
        if (await api.tentar(w, function () { return pausa(900); })) return;
        bloqueado = false;
      }
      tentativas--;
      desenharTopo();
      escrever([w, 'Entry denied.', 'Likeness=' + cfg.parecido[w]]);
      if (tentativas > 0) return;
      bloqueado = true;
      api.errar();
      escrever(['TERMINAL LOCKED. RESETTING...']);
      await pausa(2200);
      montar();
    }

    montar();
    return raiz;
  };

  /* ------------------------------------------------ controle ---- */
  // Repetir a sequência de cores revela a pergunta e as dicas, uma por vez.
  INTERATIVOS.controle = function (cfg, api) {
    var SONS = { a: 392, b: 523.25, x: 329.63, y: 659.25 };
    var seq = (cfg.sequencia || '').toLowerCase().split(/\s+/).filter(Boolean);
    var raiz = api.el('div', 'controle');
    var botoes = api.el('div', 'botoes-xbox');
    var mapa = {};
    ['y', 'x', 'b', 'a'].forEach(function (k) {
      var bt = api.el('button', 'xbox xbox-' + k, k.toUpperCase());
      bt.type = 'button';
      bt.addEventListener('click', function () { apertar(k); });
      mapa[k] = bt;
      botoes.appendChild(bt);
    });
    var ver = api.el('button', 'xbox-ver', 'ver a sequência');
    ver.type = 'button';
    var revelado = api.el('div', 'controle-revelado');
    revelado.hidden = true;
    raiz.appendChild(botoes);
    raiz.appendChild(ver);
    raiz.appendChild(revelado);

    // rodadas como no Genius: mostra as primeiras N cores, ela repete, N cresce até a sequência inteira
    var comeco = Math.min(cfg.comeco || 3, seq.length);
    var rodada = comeco, feitas = [], mostrando = false, timers = [];
    var placar = api.el('p', 'controle-placar');
    placar.setAttribute('aria-live', 'polite');
    raiz.insertBefore(placar, revelado);
    function contar() {
      placar.textContent = 'rodada ' + (rodada - comeco + 1) + ' de ' + (seq.length - comeco + 1);
    }

    async function acender(k, ms) {
      mapa[k].classList.add('aceso');
      nota(SONS[k], ms / 1000);
      await pausa(ms);
      mapa[k].classList.remove('aceso');
    }
    async function mostrar() {
      if (mostrando) return;
      mostrando = true;
      feitas = [];
      contar();
      var ms = Math.max(240, 460 - (rodada - comeco) * 40); // cada rodada um pouco mais rápida
      for (var i = 0; i < rodada; i++) {
        await acender(seq[i], ms);
        await pausa(150);
      }
      mostrando = false;
    }
    ver.addEventListener('click', mostrar);

    async function apertar(k) {
      if (mostrando || !revelado.hidden) return;
      acender(k, 200);
      feitas.push(k);
      if (feitas[feitas.length - 1] !== seq[feitas.length - 1]) {
        feitas = [];
        rodada = comeco; // errou: volta para a primeira rodada
        tremer(botoes);
        api.errar();
        placar.textContent = 'de novo, do começo.';
        return;
      }
      if (feitas.length < rodada) return;
      if (rodada === seq.length) { placar.textContent = ''; return revelar(); }
      rodada++;
      await pausa(700);
      mostrar();
    }

    function revelar() {
      revelado.hidden = false;
      raiz.classList.add('feito');
      revelado.appendChild(api.el('p', 'controle-pergunta', cfg.pergunta || ''));
      (cfg.dicas || []).forEach(function (d, i) {
        timers.push(setTimeout(function () { revelado.appendChild(api.el('p', 'controle-dica', d)); }, (i + 1) * (cfg.intervalo || 12) * 1000));
      });
    }
    api.aoSair(function () { timers.forEach(clearTimeout); });
    return raiz;
  };

  /* ------------------------------------------------ d20 --------- */
  // O dado sempre cai em 20.
  INTERATIVOS.d20 = function (cfg, api) {
    var raiz = api.el('div', 'd20');
    var dado = api.el('button', 'd20-dado', 'd20');
    dado.type = 'button';
    dado.setAttribute('aria-label', 'rolar um d20');
    var msg = api.el('p', 'd20-msg');
    msg.setAttribute('aria-live', 'polite');
    raiz.appendChild(dado);
    raiz.appendChild(msg);
    var rolando = false;
    dado.addEventListener('click', async function () {
      if (rolando) return;
      rolando = true;
      msg.textContent = '';
      dado.classList.add('rolando');
      for (var i = 0; i < 14; i++) {
        dado.textContent = String(1 + Math.floor(Math.random() * 19));
        await pausa(50 + i * 12);
      }
      dado.classList.remove('rolando');
      dado.textContent = '20';
      nota(880, 0.3);
      msg.textContent = cfg.mensagem || '';
      rolando = false;
    });
    return raiz;
  };

  /* ------------------------------------------------ escolha ------ */
  // Tirar uma foto ou rebobinar: a escolha fica salva; o resto da página só aparece depois.
  INTERATIVOS.escolha = function (cfg, api) {
    var CHAVE = 'enigma-escolha';
    var raiz = api.el('div', 'escolha');
    var feita = null;
    try { feita = localStorage.getItem(CHAVE); } catch (e) { /* modo privado: segue sem salvar */ }
    if (feita) { api.revelar(); return raiz; }
    var opcoes = api.el('div', 'escolha-opcoes');
    cfg.opcoes.forEach(function (o) {
      var bt = api.el('button', 'escolha-botao', o);
      bt.type = 'button';
      bt.addEventListener('click', async function () {
        try { localStorage.setItem(CHAVE, o); } catch (e) { /* idem */ }
        opcoes.remove();
        var b = imagem(api, 'borboleta', 'escolha-borboleta');
        if (b) raiz.appendChild(b);
        raiz.appendChild(api.el('p', 'escolha-aviso', cfg.aviso));
        api.consequencia();
        await api.esperar(2400);
        api.revelar();
      });
      opcoes.appendChild(bt);
    });
    raiz.appendChild(opcoes);
    return raiz;
  };

  /* ------------------------------------------------ atenção ------ */
  // Um relógio de N segundos correndo é a pista; a pergunta já está na página.
  INTERATIVOS.atencao = function (cfg, api) {
    var raiz = api.el('div', 'atencao');
    var img = imagem(api, 'imagem', 'atencao-img');
    if (img) raiz.appendChild(img);
    raiz.appendChild(api.el('p', 'atencao-texto', cfg.texto));
    var relogio = api.el('p', 'atencao-relogio');
    relogio.setAttribute('aria-hidden', 'true');
    raiz.appendChild(relogio);
    raiz.appendChild(api.el('p', 'atencao-pergunta', cfg.pergunta));
    var total = cfg.segundos || 360, inicio = Date.now();
    function tique() {
      var resta = Math.max(0, total - Math.floor((Date.now() - inicio) / 1000));
      relogio.textContent = Math.floor(resta / 60) + ':' + String(resta % 60).padStart(2, '0');
      if (resta) return;
      clearInterval(id);
      if (cfg.fim) relogio.textContent = cfg.fim;
    }
    tique();
    var id = setInterval(tique, 1000);
    api.aoSair(function () { clearInterval(id); });
    return raiz;
  };

  window.INTERATIVOS = INTERATIVOS;
})();
