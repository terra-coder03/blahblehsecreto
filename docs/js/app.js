/*
 * Motor dos enigmas. Não tem nenhuma resposta aqui.
 * A resposta é o endereço: "Alguma Coisa" leva para /alguma-coisa.
 * O conteúdo de cada endereço só abre com a própria resposta (ver scripts/build.js).
 */
(function () {
  'use strict';

  var ERROS_PARA_DICA = 5;
  var D = window.__ENIGMA__;
  var normalizar = window.normalizar;
  var subtle = window.crypto && window.crypto.subtle;
  var BASE = new URL('../', document.currentScript.src); // a pasta docs/, onde quer que esteja publicada
  var palco = document.getElementById('palco');
  var conteudo = document.getElementById('conteudo');
  var calmo = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var urlsAtuais = [];
  var saidas = []; // limpeza das mecânicas (ex.: parar o áudio) ao trocar de página
  var blahVez = D && D.blah ? Math.floor(Math.random() * D.blah.length) : 0;
  var esperar = function (ms) { return new Promise(function (r) { setTimeout(r, calmo ? 0 : ms); }); };

  // ícones das dicas (traço fino, cor do texto)
  var ICONES = {
    numeros: ['números', '<path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16"/>'],
    brilho: ['brilho', '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>'],
    espelhar: ['espelhar', '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 6 3 18h6zM15 6l6 12h-6z"/>'],
    canais: ['canais de cor', '<circle cx="9" cy="9" r="5"/><circle cx="15" cy="9" r="5"/><circle cx="12" cy="15" r="5"/>'],
    frames: ['quadros', '<rect x="3" y="5" width="18" height="14"/><path d="M8 5v14M16 5v14M3 9h2M3 15h2M19 9h2M19 15h2"/>'],
    zoom: ['zoom', '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M8 10h4M10 8v4"/>'],
    baixar: ['baixar', '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>'],
    trilhos: ['trilhos', '<path d="M3 6h18M3 12h18M3 18h18" stroke-dasharray="1 3"/><path d="M3 6l4 6 4 6 4-6 4-6 2 3"/>'],
  };

  /* ---------- cripto ---------- */

  function deB64(s) {
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function hex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return s;
  }
  function chaveAES(raw) {
    return subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  }
  async function decifrar(chave, pacote) {
    return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: pacote.slice(0, 12) }, chave, pacote.slice(12)));
  }
  async function derivar(resposta) {
    var base = await subtle.importKey('raw', new TextEncoder().encode(resposta), 'PBKDF2', false, ['deriveBits']);
    var bits = new Uint8Array(await subtle.deriveBits(
      { name: 'PBKDF2', salt: deB64(D.s), iterations: D.it, hash: 'SHA-256' }, base, 256));
    var id = hex(new Uint8Array(await subtle.digest('SHA-256', bits)).slice(0, 16));
    return { id: id, kek: await chaveAES(bits) };
  }
  async function abrirConteudo(raw, c) {
    var chave = await chaveAES(raw);
    return { c: JSON.parse(new TextDecoder().decode(await decifrar(chave, deB64(c)))), chave: chave };
  }

  /* devolve a página do endereço `resposta` (já normalizada) ou null se ele não existe */
  async function buscar(resposta) {
    var d = await derivar(resposta);
    var resp = await fetch(new URL('p/' + d.id + '.json?v=' + D.v, BASE), { cache: 'no-store' });
    if (!resp.ok) return null;
    var j = await resp.json();
    return abrirConteudo(await decifrar(d.kek, deB64(j.k)), j.c);
  }

  async function urlDaMidia(m, chave) {
    if (m.url) return m.url;
    var resp = await fetch(new URL(m.src, BASE));
    if (!resp.ok) throw new Error('mídia ' + m.src + ': ' + resp.status);
    var bytes = await decifrar(chave, new Uint8Array(await resp.arrayBuffer()));
    var url = URL.createObjectURL(new Blob([bytes], { type: m.mime }));
    urlsAtuais.push(url);
    return url;
  }

  var EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };

  // baixavel: páginas com ícone de ferramenta precisam do arquivo original (canais, níveis, quadros)
  async function prepararMidia(lista, chave, baixavel) {
    var prontas = [];
    for (var i = 0; i < lista.length; i++) {
      var m = lista[i], url = await urlDaMidia(m, chave);
      var el;
      if (m.tipo === 'audio') {
        el = document.createElement('audio');
        el.controls = true;
        el.preload = 'auto';
        el.src = url;
      } else {
        el = document.createElement('img');
        el.alt = m.alt || '';
        el.src = url;
        try { await el.decode(); } catch (_) {}
        if (baixavel) {
          var a = document.createElement('a');
          a.href = url;
          a.download = (m.baixarComo || 'imagem-' + (i + 1)) + '.' + (EXT[m.mime] || 'png');
          a.className = 'baixar';
          a.title = 'baixar a imagem original';
          a.appendChild(el);
          el = a;
        }
      }
      prontas.push(el);
    }
    return prontas;
  }

  /* ---------- endereço ---------- */

  function slugDe(resposta) { return resposta.replace(/ /g, '-'); }

  function respostaDoEndereco() {
    try {
      var p = decodeURIComponent(location.pathname);
      var base = decodeURIComponent(BASE.pathname);
      if (p.indexOf(base) !== 0) return '';
      var resto = p.slice(base.length).replace(/\/+$/, '');
      if (resto === 'index.html' || resto === '404.html') return '';
      return normalizar(resto.replace(/-/g, ' '));
    } catch (_) {
      return null; // endereço malformado
    }
  }

  /* ---------- pistas no código-fonte ---------- */

  function aplicarPistas(c) {
    document.title = c.titulo || D.t || '…';
    Array.prototype.slice.call(palco.childNodes).forEach(function (n) {
      if (n.nodeType === Node.COMMENT_NODE) palco.removeChild(n);
    });
    (c.comentario || []).slice().reverse().forEach(function (txt) {
      palco.insertBefore(document.createComment(' ' + txt + ' '), palco.firstChild);
    });
    (c.console || []).forEach(function (txt) {
      console.log('%c' + txt, 'color:#9a9a9a;font-family:monospace;font-size:13px;');
    });
  }

  /* ---------- montagem ---------- */

  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }

  /* resposta certa: muda o endereço e mostra a página seguinte */
  async function irPara(r, achou) {
    history.pushState(null, '', new URL(slugDe(r), BASE));
    await esperar(220);
    try { await mostrar(achou); } catch (e) { console.error(e); rotear(); } // ex.: imagem falhou no 4G
  }

  function montarFase(c, midias, midiaInt) {
    var frag = document.createDocumentFragment();
    var erros = 0;
    var dicasVistas = 0;

    if (c.nome) frag.appendChild(el('h1', 'nome', c.nome));

    if (midias.length) {
      var caixa = el('div', c.pecas ? 'midia pecas' : 'midia');
      midias.forEach(function (m) { caixa.appendChild(m); });
      frag.appendChild(caixa);
    }

    // mecânicas (docs/js/interativos.js): os dados vêm do conteúdo criptografado
    var I = c.interativo && window.INTERATIVOS && window.INTERATIVOS[c.interativo.tipo];
    var mecanica = null;
    var travados = []; // interativo.trava: o resto da página espera a mecânica chamar api.revelar()
    var liberado = false;
    function revelar() {
      liberado = true;
      desenharTempo(c); // chegar ao #18 libera o voltar/avançar
      travados.forEach(function (n) { n.hidden = false; });
      if (travados.indexOf(form) >= 0 && window.matchMedia('(pointer: fine)').matches) input.focus();
    }
    if (I) {
      mecanica = I(c.interativo, {
        midia: midiaInt,
        calmo: calmo,
        esperar: esperar,
        el: el,
        errar: function () { contarErro(); },
        aoSair: function (fn) { saidas.push(fn); },
        revelar: revelar,
        coletar: coletar, // (elemento, letra, posição): a borboleta de dentro da mecânica
        // antes: animação opcional entre o acerto e a troca de página
        tentar: async function (bruta, antes) {
          var r = normalizar(bruta);
          var achou = null;
          if (r) { try { achou = await buscar(r); } catch (e) { console.error(e); } }
          if (achou) {
            if (antes) await antes();
            irPara(r, achou);
          }
          return !!achou;
        },
      });
    }
    // depoisDoTexto: a mecânica é uma ferramenta para o texto (ex.: o d20 do relatório)
    if (mecanica && !c.interativo.depoisDoTexto) frag.appendChild(mecanica);

    var texto = el('div', 'texto');
    texto.innerHTML = c.texto.replace(/\n/g, '<br>');
    if (c.texto) frag.appendChild(texto);
    if (mecanica && c.interativo.depoisDoTexto) frag.appendChild(mecanica);

    var form = el('form', 'resposta');
    form.setAttribute('autocomplete', 'off');
    form.noValidate = true;
    var input = el('input');
    input.type = 'text';
    input.name = 'r-' + (c.id || 'x'); // nome diferente por página: o teclado não sugere respostas antigas
    ['autocomplete', 'autocorrect', 'spellcheck'].forEach(function (a) { input.setAttribute(a, a === 'spellcheck' ? 'false' : 'off'); });
    input.setAttribute('autocapitalize', 'none');
    input.setAttribute('enterkeyhint', 'go');
    input.setAttribute('aria-label', 'resposta');
    var enviar = el('button', 'enviar', '›');
    enviar.type = 'submit';
    enviar.setAttribute('aria-label', 'enviar');
    form.appendChild(input);
    form.appendChild(enviar);
    if (c.caixa !== false) frag.appendChild(form);

    var eco = el('p', 'eco');
    eco.setAttribute('aria-live', 'polite');
    frag.appendChild(eco);

    var barra = el('div', 'barra');
    if (ICONES[c.icone]) {
      var ic = el('span', 'icone');
      ic.title = ICONES[c.icone][0];
      ic.setAttribute('role', 'img');
      ic.setAttribute('aria-label', 'ferramenta: ' + ICONES[c.icone][0]);
      ic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONES[c.icone][1] + '</svg>';
      barra.appendChild(ic);
    }
    var botaoDica = el('button', 'botao-dica', '?');
    botaoDica.type = 'button';
    botaoDica.setAttribute('aria-label', 'dica');
    botaoDica.hidden = true;
    barra.appendChild(botaoDica);
    frag.appendChild(barra);

    if (c.rodape) frag.appendChild(el('p', 'rodape', c.rodape));

    if (c.interativo && c.interativo.trava && !liberado) {
      travados = [caixa, c.texto && texto, c.caixa !== false && form, barra].filter(Boolean);
      travados.forEach(function (n) { n.hidden = true; });
    }

    // a dica abre por cima e escurece o resto
    var dialogo = el('dialog', 'dialogo-dica');
    var lista = el('div', 'dicas');
    var mais = el('button', 'mais', 'outra dica');
    mais.type = 'button';
    var fechar = el('button', 'fechar', 'fechar');
    fechar.type = 'button';
    var acoes = el('div', 'acoes');
    acoes.appendChild(mais);
    acoes.appendChild(fechar);
    dialogo.appendChild(lista);
    dialogo.appendChild(acoes);
    frag.appendChild(dialogo);

    function revelarDica() {
      var p = el('div', 'dica');
      var d = c.dica[dicasVistas++];
      if (typeof d === 'object') {
        var im = el('img');
        im.src = d.url;
        im.alt = d.alt;
        p.appendChild(im);
      } else p.innerHTML = d;
      lista.appendChild(p);
      mais.hidden = dicasVistas >= c.dica.length;
    }
    botaoDica.addEventListener('click', function () {
      if (!dicasVistas) revelarDica();
      if (dialogo.showModal) dialogo.showModal(); else dialogo.setAttribute('open', '');
    });
    mais.addEventListener('click', revelarDica);
    fechar.addEventListener('click', function () { dialogo.close ? dialogo.close() : dialogo.removeAttribute('open'); });
    dialogo.addEventListener('click', function (ev) { if (ev.target === dialogo) dialogo.close(); });

    function contarErro() {
      erros++;
      if (c.dica.length && erros >= (c.errosParaDica || ERROS_PARA_DICA)) botaoDica.hidden = false;
    }
    function errar() {
      input.value = '';
      form.classList.remove('tremer');
      void form.offsetWidth; // reinicia a animação
      form.classList.add('tremer');
      if (navigator.vibrate) { try { navigator.vibrate(40); } catch (_) {} }
      contarErro();
    }
    form.addEventListener('animationend', function () { form.classList.remove('tremer', 'pulso'); });

    var ocupado = false;
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (ocupado) return;
      var r = normalizar(input.value);
      eco.textContent = '';
      if (!r) return errar();

      if (c.ecos && c.ecos[r]) { // respostas "quase": a página responde em vez de tremer
        input.value = '';
        eco.textContent = c.ecos[r];
        return;
      }
      if (r === 'numero blah' && D.blah.length) {
        input.value = '';
        eco.textContent = D.blah[blahVez++ % D.blah.length];
        return;
      }

      ocupado = true;
      input.readOnly = true;
      form.classList.add('pensando');
      var achou = null;
      try { achou = await buscar(r); } catch (e) { console.error(e); }
      form.classList.remove('pensando');

      if (achou) {
        form.classList.add('pulso');
        input.blur();
        return irPara(r, achou);
      }
      input.readOnly = false;
      ocupado = false;
      errar();
    });

    return { frag: frag, input: c.caixa !== false ? input : null };
  }

  function montarFinal(c) {
    var codigo = el('div', 'codigo');
    codigo.style.setProperty('--n', Math.max(c.codigo.length, 3));
    codigo.setAttribute('role', 'img');
    codigo.setAttribute('aria-label', c.codigo.split('').join(' '));
    var digitos = c.codigo.split('').map(function (d) {
      var s = el('span', null, d);
      s.setAttribute('aria-hidden', 'true');
      codigo.appendChild(s);
      return s;
    });
    var frag = document.createDocumentFragment();
    frag.appendChild(codigo);
    var msg = c.mensagem ? el('p', 'final-msg', c.mensagem) : null;
    if (msg) frag.appendChild(msg);
    return {
      frag: frag,
      animar: async function () {
        await esperar(1500);
        for (var j = 0; j < digitos.length; j++) {
          digitos[j].classList.add('on');
          await esperar(1400);
        }
        if (msg) msg.classList.add('on');
      },
    };
  }

  /* ---------- borboletas: cada uma revela uma letra; a faixa junta as letras ---------- */

  var LETRAS = 'enigma-letras';
  var faixa = null, somBorboleta = null;
  function letrasSalvas() {
    try { return JSON.parse(localStorage.getItem(LETRAS)) || {}; } catch (e) { return {}; } // modo privado: não guarda
  }
  var naFaseDaFaixa = false;
  function desenharFaixa() {
    if (!D.bb || !D.bb.length) return;
    var salvas = letrasSalvas(), n = Object.keys(salvas).length, pos = 0, total = 0;
    if (!faixa) {
      faixa = el('div', 'faixa');
      faixa.setAttribute('aria-label', 'letras das borboletas');
      document.body.appendChild(faixa);
    }
    faixa.hidden = !naFaseDaFaixa; // as letras juntas só aparecem na fase do Life is Strange
    faixa.textContent = '';
    D.bb.forEach(function (tam) {
      var palavra = el('span', 'faixa-palavra');
      for (var i = 0; i < tam; i++, pos++) palavra.appendChild(el('span', 'faixa-letra', salvas[pos] ? salvas[pos].toUpperCase() : ''));
      faixa.appendChild(palavra);
      total += tam;
    });
    faixa.classList.toggle('completa', n >= total);
  }
  function tocarConsequencia() {
    try {
      somBorboleta = somBorboleta || new Audio(new URL('som.mp3', BASE));
      somBorboleta.currentTime = 0;
      somBorboleta.play().catch(function () {});
    } catch (e) { /* sem som, segue */ }
  }
  function coletar(alvo, letra, pos) {
    var salvas = letrasSalvas(), nova = !salvas[pos];
    salvas[pos] = letra;
    try { localStorage.setItem(LETRAS, JSON.stringify(salvas)); } catch (e) { /* idem */ }
    if (nova) tocarConsequencia();
    alvo.classList.add('coletada');
    var r = alvo.getBoundingClientRect();
    var l = el('span', 'letra-revelada', letra.toUpperCase());
    l.setAttribute('aria-live', 'polite');
    l.style.left = r.left + r.width / 2 + window.scrollX + 'px';
    l.style.top = r.top + window.scrollY + 'px';
    document.body.appendChild(l);
    setTimeout(function () { l.remove(); }, 2800);
    desenharFaixa();
    if (nova) { faixa.classList.remove('pulso'); void faixa.offsetWidth; faixa.classList.add('pulso'); }
  }
  function botaoBorboleta(classe, b) {
    var bt = el('button', classe);
    bt.type = 'button';
    bt.setAttribute('aria-label', 'uma borboleta');
    if (letrasSalvas()[b.pos]) bt.classList.add('coletada');
    bt.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      coletar(bt, b.letra, b.pos);
    });
    return bt;
  }
  // borboleta desenhada na imagem: um botão por cima, no mesmo lugar
  function comBorboleta(midia, b) {
    var caixa = el('span', 'com-borboleta');
    caixa.appendChild(midia);
    var bt = botaoBorboleta('borboleta-alvo', b);
    bt.style.left = b.x * 100 + '%';
    bt.style.top = b.y * 100 + '%';
    caixa.appendChild(bt);
    return caixa;
  }
  /* ---------- voltar/avançar no tempo: depois de chegar ao #18 ---------- */

  var CAMINHO = 'enigma-caminho', ESCOLHA = 'enigma-escolha';
  var tempo = null;
  function caminho() {
    try { return JSON.parse(localStorage.getItem(CAMINHO)) || []; } catch (e) { return []; }
  }
  function lembrar(n) { // guarda o endereço de cada página por onde ela passou
    if (typeof n !== 'number') return;
    var c = caminho();
    c[n] = slugDe(respostaDoEndereco());
    try { localStorage.setItem(CAMINHO, JSON.stringify(c)); } catch (e) { /* modo privado */ }
  }
  function irParaSlug(slug) {
    history.pushState(null, '', new URL(slug, BASE));
    rotear();
  }
  function botaoTempo(rotulo, desenho, slug) {
    var bt = el('button', 'tempo-botao');
    bt.type = 'button';
    bt.setAttribute('aria-label', rotulo);
    bt.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + desenho + '</svg>';
    if (slug == null) bt.disabled = true;
    else bt.addEventListener('click', function () { irParaSlug(slug); });
    return bt;
  }
  function desenharTempo(c) {
    if (tempo) tempo.remove();
    tempo = null;
    var escolheu = false;
    try { escolheu = !!localStorage.getItem(ESCOLHA); } catch (e) { /* idem */ }
    if (!escolheu || c.tipo === 'final' || typeof c.n !== 'number') return;
    var cam = caminho();
    var antes = c.n === 0 ? null : (c.n === 1 ? '' : cam[c.n - 1]); // a página 0 é o endereço vazio
    tempo = el('nav', 'tempo');
    tempo.setAttribute('aria-label', 'voltar e avançar no tempo');
    tempo.appendChild(botaoTempo('voltar uma fase', '<path d="M11 6 4 12l7 6zM20 6l-7 6 7 6z"/>', antes));
    tempo.appendChild(botaoTempo('avançar uma fase', '<path d="m13 6 7 6-7 6zM4 6l7 6-7 6z"/>', cam[c.n + 1]));
    document.body.appendChild(tempo);
  }

  // ?reset: apaga as letras, o #18 visitado e o caminho (para testar de novo)
  if (/[?&]reset\b/.test(location.search)) {
    try { [LETRAS, ESCOLHA, CAMINHO].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { /* nada a apagar */ }
    history.replaceState(null, '', location.pathname + location.hash);
  }

  /* ---------- troca de página: máscara fecha, troca, máscara abre ---------- */

  async function trocar(preencher) {
    conteudo.classList.add('fechado');
    await esperar(170);
    conteudo.textContent = '';
    document.querySelectorAll('.borboleta-solta, .borboleta-espaco, .letra-revelada').forEach(function (n) { n.remove(); });
    preencher();
    desenharFaixa();
    window.scrollTo(0, 0);
    void conteudo.offsetWidth;
    conteudo.classList.remove('fechado');
  }

  async function mostrar(lido) {
    var c = lido.c;
    if (c.endereco) history.replaceState(null, '', new URL(c.endereco, BASE) + location.hash); // ex.: a chave da garrafa na URL
    var antigas = urlsAtuais;
    urlsAtuais = [];
    var midias = c.tipo === 'fase' ? await prepararMidia(c.midia || [], lido.chave, !!c.icone || !!c.pecas) : [];
    for (var d of c.dica || []) if (typeof d === 'object') d.url = await urlDaMidia(d, lido.chave);
    if (c.borboleta && c.borboleta.src) c.borboleta.url = await urlDaMidia(c.borboleta, lido.chave);
    naFaseDaFaixa = !!(c.interativo && c.interativo.tipo === 'rewind');
    if (c.borboleta && c.borboleta.imagem && midias[0]) midias[0] = comBorboleta(midias[0], c.borboleta);
    var midiaInt = {};
    var mi = (c.interativo && c.interativo.midia) || {};
    for (var k in mi) midiaInt[k] = { url: await urlDaMidia(mi[k], lido.chave), tipo: mi[k].tipo, alt: mi[k].alt || '' };
    saidas.splice(0).forEach(function (fn) { try { fn(); } catch (_) {} });
    antigas.forEach(function (u) { URL.revokeObjectURL(u); });

    lembrar(c.n);
    desenharTempo(c);
    if (c.tipo === 'final') {
      var fim = montarFinal(c);
      await trocar(function () {
        conteudo.classList.add('final');
        aplicarPistas(c);
        conteudo.appendChild(fim.frag);
      });
      fim.animar();
      return;
    }

    var fase;
    await trocar(function () {
      conteudo.classList.remove('final');
      aplicarPistas(c);
      fase = montarFase(c, midias, midiaInt);
      conteudo.appendChild(fase.frag);
      if (c.borboleta && c.borboleta.src) {
        // fora do #conteudo (que recorta): solta na página; y > 1 deixa a página mais comprida
        var b = botaoBorboleta('borboleta-solta', c.borboleta);
        var bi = el('img');
        bi.src = c.borboleta.url;
        bi.alt = '';
        b.appendChild(bi);
        b.style.left = c.borboleta.x * 100 + '%';
        b.style.top = 'calc(' + c.borboleta.y + ' * 100svh)';
        document.body.appendChild(b);
        // espaço abaixo dela: no fim da página, o toque cairia na barra do navegador do celular
        var espaco = el('div', 'borboleta-espaco');
        espaco.style.top = 'calc(' + c.borboleta.y + ' * 100svh + 9rem)';
        document.body.appendChild(espaco);
      }
    });
    // no celular, focar abre o teclado e esconde a imagem: só foca com mouse
    if (fase.input && window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches) {
      fase.input.focus({ preventScroll: true });
    }
  }

  function aviso(txt, comVolta) {
    trocar(function () {
      aplicarPistas({ titulo: '…' });
      conteudo.appendChild(el('p', 'aviso', txt));
      if (comVolta) {
        var a = el('a', 'volta', 'começo');
        a.href = BASE.href;
        conteudo.appendChild(a);
      }
    });
  }

  /* ---------- início ---------- */

  async function rotear() {
    if (!D || !normalizar) return aviso('…');
    if (!subtle) return aviso('abra este endereço por https.');

    var r = respostaDoEndereco();
    try {
      if (r === '') return mostrar(await abrirConteudo(deB64(D.k0), D.c0));
      var achou = r && await buscar(r);
      if (!achou) return aviso('nada aqui.', true);
      history.replaceState(null, '', new URL(slugDe(r), BASE) + location.hash); // endereço sempre no formato limpo
      await mostrar(achou);
    } catch (e) {
      console.error(e);
      aviso('algo deu errado.', true);
    }
  }

  window.addEventListener('popstate', rotear);
  rotear();
})();
