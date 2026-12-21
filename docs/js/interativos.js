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
      ['baixo', '↓', 349.23],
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
    var fundo = cfg.pauta && imagem(api, 'pauta', 'pauta-fundo');
    var botaoC = api.midia.botao && api.midia.botao.url;
    if (fundo) { pauta.className = 'pauta pauta-oot'; pauta.appendChild(fundo); } // a pauta do jogo
    var casas = [];
    for (var i = 0; i < tamanho; i++) {
      var casa = pauta.appendChild(api.el('span', 'casa'));
      if (fundo) casa.style.left = (cfg.pauta.x[0] + (cfg.pauta.x[1] - cfg.pauta.x[0]) * i / (tamanho - 1)) * 100 + '%';
      casas.push(casa);
    }
    raiz.appendChild(pauta);

    // os sons de verdade (um arquivo por botão); sem eles, a ocarina sintetizada
    var amostras = {};
    BOTOES.forEach(async function (b) {
      var m = api.midia['nota-' + b[0]];
      if (!m) return;
      try { amostras[b[0]] = await ctxAudio().decodeAudioData(await (await fetch(m.url)).arrayBuffer()); } catch (e) { /* fica a sintetizada */ }
    });
    function soar(b) {
      if (!amostras[b[0]]) return ocarina(b[2]);
      var ctx = ctxAudio(), src = ctx.createBufferSource();
      src.buffer = amostras[b[0]];
      src.connect(ctx.destination);
      src.start();
    }
    function cancao() { // a Song of Healing gravada; sem ela, a sintetizada
      var m = api.midia.cancao;
      var B = 493.88, A = 440, F = 349.23, E = 329.63, D = 293.66;
      if (!m) return pausa(melodia([[B, 1], [A, 1], [F, 2], [B, 1], [A, 1], [F, 2], [B, 1], [A, 1], [E, 1], [D, 1], [E, 3]], 0.36));
      return new Promise(function (fim) {
        var som = new Audio(m.url);
        som.addEventListener('ended', fim);
        som.addEventListener('error', fim);
        som.play().catch(fim);
        setTimeout(fim, 9000); // nunca trava a fase
      });
    }

    var teclas = api.el('div', 'teclas');
    var tocadas = [], ocupado = false;

    async function tocar(b) {
      if (ocupado) return;
      soar(b);
      var casa = casas[tocadas.length];
      if (fundo && botaoC) {
        var n = api.el('img', 'nota nota-' + b[0]);
        n.src = botaoC;
        n.alt = b[1];
        casa.style.top = cfg.pauta.linhas[b[0]] * 100 + '%';
        casa.appendChild(n);
      } else casa.textContent = b[1];
      tocadas.push(b[0]);
      if (tocadas.length < tamanho) return;
      ocupado = true;
      var ok = await api.tentar(tocadas.join(' '), async function () {
        // acertou: a Song of Healing inteira, e só então ele volta a ser gente
        await cancao();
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
      var bt = api.el('button', 'tecla tecla-' + b[0], botaoC ? '' : b[1]);
      if (botaoC) { // o botão C amarelo do jogo, girado para a seta
        var ic = api.el('img', 'nota nota-' + b[0]);
        ic.src = botaoC;
        ic.alt = '';
        bt.appendChild(ic);
      }
      bt.type = 'button';
      bt.setAttribute('aria-label', b[0]);
      if (instr && cfg.furos) {
        bt.style.left = cfg.furos[i][0] * 100 + '%';
        bt.style.top = cfg.furos[i][1] * 100 + '%';
      }
      bt.addEventListener('click', function () { tocar(b); });
      teclas.appendChild(bt);
    });
    raiz.appendChild(teclas);

    var MAPA = { ArrowUp: 0, ArrowLeft: 1, ArrowRight: 2, ArrowDown: 3 };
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

    // ---- olhar em volta. A posição é guardada como o centro da vista, em fração do céu,
    // para não desalinhar quando a altura da tela muda (barra do navegador no celular).
    var vx = 0.5, vy = 0.5, toque = null;
    function medida() { return ceu.getBoundingClientRect(); }
    function aplicar() {
      var r = medida();
      if (!r.width) return;
      vx = Math.min(1 - 0.5 / W, Math.max(0.5 / W, vx)); // não deixa a vista sair do céu
      vy = Math.min(1 - 0.5 / H, Math.max(0.5 / H, vy));
      var x = r.width / 2 - vx * r.width * W, y = r.height / 2 - vy * r.height * H;
      mundo.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
      // a lua quântica: saiu de vista, muda de lugar (para um ponto fora da tela)
      quanticas.forEach(function (q) {
        var b = q.el.getBoundingClientRect();
        var aVista = b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom;
        if (q.visto && !aVista) mudarDeLugar(q.el);
        q.visto = aVista;
      });
      if (!alvo) return;
      // distância do centro da vista até o alvo, em larguras de tela
      var dx = (vx - alvo.p.x) * W, dy = (vy - alvo.p.y) * H * r.height / r.width;
      sinal = Math.pow(Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / ALCANCE), 2.2);
      mira.style.setProperty('--sinal', sinal.toFixed(3));
      ouvir();
    }
    function mudarDeLugar(el) { // para um ponto do céu longe da vista
      for (var n = 0; n < 30; n++) {
        var nx = 0.08 + Math.random() * 0.84, ny = 0.08 + Math.random() * 0.84;
        if (Math.abs(nx - vx) * W > 0.8 || Math.abs(ny - vy) * H > 0.8) break;
      }
      el.style.left = nx * 100 + '%';
      el.style.top = ny * 100 + '%';
    }
    function mover(dxPx, dyPx) {
      var r = medida();
      vx -= dxPx / (r.width * W);
      vy -= dyPx / (r.height * H);
      aplicar();
    }
    function acordar() {
      ligarSom();
      aviso.style.visibility = 'hidden'; // sem pular o layout
    }
    new ResizeObserver(aplicar).observe(ceu); // primeira medida e cada mudança de tamanho
    ceu.addEventListener('dragstart', function (ev) { ev.preventDefault(); }); // imagens não "saem" arrastadas
    ceu.addEventListener('pointerdown', function (ev) {
      if (ev.button > 0) return;
      acordar();
      toque = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      arrastou = false;
    });
    ceu.addEventListener('pointermove', function (ev) {
      if (!toque || ev.pointerId !== toque.id) return;
      var dx = ev.clientX - toque.x, dy = ev.clientY - toque.y;
      if (!arrastou && Math.abs(dx) + Math.abs(dy) < 6) return; // ainda é um toque, não um arrasto
      if (!arrastou) {
        arrastou = true;
        cartao.hidden = true;
        try { ceu.setPointerCapture(ev.pointerId); } catch (e) { /* segue sem captura */ } // só agora: senão rouba o clique dos planetas
      }
      toque.x = ev.clientX;
      toque.y = ev.clientY;
      mover(dx, dy);
    });
    ['pointerup', 'pointercancel'].forEach(function (t) {
      ceu.addEventListener(t, function () { toque = null; });
    });
    ceu.addEventListener('wheel', function (ev) { // computador: rodinha ou trackpad também olham em volta
      ev.preventDefault();
      acordar();
      mover(-ev.deltaX, -ev.deltaY);
    }, { passive: false });
    ceu.addEventListener('keydown', function (ev) {
      var passo = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[ev.key];
      if (!passo) return;
      ev.preventDefault();
      acordar();
      mover(passo[0], passo[1]);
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
          mudarDeLugar(pl);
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
      efeito.classList.add('ef-' + p.som); // alarme: vermelho; grave: luzes no escuro; festa: arco-íris; zibzib: raio de abdução
      fimEfeito = setTimeout(function () {
        efeito.className = 'ceu-efeito';
        ceu.classList.remove('ef-pipboy');
      }, 3000);
    }

    var audioPlaneta = null;
    function abrir(p, pl) {
      var proprio = api.midia[p.som]; // um áudio de verdade (ex.: zibzib) em vez de um som gerado
      if (proprio && proprio.url) {
        if (audioPlaneta) audioPlaneta.pause();
        audioPlaneta = new Audio(proprio.url);
        audioPlaneta.play().catch(function () { /* sem som, segue */ });
      } else (EFEITOS[p.som] || EFEITOS.bip)();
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
    var tentativas, bloqueado, rodada = 0, fim = false; // várias senhas seguidas; no fim, a resposta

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
      topo.textContent = 'ROBCO INDUSTRIES (TM) TERMLINK PROTOCOL\n' +
        (fim ? 'ACCESS GRANTED' : 'ENTER PASSWORD ' + (rodada + 1) + '/' + cfg.rodadas.length) + '\n\n' +
        (fim ? '' : tentativas + ' ATTEMPT(S) LEFT: ' + new Array(tentativas + 1).join('\u25A0 '));
    }

    function montar() {
      tentativas = cfg.tentativas || 4;
      bloqueado = false;
      corpo.textContent = '';
      log.textContent = '';
      desenharTopo();
      var palavras = cfg.rodadas[rodada].palavras.slice().sort(function () { return Math.random() - 0.5; });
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
      var parecido = cfg.rodadas[rodada].parecido;
      if (parecido[w] === w.length) {
        bloqueado = true;
        escrever([w, 'Exact match!', 'Please wait while system is accessed.']);
        await pausa(1100);
        rodada++;
        if (rodada < cfg.rodadas.length) return montar();
        fim = true; // a última senha: o terminal entrega a resposta para a caixa
        corpo.textContent = '';
        log.textContent = '';
        desenharTopo();
        escrever(['PASSWORD FILE DECRYPTED:', cfg.fim.toUpperCase()]);
        return;
      }
      tentativas--;
      desenharTopo();
      escrever([w, 'Entry denied.', 'Likeness=' + parecido[w]]);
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

  /* ------------------------------------------------ rewind ------ */
  // Chegar ao #18 libera, daqui em diante, o voltar/avançar entre as fases (fica salvo no navegador).
  INTERATIVOS.rewind = function (cfg, api) {
    try { localStorage.setItem('enigma-escolha', '1'); } catch (e) { /* modo privado: só nesta visita */ }
    api.revelar();
    return api.el('div', 'rewind');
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
    if (cfg.pergunta) raiz.appendChild(api.el('p', 'atencao-pergunta', cfg.pergunta));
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

  /* ---------- regras: empurrar palavras para mudar as regras (inspirado em Baba Is You) ---------- */
  // a legenda do mapa (palavras e objetos) vem do conteúdo criptografado: nada dos nomes fica aqui
  var PROPS = ['you', 'win', 'stop', 'push'];
  var NOMES = [];

  function regrasLer(cfg) {
    NOMES = Object.keys(cfg.objetos).map(function (k) { return cfg.objetos[k][0]; });
    var ents = [];
    cfg.mapa.forEach(function (linha, y) {
      linha.split('').forEach(function (ch, x) {
        if (cfg.objetos[ch]) ents.push({ obj: cfg.objetos[ch][0], x: x, y: y });
        else if (cfg.palavras[ch]) ents.push({ palavra: cfg.palavras[ch][0], x: x, y: y });
      });
    });
    return ents;
  }
  // as regras ativas: { nome: { you: true, ... } }, lidas na horizontal e na vertical
  function regrasAtivas(ents) {
    var em = {};
    ents.forEach(function (e) { if (e.palavra) em[e.x + ',' + e.y] = e.palavra; });
    var r = {};
    ents.forEach(function (e) {
      if (NOMES.indexOf(e.palavra) < 0) return;
      [[1, 0], [0, 1]].forEach(function (d) {
        var p = em[(e.x + 2 * d[0]) + ',' + (e.y + 2 * d[1])];
        if (em[(e.x + d[0]) + ',' + (e.y + d[1])] === 'is' && PROPS.indexOf(p) >= 0) (r[e.palavra] = r[e.palavra] || {})[p] = true;
      });
    });
    return r;
  }
  function tem(regras, e, prop) { return !!(e.obj && regras[e.obj] && regras[e.obj][prop]); }
  // um passo puro: (estado, direção) -> novo estado
  function regrasPasso(ents, larg, alt, dx, dy) {
    ents = ents.map(function (e) { return Object.assign({}, e); });
    var regras = regrasAtivas(ents);
    function empurravel(e) { return !!e.palavra || tem(regras, e, 'push'); }
    function mover(e) {
      var nx = e.x + dx, ny = e.y + dy;
      if (nx < 0 || ny < 0 || nx >= larg || ny >= alt) return false;
      var ali = ents.filter(function (o) { return o.x === nx && o.y === ny; });
      for (var i = 0; i < ali.length; i++) {
        if (empurravel(ali[i])) { if (!mover(ali[i])) return false; } else if (tem(regras, ali[i], 'stop')) return false;
      }
      e.x = nx; e.y = ny;
      return true;
    }
    ents.filter(function (e) { return tem(regras, e, 'you'); })
      .sort(function (a, b) { return (b.x - a.x) * dx + (b.y - a.y) * dy; }) // o da frente anda primeiro
      .forEach(mover);
    return ents;
  }
  // vence quem forma a frase (na horizontal ou na vertical) ou quem é YOU e pisa num WIN
  function regrasVenceu(ents, frase) {
    var regras = regrasAtivas(ents);
    if (frase) {
      var em = {};
      ents.forEach(function (e) { if (e.palavra) em[e.x + ',' + e.y] = e.palavra; });
      var formou = ents.some(function (e) {
        return e.palavra === frase[0] && [[1, 0], [0, 1]].some(function (d) {
          return frase.every(function (w, i) { return em[(e.x + i * d[0]) + ',' + (e.y + i * d[1])] === w; });
        });
      });
      if (formou) return true;
    }
    return ents.some(function (v) {
      return tem(regras, v, 'you') && ents.some(function (w) { return w.x === v.x && w.y === v.y && tem(regras, w, 'win'); });
    });
  }
  INTERATIVOS.regrasPuro = { passo: regrasPasso, venceu: regrasVenceu, ler: regrasLer }; // testes (Node)
  INTERATIVOS.regras = function (cfg, api) {
    var larg = cfg.mapa[0].length, alt = cfg.mapa.length;
    var rotulo = {}, classe = {};
    Object.keys(cfg.palavras).forEach(function (k) { rotulo[cfg.palavras[k][0]] = cfg.palavras[k][1]; });
    Object.keys(cfg.objetos).forEach(function (k) { classe[cfg.objetos[k][0]] = cfg.objetos[k][1]; });
    var inicio = regrasLer(cfg), ents = inicio, historico = [], venceu = false;
    var raiz = api.el('div', 'regras');
    var tab = api.el('div', 'regras-tabuleiro');
    tab.style.setProperty('--colunas', larg);
    tab.style.aspectRatio = larg + ' / ' + alt;
    tab.setAttribute('role', 'img');
    tab.setAttribute('aria-label', 'um tabuleiro com palavras que formam regras');
    raiz.appendChild(tab);
    var aviso = api.el('p', 'regras-aviso');
    aviso.setAttribute('aria-live', 'polite');
    raiz.appendChild(aviso);

    var pecas = inicio.map(function (e, i) {
      var d = api.el('div', e.palavra ? 'regras-palavra rp-' + (PROPS.indexOf(e.palavra) >= 0 || e.palavra === 'is' ? e.palavra : 'nome') : 'regras-obj ro-' + classe[e.obj]);
      if (e.palavra) d.textContent = rotulo[e.palavra];
      if (classe[e.obj] === 'alvo') d.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.2 0 3.7 1.3 4.6 2.7.9-1.4 2.4-2.7 4.6-2.7 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z"/></svg>';
      tab.appendChild(d);
      return d;
    });
    function desenhar() {
      var regras = regrasAtivas(ents);
      ents.forEach(function (e, i) {
        pecas[i].style.transform = 'translate(' + (e.x * 100) + '%,' + (e.y * 100) + '%)';
        pecas[i].classList.toggle('ativa', !!(e.obj && regras[e.obj] && regras[e.obj].you));
      });
      var algumVoce = ents.some(function (e) { return tem(regras, e, 'you'); });
      if (!venceu) aviso.textContent = algumVoce ? '' : 'ninguém é você agora. desfaça ou recomece.';
    }
    function andar(dx, dy) {
      if (venceu) return;
      var novo = regrasPasso(ents, larg, alt, dx, dy);
      if (novo.every(function (e, i) { return e.x === ents[i].x && e.y === ents[i].y; })) return;
      historico.push(ents);
      ents = novo;
      if (regrasVenceu(ents, cfg.frase)) {
        venceu = true;
        raiz.classList.add('venceu');
        aviso.textContent = '';
        aviso.appendChild(api.el('span', 'regras-concluido', 'level concluído'));
        aviso.appendChild(api.el('span', 'regras-senha', cfg.fim.toUpperCase()));
        api.revelar();
      }
      desenhar();
    }
    function desfazer() { if (!venceu && historico.length) { ents = historico.pop(); desenhar(); } }
    function recomecar() { if (!venceu && historico.length) { historico.push(ents); ents = inicio; desenhar(); } }

    var teclas = api.el('div', 'teclas regras-teclas');
    [['cima', '↑', 0, -1], ['esquerda', '←', -1, 0], ['direita', '→', 1, 0], ['baixo', '↓', 0, 1]].forEach(function (b) {
      var bt = api.el('button', 'tecla tecla-' + b[0], b[1]);
      bt.type = 'button';
      bt.setAttribute('aria-label', b[0]);
      bt.addEventListener('click', function () { andar(b[2], b[3]); });
      teclas.appendChild(bt);
    });
    var linha = api.el('div', 'regras-controles');
    linha.appendChild(teclas);
    [['desfazer', desfazer], ['recomeçar', recomecar]].forEach(function (b) {
      var bt = api.el('button', 'regras-botao', b[0]);
      bt.type = 'button';
      bt.addEventListener('click', b[1]);
      linha.appendChild(bt);
    });
    raiz.appendChild(linha);

    var SETAS = { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1] };
    function tecla(ev) {
      if (/^(INPUT|TEXTAREA)$/.test(ev.target.tagName)) return; // digitando a resposta
      if (SETAS[ev.key]) { ev.preventDefault(); andar(SETAS[ev.key][0], SETAS[ev.key][1]); }
      else if (ev.key === 'z' || ev.key === 'Z') desfazer();
      else if (ev.key === 'r' || ev.key === 'R') recomecar();
    }
    document.addEventListener('keydown', tecla);
    api.aoSair(function () { document.removeEventListener('keydown', tecla); });
    raiz.teste = { passo: regrasPasso, venceu: regrasVenceu, ler: regrasLer }; // para testar no console
    desenhar();
    return raiz;
  };

  window.INTERATIVOS = INTERATIVOS;
})();
