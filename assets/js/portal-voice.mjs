import { answerQuestion } from './portal-voice-data.mjs?v=voz-boletins-20261221';
import { startRealtime } from './portal-voice-realtime.mjs';

const markup = `
  <header class="mn-voice-heading">
    <div><h2 id="mn-voice-title">Assistente de voz</h2><p data-page-context>Mercado Futuro e Radar de Notícias</p></div>
    <button type="button" data-close>Fechar</button>
  </header>
  <button type="button" data-live hidden>Iniciar conversa</button>
  <p class="mn-voice-status" role="status"></p>
  <audio data-live-audio hidden autoplay></audio>
  <div class="mn-voice-turns" role="log" aria-label="Conversa" tabindex="0"></div>
  <details class="mn-voice-text" open>
  <summary>Enviar por texto</summary>
  <div class="mn-voice-examples" aria-label="Perguntas sugeridas">
    <button type="button">Boletim diário</button>
    <button type="button">Boletim semanal</button>
    <button type="button">Qual é a projeção do dólar para 90 dias?</button>
    <button type="button">Notícias sobre óleo de palma</button>
  </div>
  <form class="mn-voice-form">
    <label for="mn-voice-question">Sua pergunta</label>
    <input id="mn-voice-question" maxlength="300" placeholder="Digite ou use o microfone" autocomplete="off">
    <button type="submit">Enviar</button>
    <button type="button" data-mic>Falar</button>
    <label class="mn-voice-audio"><input type="checkbox" data-speak> Ler respostas em voz alta</label>
    <label class="mn-voice-audio" data-voice-settings hidden>Voz da leitura
      <select data-voice aria-label="Voz da leitura"><option value="">Automática</option></select>
    </label>
    <small data-privacy>O reconhecimento da fala pode usar o serviço do navegador.</small>
  </form>
  </details>`;

export function mountVoice(trigger, { mount = document.body, inline = false, negotiate, page } = {}) {
  const panel = document.createElement('section');
  panel.className = 'mn-voice';
  panel.hidden = !inline;
  panel.classList.toggle('mn-voice-docked', !inline);
  panel.setAttribute('aria-labelledby', 'mn-voice-title');
  panel.innerHTML = markup;
  mount.append(panel);
  const form = panel.querySelector('form');
  const input = form.querySelector('input');
  const send = form.querySelector('[type=submit]');
  const mic = form.querySelector('[data-mic]');
  const speak = form.querySelector('[data-speak]');
  const voiceSettings = form.querySelector('[data-voice-settings]');
  const voiceSelect = form.querySelector('[data-voice]');
  const close = panel.querySelector('[data-close]');
  const status = panel.querySelector('[role=status]');
  const log = panel.querySelector('[role=log]');
  const live = panel.querySelector('[data-live]');
  const audio = panel.querySelector('[data-live-audio]');
  const textOptions = panel.querySelector('details');
  const examples = [...panel.querySelectorAll('.mn-voice-examples button')];
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition;
  let pending;
  let utterance;
  let speechTurn=0;
  let speechTimer;
  let voices=[];
  let topic;
  let realtime;
  let realtimeTimer;
  const canDictate = !!Recognition && window.isSecureContext;
  const pageNames = { home: 'Central', quotes: 'Cotações', news: 'Radar de Notícias' };
  if (pageNames[page]) panel.querySelector('[data-page-context]').textContent = pageNames[page] + ' · Mercado Futuro e notícias';

  if (!canDictate) {
    mic.disabled = true;
    panel.querySelector('[data-privacy]').textContent = 'Entrada por voz indisponível neste navegador ou endereço. Você pode digitar.';
  }
  live.hidden = !(negotiate && window.RTCPeerConnection && navigator.mediaDevices?.getUserMedia);
  if (!live.hidden) {
    textOptions.open = false;
    status.textContent = 'Use o microfone para conversar. O áudio é processado pela OpenAI.';
  }
  speak.disabled = !('speechSynthesis' in window);
  speak.checked = !speak.disabled;
  close.hidden = inline;

  const synth=window.speechSynthesis;
  const voiceRank=voice=>{
    const language=voice.lang.replace('_','-').toLowerCase();
    return (language==='pt-br'?100:0)+(/natural|neural|premium|enhanced|compact plus/i.test(voice.name)?20:0)+(voice.default?1:0);
  };
  function loadVoices(){
    const previous=voiceSelect.value;
    voices=(synth?.getVoices()||[]).filter(v=>/^pt(?:[-_]|$)/i.test(v.lang))
      .sort((a,b)=>voiceRank(b)-voiceRank(a));
    voiceSelect.replaceChildren(new Option('Automática', ''),...voices.map(v=>new Option(v.name+' · '+v.lang,v.voiceURI)));
    if(voices.some(v=>v.voiceURI===previous))voiceSelect.value=previous;
    voiceSettings.hidden=voices.length===0;
  }
  if(synth){
    loadVoices();
    synth.addEventListener?.('voiceschanged',loadVoices);
  }
  voiceSelect.onchange=()=>stopSpeech();

  function stopSpeech() {
    speechTurn++;
    clearTimeout(speechTimer);
    if(utterance)synth?.cancel();
    utterance=undefined;
  }

  function narrate(message) {
    if(!speak.checked||!synth||!window.SpeechSynthesisUtterance)return;
    const sections=message.split(/\n+/).map(part=>part.trim()).filter(Boolean);
    const turn=++speechTurn;
    let index=0;
    const advance=()=>{
      if(turn!==speechTurn||index>=sections.length)return;
      const line=new SpeechSynthesisUtterance(sections[index++]);
      const voice=voices.find(v=>v.voiceURI===voiceSelect.value)||voices[0];
      line.lang=voice?.lang||'pt-BR';
      if(voice)line.voice=voice;
      line.rate=.94;
      line.onend=()=>{
        if(turn!==speechTurn)return;
        utterance=undefined;
        if(index<sections.length)speechTimer=setTimeout(advance,230);
      };
      line.onerror=()=>{if(turn===speechTurn)utterance=undefined;};
      utterance=line;
      synth.speak(line);
    };
    advance();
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
      const load = async url => {
        const response = await fetch(url, { cache:'no-cache', signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]) });
        if(!response.ok)throw Error('Feed indisponível');
        return response.json();
      };
      const local = new URL('../../data/' + file, import.meta.url);
      if(file!=='mercado-futuro.json')return load(local);
      const mirror = 'https://raw.githubusercontent.com/inteligencia-design/Mundonovo/main/data/mercado-futuro.json';
      const candidates = (await Promise.allSettled([load(local),load(mirror)]))
        .map(r=>r.value).filter(v=>v?.assets?.length&&Number.isFinite(Date.parse(v.generated_at)));
      const current=candidates.sort((a,b)=>Date.parse(b.generated_at)-Date.parse(a.generated_at))[0];
      if(!current)throw Error('Feed indisponível');
      return current;
    }, Date.now(), page);
  }

  function stopLive(message = '') {
    if (!realtime) return;
    realtime.abort();
    realtime = undefined;
    clearTimeout(realtimeTimer);
    live.textContent = 'Iniciar conversa';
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
    live.textContent = 'Encerrar conversa';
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
        : error.status === 401 ? 'A sessão de voz foi recusada. Entre novamente na Central e tente de novo.'
        : error.status === 429 ? 'O serviço de voz está ocupado. Tente novamente em instantes.'
        : 'O serviço de voz não conectou. Tente novamente ou use a entrada por texto.');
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
      narrate(answer.text);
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
    status.textContent = live.hidden ? '' : 'Use o microfone para conversar. O áudio é processado pela OpenAI.';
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
      const transcript=event.results[0][0].transcript.slice(0, 300);
      if (transcript.trim()) void ask(transcript);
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
    trigger.setAttribute('aria-expanded', 'false');
    trigger.onclick = () => {
      panel.hidden = false;
      trigger.hidden = true;
      trigger.setAttribute('aria-expanded', 'true');
      (live.hidden ? close : live).focus();
    };
    close.onclick = () => {
      reset();
      panel.hidden = true;
      trigger.hidden = false;
      trigger.setAttribute('aria-expanded', 'false');
      trigger.focus();
    };
    panel.addEventListener('keydown', event => { if (event.key === 'Escape') close.click(); });
  }
  window.addEventListener('pagehide', reset);
  return reset;
}
