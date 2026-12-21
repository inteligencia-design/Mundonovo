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

  function speak(text) {
    if (!synth) return;
    utterance = null;
    synth.cancel();
    const chunks = text.match(/.{1,155}(?:\s|$)|\S+/g) || [text];
    const voices = synth.getVoices();
    const voice = voices.find(v => /^pt-br$/i.test(v.lang) && /francisca|maria|luciana|fernanda/i.test(v.name))
      || voices.find(v => /^pt-br$/i.test(v.lang)) || null;
    const play = index => {
      const current = new SpeechSynthesisUtterance(chunks[index].trim());
      current.lang = 'pt-BR';
      current.voice = voice;
      utterance = current;
      const finish = () => {
        if (current !== utterance) return;
        utterance = null;
        stop.disabled = true;
      };
      current.onend = () => {
        if (current !== utterance) return;
        if (index + 1 < chunks.length) play(index + 1);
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
    if (listening) recognition?.abort();
    synth?.cancel();
  });
}

if (typeof document !== 'undefined') mountVoice();
