const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const topics = [
  [/semana anterior|mudou|comparacao semanal/, 'O que mudou'],
  [/pressiona.*(cima|alta)|fatores.*alta/, 'O que pressiona para cima'],
  [/pressiona.*(baixo|queda)|fatores.*baixa/, 'O que pressiona para baixo'],
  [/30 dias|90 dias|180 dias|tendencia|perspectiva|proximos meses/, 'Qual a tendência'],
  [/oportunidade|mundo novo|decisao|compra|riscos principais/, 'Quais os riscos'],
  [/pacifico|temperatura|esfriando|aquecendo/, '2.'],
  [/el nino|enso|iri|probabilidade/, '1.'],
  [/chuva|sumatra|kalimantan|seca/, '3.'],
  [/gapki|producao.*indonesia|estoque.*indonesia|cpo e pko/, '4.'],
  [/mpob|malasia|estoque/, '5.'],
  [/b50|mistura|mandato|consumo domestico/, '6.'],
  [/oleo.*(soja|girassol|canola)|concorrente|cbot/, '8.'],
  [/india|china|europa|importacoes|demanda internacional/, '9.'],
  [/petroleo|brent|diesel/, '10.'],
  [/taxa|regul|politica|restricao/, '11.'],
  [/escassez|oferta global|palmiste|abastecimento/, '12.'],
  [/bursa|fcpo|curva|cotacao.*palma/, '7.']
];

export function answerQuestion(question, report) {
  const text = normalize(question);
  if (/petroleo|brent/.test(text) && /biodiesel|influencia/.test(text)) return report.topics.get('10.') || '';
  if (/variacao semanal|preco semanal|curva|semana do fcpo/.test(text)) return report.topics.get('7.') || '';
  if (/ptax|dolar|cambio|brent|cotacao atual|preco atual|quanto.*palma/.test(text)) {
    const key = /ptax|dolar|cambio/.test(text) ? 'ptax' : /brent/.test(text) ? 'brent' : 'fcpo';
    return report.quotes[key] || 'Essa cotação ainda não está disponível no painel.';
  }
  if (/^(leia|ler).*boletim|resumo|cenario geral|leitura do mercado/.test(text)) return report.summary;
  const match = topics.find(([pattern]) => pattern.test(text));
  return (match && report.topics.get(match[1])) ||
    'Não encontrei essa resposta no boletim. Você pode perguntar, por exemplo, sobre El Niño, estoques na Malásia, B cinquenta ou a tendência para noventa dias.';
}

function readReport() {
  const answers = new Map();
  for (const article of document.querySelectorAll('.research article, .conclusions article')) {
    const heading = article.querySelector('h3').textContent.trim();
    const number = heading.match(/^\d+\./)?.[0];
    const topic = number || topics.find(([, label]) => heading.startsWith(label))?.[1];
    if (topic) answers.set(topic, [...article.querySelectorAll('p:not(.muted)')].map(p => p.textContent.trim()).join(' '));
  }
  const quotes = {};
  const keys = ['fcpo', 'ptax', 'brent'];
  document.querySelectorAll('#indicadores .quote').forEach((card, index) => {
    const label = card.querySelector('dt')?.textContent;
    const value = card.querySelector('dd')?.firstChild?.textContent;
    const details = card.querySelector('small')?.textContent;
    if (label && value && value !== 'Indisponível') {
      quotes[keys[index]] = [label + '.', value + '.', details].filter(Boolean).join(' ');
    }
  });
  const intro = document.querySelector('header .lead')?.textContent ?? '';
  const reading = document.getElementById('atualizacao')?.textContent ? document.getElementById('leitura')?.textContent : '';
  return { topics: answers, quotes, summary: [intro, reading].filter(Boolean).join(' ') };
}

export function prepareNarration(text) {
  return text
    .replace(/R\$\/US\$/g, 'reais por dólar')
    .replace(/US\$\/barril/g, 'dólares por barril')
    .replace(/RM\s*\/\s*t\b/g, 'ringgits por tonelada')
    .replace(/\bRM\s+([\d.,]+)\s*\/\s*t\b/g, '$1 ringgits por tonelada')
    .replace(/\bUS\$\s+([\d.,]+)\s*\/\s*t\b/g, '$1 dólares por tonelada')
    .replace(/([\d.,]+)\s*%/g, '$1 por cento')
    .replace(/([\d.,]+)\s*°C\b/g, '$1 graus Celsius')
    .replace(/\b(?:milhões?|mil)\s+t\b/g, word => word.startsWith('milh') ? word.slice(0, -1) + 'de toneladas' : 'mil toneladas')
    .replace(/(^|[\s(])([+−-])(?=\d)/g, (_, space, sign) => space + (sign === '+' ? 'mais ' : 'menos '))
    .replace(/\bB50\b/gi, 'B cinquenta')
    .replace(/\bFCPO\b/g, 'efe cê pê ó')
    .replace(/\bPTAX\b/g, 'pê táx')
    .replace(/\bCPO\b/g, 'cê pê ó')
    .replace(/\bPKO\b/g, 'pê cá ó')
    .replace(/\bMPOB\b/g, 'eme pê ó bê')
    .replace(/\bNOAA\b/g, 'Nôa')
    .replace(/\bBMKG\b/g, 'bê eme cá gê')
    .replace(/\s*·\s*/g, '. ')
    .replace(/\s*;\s*/g, '. ');
}

export function narrationPhrases(text) {
  const sentences = prepareNarration(text).match(/.+?(?:[.!?](?=\s|$)|$)/g) ?? [];
  const phrases = [];
  for (const sentence of sentences) {
    const clean = sentence.trim();
    if (!clean) continue;
    const previous = phrases.at(-1);
    if (previous && previous.length + clean.length < 215) {
      phrases[phrases.length - 1] = previous + ' ' + clean;
    } else {
      phrases.push(clean);
    }
  }
  return phrases;
}

function mountVoice() {
  const panel = document.getElementById('boletim-voz');
  if (!panel) return;
  const toggle = document.getElementById('abrir-voz');
  const form = panel.querySelector('form');
  const input = panel.querySelector('input');
  const listen = document.getElementById('ouvir-pergunta');
  const stop = document.getElementById('parar-resposta');
  const status = document.getElementById('status-voz');
  const output = document.getElementById('resposta-voz');
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  let recognition;
  let utterance;
  let listening = false;
  let pauseTimer;

  let audio;
  let audioUrl;
  let request;
  let generation = 0;
  let replay;

  function clearRemote() {
    generation++;
    request?.abort();
    request = null;
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio = null; }
    if (audioUrl) { URL.revokeObjectURL(audioUrl); audioUrl = null; }
    replay?.remove();
    replay = null;
  }

  async function speak(text) {
    clearRemote();
    utterance = null;
    clearTimeout(pauseTimer);
    synth?.cancel();
    const id = generation;
    let session;
    try { session = localStorage.getItem('mundonovo.v7.homologacao.session'); } catch {}
    if (!session) { speakLocally(text); return; }
    request = new AbortController();
    stop.disabled = false;
    status.textContent = 'Preparando a voz Liz…';
    try {
      const response = await fetch('https://hdsjwbgnlfqgnlidthrc.supabase.co/functions/v1/mn-boletim-sonex', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-mn-session': session },
        body: JSON.stringify({ text: prepareNarration(text).slice(0, 1500) }),
        signal: request.signal
      });
      if (!response.ok) throw new Error('Sonex unavailable');
      const blob = await response.blob();
      if (id !== generation) return;
      audioUrl = URL.createObjectURL(blob);
      audio = new Audio(audioUrl);
      const current = audio;
      current.onended = () => {
        if (id !== generation) return;
        clearRemote();
        stop.disabled = true;
        status.textContent = '';
      };
      current.onerror = () => {
        if (id !== generation) return;
        clearRemote();
        status.textContent = 'Voz local do navegador.';
        speakLocally(text);
      };
      status.textContent = 'Voz Liz · Sonex';
      try { await current.play(); }
      catch {
        if (id !== generation) return;
        replay = document.createElement('button');
        replay.type = 'button';
        replay.textContent = 'Reproduzir voz Liz';
        replay.addEventListener('click', () => { current.play().then(() => { replay?.remove(); replay = null; }).catch(() => {}); });
        status.after(replay);
        status.textContent = 'Toque para reproduzir a voz Liz.';
      }
    } catch {
      if (id !== generation) return;
      clearRemote();
      status.textContent = 'Sonex indisponível. Usando a voz local.';
      speakLocally(text);
    }
  }

  function speakLocally(text) {
    if (!synth) return;
    utterance = null;
    clearTimeout(pauseTimer);
    synth.cancel();
    const chunks = narrationPhrases(text);
    const voices = synth.getVoices();
    const brazilian = voices.filter(v => /^pt[-_]br$/i.test(v.lang));
    const female = /francisca|maria|luciana|fernanda|thalita|let[ií]cia|female/i;
    const natural = /natural|neural|premium|enhanced/i;
    const voice = brazilian.find(v => female.test(v.name) && natural.test(v.name))
      || brazilian.find(v => natural.test(v.name))
      || brazilian.find(v => female.test(v.name)) || brazilian[0] || null;
    const play = index => {
      const current = new SpeechSynthesisUtterance(chunks[index].trim());
      current.lang = 'pt-BR';
      current.rate = .95;
      current.voice = voice;
      utterance = current;
      const finish = () => {
        if (current !== utterance) return;
        utterance = null;
        stop.disabled = true;
      };
      current.onend = () => {
        if (current !== utterance) return;
        if (index + 1 < chunks.length) {
          pauseTimer = setTimeout(() => { if (current === utterance) play(index + 1); }, 150);
        }
        else finish();
      };
      current.onerror = finish;
      stop.disabled = false;
      synth.speak(current);
    };
    play(0);
  }

  function answer(question) {
    const text = answerQuestion(question, readReport());
    output.textContent = text;
    speak(text);
  }

  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
    if (panel.hidden) {
      if (listening) recognition?.abort();
      stop.click();
    } else {
      (Recognition ? listen : input).focus();
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) return;
    if (listening) recognition?.abort();
    status.textContent = '';
    answer(question);
  });
  stop.addEventListener('click', () => {
    clearRemote();
    status.textContent = '';
    clearTimeout(pauseTimer);
    utterance = null;
    synth?.cancel();
    stop.disabled = true;
  });

  if (!Recognition) {
    listen.disabled = true;
    status.textContent = 'O reconhecimento de voz não está disponível neste navegador. Você pode digitar a pergunta.';
  } else {
    recognition = new Recognition();
    recognition.lang = 'pt-BR';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = event => {
      const question = event.results[0][0].transcript.trim();
      input.value = question;
      status.textContent = '';
      answer(question);
    };
    recognition.onend = () => {
      listening = false;
      listen.disabled = false;
      if (status.textContent === 'Ouvindo…') status.textContent = '';
    };
    recognition.onerror = event => {
      if (event.error === 'aborted') return;
      status.textContent = 'Não consegui ouvir a pergunta. Confira a permissão do microfone ou digite abaixo.';
    };
    listen.addEventListener('click', () => {
      stop.click();
      try {
        recognition.start();
        listening = true;
        listen.disabled = true;
        status.textContent = 'Ouvindo…';
      } catch {
        status.textContent = 'O microfone não pôde ser iniciado. Você pode digitar a pergunta.';
      }
    });
  }
  window.addEventListener('pagehide', () => {
    clearRemote();
    clearTimeout(pauseTimer);
    utterance = null;
    if (listening) recognition?.abort();
    synth?.cancel();
  });
}

if (typeof document !== 'undefined') mountVoice();
