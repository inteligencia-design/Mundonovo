import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { answerQuestion } from '../assets/js/portal-voice-data.mjs';
import { realtimeEvents } from '../assets/js/portal-voice-realtime.mjs';

const read = async file => JSON.parse(await readFile(new URL('../data/' + file, import.meta.url)));
const now = Date.parse('2026-12-18T15:00:00Z');

test('PTAX mantém a natureza de referência e resolve pergunta de continuação', async () => {
  const first = await answerQuestion('Qual foi a última PTAX?', null, read, now);
  assert.equal(first.topic, 'fx');
  assert.match(first.text, /reais por dólar.*taxa de referência/);
  assert.equal(first.sources[0].href, 'data/usd-brl.json');
  const next = await answerQuestion('E de quando é?', first.topic, read, now);
  assert.equal(next.text, first.text);
  const today = await answerQuestion('Qual é a PTAX de hoje?', null, read, now);
  assert.match(today.text, /outra data/);
});

test('FCPO inclui unidade, referência e vencimento', async () => {
  const result = await answerQuestion('Qual foi o ajuste da Bursa?', null, read, now);
  assert.match(result.text, /ringgits por tonelada.*vencimento em \d{2}\/\d{4}/);
  assert.equal(result.sources[0].href, 'data/cpo-history.json');
});

test('Radar usa manchetes, filtra por tópico e traz links dos respectivos veículos', async () => {
  const result = await answerQuestion('Notícias sobre óleo de palma', null, read, now);
  assert.match(result.text, /Manchetes selecionadas/);
  assert.equal(result.sources[0].href, 'data/market-news.json');
  assert.ok(result.sources.slice(1).every(source => source.href.startsWith('https://')));
  const visible = await answerQuestion('O que aconteceu aqui?', null, read, now, 'news');
  assert.equal(visible.topic, 'news');
  assert.equal(visible.sources[0].href, 'data/market-news.json');
});

test('ambiguidade, períodos fora do escopo e temas privados não disparam consultas', async () => {
  const noRead = () => assert.fail('Não deveria acessar a fonte');
  assert.match((await answerQuestion('PTAX ou FCPO?', null, noRead)).text, /primeiro/);
  assert.match((await answerQuestion('Dólar de 15/12', null, noRead)).text, /última referência/);
  assert.match((await answerQuestion('Contratos em dólar?', 'fx', noRead)).text, /corporativas/);
});

test('dado ausente ou vencido é sinalizado', async () => {
  assert.match((await answerQuestion('FCPO', null, () => ({}), now)).text, /indisponível/);
  assert.match((await answerQuestion('PTAX', null, read, now + 7 * 86400000)).text, /fora da janela/);
});

test('voz em tempo real cancela reprodução, ignora resultado antigo e consulta a nova fonte', async () => {
  const events = [];
  const answers = [];
  let release;
  const turns = realtimeEvents({
    send: value => events.push(value),
    consult: (question, topic) => question === 'PTAX lenta'
      ? new Promise(resolve => { release = resolve; })
      : answerQuestion(question, topic, read, now),
    onStatus() {},
    onQuestion() {},
    onAnswer: answer => answers.push(answer),
    onInterrupted() {},
  });
  const start = item_id => turns.handle({ type: 'input_audio_buffer.speech_started', item_id });
  const transcript = (item_id, text) => turns.handle({
    type: 'conversation.item.input_audio_transcription.completed', item_id, transcript: text,
  });
  await start('ptax');
  await transcript('ptax', 'Qual foi a PTAX?');
  await turns.handle({ type: 'response.created', response: { id: 'answer1', metadata: { portal_turn: 'ptax' } } });
  assert.equal(turns.isPlaying('answer1'), true);
  await start('next');
  assert.deepEqual(events.slice(-2).map(event => event.type), ['response.cancel', 'output_audio_buffer.clear']);
  assert.equal(turns.isPlaying('answer1'), false);
  const slow = transcript('next', 'PTAX lenta');
  await start('fcpo');
  await transcript('fcpo', 'Qual foi o FCPO?');
  release({ text: 'Resposta antiga', topic: 'fx', sources: [] });
  await slow;
  assert.deepEqual(answers.map(answer => answer.topic), ['fx', 'palm']);
  assert.equal(answers.at(-1).sources[0].href, 'data/cpo-history.json');
  assert.match(events.at(-1).response.instructions, /ringgits por tonelada/);
  await start('date');
  await transcript('date', 'Qual é a data?');
  assert.equal(answers.at(-1).topic, 'palm');
  turns.stop();
});
