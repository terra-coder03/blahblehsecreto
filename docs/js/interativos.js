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
      nota(b[2]);
      casas[tocadas.length].textContent = b[1];
      tocadas.push(b[0]);
      if (tocadas.length < tamanho) return;
      ocupado = true;
      var ok = await api.tentar(tocadas.join(' '), async function () {
        raiz.classList.add('curado');
        if (antes && depois) { antes.hidden = true; depois.hidden = false; }
        await pausa(1600);
      });
      if (ok) return;
      tremer(pauta);
      api.errar();
      await pausa(450);
      tocadas = [];
      casas.forEach(function (c) { c.textContent = ''; });
      ocupado = false;
    }

    BOTOES.forEach(function (b) {
      var bt = api.el('button', 'tecla tecla-' + b[0], b[1]);
      bt.type = 'button';
      bt.setAttribute('aria-label', b[0] === 'a' ? 'botão A' : b[0]);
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
  INTERATIVOS.onduloscopio = function (cfg, api) {
    var raiz = api.el('div', 'ondulo');
    var ceu = api.el('div', 'ceu');
    ceu.setAttribute('role', 'application');
    ceu.setAttribute('aria-label', 'céu com planetas. arraste para procurar o sinal.');
    var alvo = null;
    (cfg.planetas || []).forEach(function (p) {
      var pl = api.el('button', 'planeta' + (p.classe ? ' ' + p.classe : ''));
      pl.type = 'button';
      pl.style.left = p.x * 100 + '%';
      pl.style.top = p.y * 100 + '%';
      pl.style.setProperty('--r', p.r);
      pl.setAttribute('aria-label', 'planeta');
      if (p.alvo) alvo = { el: pl, p: p };
      ceu.appendChild(pl);
    });
    var borb = imagem(api, 'borboleta', 'ceu-borboleta');
    if (borb && cfg.borboleta) {
      borb.style.left = cfg.borboleta.x * 100 + '%';
      borb.style.top = cfg.borboleta.y * 100 + '%';
      ceu.appendChild(borb);
    }
    var mira = api.el('div', 'mira');
    mira.hidden = true;
    ceu.appendChild(mira);
    var relogio = api.el('div', 'relogio', '22:00');
    ceu.appendChild(relogio);
    var zoom = api.el('div', 'ceu-zoom');
    var gnomos = imagem(api, 'zoom', 'ceu-gnomos');
    if (gnomos) zoom.appendChild(gnomos);
    zoom.hidden = true;
    ceu.appendChild(zoom);
    raiz.appendChild(ceu);
    var aviso = api.el('p', 'ondulo-aviso', 'toque e arraste pelo céu.');
    raiz.appendChild(aviso);

    // som em loop com ganho controlado (o iPhone ignora audio.volume)
    var ganho = null, fonte = null, carregando = false;
    async function ligarSom() {
      if (ganho || carregando || !api.midia.som) return;
      carregando = true;
      var ctx = ctxAudio();
      var buf = await (await fetch(api.midia.som.url)).arrayBuffer();
      var dec = await new Promise(function (ok, falha) { ctx.decodeAudioData(buf, ok, falha); });
      ganho = ctx.createGain();
      ganho.gain.value = 0;
      ganho.connect(ctx.destination);
      fonte = ctx.createBufferSource();
      fonte.buffer = dec;
      fonte.loop = true;
      fonte.connect(ganho);
      fonte.start();
    }

    function mover(ev) {
      var r = ceu.getBoundingClientRect();
      var x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
      mira.hidden = false;
      mira.style.left = x * 100 + '%';
      mira.style.top = y * 100 + '%';
      if (!alvo) return;
      var dx = (x - alvo.p.x) * r.width, dy = (y - alvo.p.y) * r.height;
      var d = Math.sqrt(dx * dx + dy * dy) / Math.max(r.width, r.height);
      var v = Math.pow(Math.max(0, 1 - d / 0.7), 2.2);
      mira.style.setProperty('--sinal', v.toFixed(3));
      if (ganho) ganho.gain.setTargetAtTime(v, audio.currentTime, 0.08);
    }
    ceu.addEventListener('pointerdown', function (ev) {
      ligarSom();
      aviso.style.visibility = 'hidden'; // sem pular o layout
      mover(ev);
    });
    ceu.addEventListener('pointermove', mover);
    if (alvo) alvo.el.addEventListener('click', function () {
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
      if (fonte) { try { fonte.stop(); } catch (_) {} }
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
      tentativas = 4;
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

    var feitas = [], mostrando = false, timers = [];

    async function acender(k, ms) {
      mapa[k].classList.add('aceso');
      nota(SONS[k], ms / 1000);
      await pausa(ms);
      mapa[k].classList.remove('aceso');
    }
    ver.addEventListener('click', async function () {
      if (mostrando) return;
      mostrando = true;
      feitas = [];
      for (var i = 0; i < seq.length; i++) {
        await acender(seq[i], 420);
        await pausa(180);
      }
      mostrando = false;
    });

    function apertar(k) {
      if (mostrando || !revelado.hidden) return;
      acender(k, 200);
      feitas.push(k);
      if (feitas[feitas.length - 1] !== seq[feitas.length - 1]) {
        feitas = [];
        tremer(botoes);
        api.errar();
        return;
      }
      if (feitas.length === seq.length) revelar();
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
        await api.esperar(2400);
        api.revelar();
      });
      opcoes.appendChild(bt);
    });
    raiz.appendChild(opcoes);
    return raiz;
  };

  /* ------------------------------------------------ atenção ------ */
  // A pergunta só aparece depois de N segundos seguidos com a aba visível; sair da aba zera.
  INTERATIVOS.atencao = function (cfg, api) {
    var raiz = api.el('div', 'atencao');
    var img = imagem(api, 'imagem', 'atencao-img');
    if (img) raiz.appendChild(img);
    raiz.appendChild(api.el('p', 'atencao-texto', cfg.texto));
    var pergunta = api.el('p', 'atencao-pergunta', cfg.pergunta);
    pergunta.hidden = true;
    pergunta.setAttribute('aria-live', 'polite');
    raiz.appendChild(pergunta);
    var total = (cfg.segundos || 360) * 1000;
    var visto = 0;
    var ultimo = Date.now();
    function mudou() {
      if (document.visibilityState !== 'visible') visto = 0;
      ultimo = Date.now();
    }
    function tique() {
      var agora = Date.now();
      if (document.visibilityState === 'visible') visto += agora - ultimo;
      else visto = 0;
      ultimo = agora;
      if (visto < total) return;
      clearInterval(id);
      pergunta.hidden = false;
      api.revelar();
    }
    var id = setInterval(tique, 1000);
    document.addEventListener('visibilitychange', mudou);
    api.aoSair(function () {
      clearInterval(id);
      document.removeEventListener('visibilitychange', mudou);
    });
    return raiz;
  };

  window.INTERATIVOS = INTERATIVOS;
})();
