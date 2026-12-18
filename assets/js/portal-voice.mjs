import { answerQuestion } from './portal-voice-data.mjs';
import { startRealtime } from './portal-voice-realtime.mjs';

const markup = `
  <header class="mn-voice-heading">
    <div><h2 id="mn-voice-title">Assistente de voz</h2><p>Piloto de mercado · PTAX, FCPO e Radar de Notícias</p></div>
    <button type="button" data-close>Fechar</button>
  </header>
  <div class="mn-voice-turns" role="log" aria-label="Conversa" tabindex="0"></div>
  <div class="mn-voice-examples" aria-label="Perguntas sugeridas">
    <button type="button">Qual foi a última PTAX?</button>
    <button type="button">Qual foi o ajuste do FCPO?</button>
    <button type="button">Notícias sobre óleo de palma</button>
  </div>
  <form class="mn-voice-form">
    <label for="mn-voice-question">Sua pergunta</label>
    <input id="mn-voice-question" maxlength="300" placeholder="Digite ou use o microfone" autocomplete="off">
    <button type="submit">Enviar</button>
    <button type="button" data-mic>Falar</button>
    <label class="mn-voice-audio"><input type="checkbox" data-speak> Ler respostas em voz alta</label>
    <small data-privacy>O reconhecimento de voz pode usar o serviço do navegador. Revise a transcrição antes de enviar.</small>
  </form>
  <button type="button" data-live hidden>Iniciar voz em tempo real</button>
  <audio data-live-audio hidden autoplay></audio>
  <p class="mn-voice-status" role="status"></p>`;

export function mountVoice(trigger, { mount = document.body, inline = false, negotiate } = {}) {
  const panel = document.createElement(inline ? 'section' : 'dialog');
  panel.className = 'mn-voice';
  panel.setAttribute('aria-labelledby', 'mn-voice-title');
  panel.innerHTML = markup;
  mount.append(panel);
  const form = panel.querySelector('form');
  const input = form.querySelector('input');
  const send = form.querySelector('[type=submit]');
  const mic = form.querySelector('[data-mic]');
  const speak = form.querySelector('[data-speak]');
  const close = panel.querySelector('[data-close]');
  const status = panel.querySelector('[role=status]');
  const log = panel.querySelector('[role=log]');
  const live = panel.querySelector('[data-live]');
  const audio = panel.querySelector('[data-live-audio]');
  const examples = [...panel.querySelectorAll('.mn-voice-examples button')];
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition;
  let pending;
  let utterance;
  let topic;
  let realtime;
  let realtimeTimer;
  const canDictate = !!Recognition && window.isSecureContext;

  if (!canDictate) {
    mic.disabled = true;
    panel.querySelector('[data-privacy]').textContent = 'Entrada por voz indisponível neste navegador ou endereço. Você pode digitar.';
  }
  live.hidden = !(negotiate && window.RTCPeerConnection && navigator.mediaDevices?.getUserMedia);
  speak.disabled = !('speechSynthesis' in window);
  close.hidden = inline;

  function stopSpeech() {
    if (utterance) window.speechSynthesis.cancel();
    utterance = undefined;
  }

  function addTurn(author, message, sources = []) {
    const turn = document.createElement('article');
    turn.dataset.author = author;
    const title = document.createElement('strong');
    title.textContent = author === 'portal' ? 'Mundo Novo' : 'Você';
    const content = document.createElement('p');
    content.textContent = message;
    turn.append(title, content);
    for (const { label, href } of sources) {
      if (!href) continue;
      let url;
      try { url = new URL(href, document.baseURI); } catch { continue; }
      if (!(url.protocol === 'https:' || (href.startsWith('data/') && url.origin === location.origin))) continue;
      const link = document.createElement('a');
      link.href = url.href;
      link.textContent = label;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      turn.append(link);
    }
    log.append(turn);
    while (log.childElementCount > 24) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  function consult(question, context, signal) {
    return answerQuestion(question, context, async file => {
      const response = await fetch(new URL('../../data/' + file, import.meta.url), {
        cache: 'no-cache', signal: AbortSignal.any([signal, AbortSignal.timeout(8000)])
      });
      if (!response.ok) throw Error('Feed indisponível');
      return response.json();
    });
  }

  function stopLive(message = '') {
    if (!realtime) return;
    realtime.abort();
    realtime = undefined;
    clearTimeout(realtimeTimer);
    live.textContent = 'Iniciar voz em tempo real';
    mic.disabled = !canDictate;
    status.textContent = message;
  }

  live.onclick = async () => {
    if (realtime) { stopLive('Conversa por voz encerrada.'); return; }
    recognition?.abort();
    stopSpeech();
    const session = new AbortController();
    realtime = session;
    mic.disabled = true;
    live.textContent = 'Encerrar voz em tempo real';
    status.textContent = 'Conectando o microfone à OpenAI…';
    realtimeTimer = setTimeout(() => stopLive('A sessão de voz terminou após cinco minutos.'), 300000);
    try {
      await startRealtime({
        audio, negotiate, signal: session.signal, consult,
        onStatus: message => { if (!session.signal.aborted) status.textContent = message; },
        onQuestion: text => addTurn('visitor', text),
        onAnswer: answer => addTurn('portal', answer.text, answer.sources),
        onDisconnect: () => stopLive('Conexão de voz interrompida. Você pode iniciar outra sessão.'),
      });
    } catch (error) {
      if (!session.signal.aborted) stopLive(error.name === 'NotAllowedError'
        ? 'Autorize o microfone no navegador para conversar por voz.'
        : 'Não foi possível iniciar a voz em tempo real. Use o texto ou tente novamente.');
    }
  };

  async function ask(question) {
    if (!question.trim() || pending) return;
    stopLive();
    recognition?.abort();
    stopSpeech();
    input.value = '';
    const request = new AbortController();
    pending = request;
    send.disabled = true;
    status.textContent = 'Consultando o portal…';
    addTurn('visitor', question);
    try {
      const answer = await consult(question, topic, request.signal);
      if (request.signal.aborted) return;
      topic = answer.topic ?? topic;
      addTurn('portal', answer.text, answer.sources);
      status.textContent = '';
      if (speak.checked) {
        utterance = new SpeechSynthesisUtterance(answer.text);
        utterance.lang = 'pt-BR';
        window.speechSynthesis.speak(utterance);
      }
    } catch {
      if (!request.signal.aborted) {
        addTurn('portal', 'A fonte está temporariamente indisponível. Tente consultar novamente.');
        status.textContent = '';
      }
    } finally {
      if (pending === request) {
        pending = undefined;
        send.disabled = false;
      }
    }
  }

  function reset() {
    stopLive();
    const active = recognition;
    recognition = undefined;
    active?.abort();
    mic.textContent = 'Falar';
    pending?.abort();
    pending = undefined;
    send.disabled = false;
    stopSpeech();
    topic = undefined;
    input.value = '';
    status.textContent = '';
    log.replaceChildren();
  }

  form.addEventListener('submit', event => { event.preventDefault(); void ask(input.value.trim()); });
  for (const example of examples) example.onclick = () => void ask(example.textContent);
  speak.onchange = () => { if (!speak.checked) stopSpeech(); };
  mic.onclick = () => {
    if (recognition) { recognition.stop(); return; }
    stopSpeech();
    const session = new Recognition();
    recognition = session;
    session.lang = 'pt-BR';
    session.onstart = () => {
      if (recognition !== session) return;
      mic.textContent = 'Parar';
      status.textContent = 'Ouvindo…';
    };
    session.onresult = event => {
      if (recognition !== session) return;
      input.value = event.results[0][0].transcript.slice(0, 300);
      input.focus();
      status.textContent = 'Confira a pergunta e envie quando estiver pronta.';
    };
    session.onerror = event => {
      if (recognition === session && event.error !== 'aborted') {
        status.textContent = 'O navegador não conseguiu reconhecer a fala. Tente novamente ou digite.';
      }
    };
    session.onend = () => {
      if (recognition !== session) return;
      recognition = undefined;
      mic.textContent = 'Falar';
      if (status.textContent === 'Ouvindo…') status.textContent = '';
    };
    try { session.start(); } catch { recognition = undefined; status.textContent = 'Não foi possível iniciar o microfone.'; }
  };

  if (!inline) {
    trigger.onclick = () => { panel.showModal(); input.focus(); };
    close.onclick = () => panel.close();
    panel.addEventListener('close', () => { reset(); trigger.focus(); });
  }
  window.addEventListener('pagehide', reset);
  return reset;
}
