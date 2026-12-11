import {isCnpj, readKey} from './fiscal.mjs';

const base = 'https://brasilapi.com.br/api/cnpj/v1/';
const cache = new Map();
const maxAge = 30 * 60 * 1000;

export async function getSupplier(value) {
  const cnpj = value.toUpperCase().replace(/[.\/\s-]/g, '');
  if (!isCnpj(cnpj)) throw new Error('Confira o CNPJ antes da consulta.');
  if (/[A-Z]/.test(cnpj)) {
    throw new Error('Consulta cadastral indisponível para CNPJ alfanumérico. Confira no documento.');
  }
  const previous = cache.get(cnpj);
  if (previous && previous.expires > Date.now()) return previous.result;
  let response;
  try {
    response = await fetch(base + cnpj, {
      method: 'GET', credentials: 'omit', redirect: 'error',
      referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error('Consulta cadastral indisponível. Confira a conexão ou preencha manualmente.');
  }
  if (response.status === 404) {
    cache.set(cnpj, {expires: Date.now() + maxAge, result: null});
    return null;
  }
  if (!response.ok) {
    throw new Error('A BrasilAPI está indisponível para esta consulta. Preencha manualmente.');
  }
  const result = await response.json();
  if (String(result.cnpj) !== cnpj) throw new Error('CNPJ divergente na resposta da BrasilAPI.');
  if (cache.size >= 80) cache.delete(cache.keys().next().value);
  cache.set(cnpj, {expires: Date.now() + maxAge, result});
  return result;
}

function exactMatch(text, expression) {
  const found = [...new Set([...text.matchAll(expression)].map(match => match[1]))];
  return found.length === 1 ? found[0] : '';
}

export async function readFiscalPdf(file, recognizeScannedPage) {
  const pdfjs = await import('./pdf-6.5.438.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker-6.5.438.min.mjs', import.meta.url).href;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    useSystemFonts: true,
    disableFontFace: true,
    enableXfa: false,
    useWasm: false,
  });
  let text = '';
  let confidence;
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 30) throw new Error('Selecione um PDF com até 30 páginas.');
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      text += '\n' + content.items.map(item => ('str' in item ? item.str : '') + (item.hasEOL ? '\n' : ' ')).join('');
      if (text.length > 250000) throw new Error('PDF com texto acima do limite de leitura.');
      page.cleanup();
    }
    if (!text.trim()) {
      const scanPages = Math.min(pdf.numPages, 3);
      const confidenceByPage = [];
      for (let number = 1; number <= scanPages; number++) {
        const page = await pdf.getPage(number);
        const original = page.getViewport({scale: 1});
        const viewport = page.getViewport({scale: Math.min(3, 2100 / Math.max(original.width, original.height))});
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({canvas, viewport}).promise;
        const result = await recognizeScannedPage(canvas, number, scanPages);
        confidenceByPage.push(result.confidence);
        if (result.confidence >= 65) text += '\\n' + result.text;
        page.cleanup();
      }
      confidence = Math.min(...confidenceByPage);
    }
  } finally {
    await task.destroy();
  }
  return {...readFiscalText(text), confidence};
}

export function readFiscalText(text) {
  const keys = [...new Set(
    [...text.matchAll(/(?<![A-Z0-9])(?:[A-Z0-9]{4}[ \t]*){11}(?![A-Z0-9])/gi)]
      .map(match => readKey(match[0])?.key).filter(Boolean),
  )];
  if (keys.length > 1) throw new Error('O documento contém mais de uma chave. Importe um documento por vez.');
  const value = exactMatch(text, /VALOR\s+TOTAL\s+(?:DA\s+NOTA|DO\s+DOCUMENTO|A\s+PAGAR)\s*[:\-]?\s*(?:R\$\s*)?([0-9.]+,[0-9]{2})(?![0-9])/gi);
  const date = exactMatch(text, /(?:DATA\s+DE\s+EMISS[ÃA]O|EMISS[ÃA]O)\s*[:\-]?\s*(\d{2}\/\d{2}\/\d{4})/gi);
  const dateParts = date.split('/');
  const issued = date ? dateParts.reverse().join('-') : '';
  const total = value.replace(/\./g, '').replace(',', '.');
  const candidate = exactMatch(text, /CNPJ(?:\s+DO\s+EMITENTE)?\s*[:\-]?\s*([A-Z0-9]{2}\.[A-Z0-9]{3}\.[A-Z0-9]{3}\/[A-Z0-9]{4}-\d{2}|[A-Z0-9]{12}\d{2})(?![A-Z0-9])/gi);
  const cnpj = candidate && isCnpj(candidate) ? candidate.replace(/[.\/-]/g, '').toUpperCase() : '';
  return {fiscal: keys.length ? readKey(keys[0]) : null, fields: {total, issued, cnpj}};
}

export function readReceiptText(text) {
  const data = readFiscalText(text);
  // Ignore accents in labels while keeping the original text for the supplier name.
  const labels = text.normalize('NFD').replace(/\p{M}/gu, '');
  const amount = exactMatch(labels,
    /(?:^|\n)[ \t]*(?:(?:VALOR[ \t]+)?TOTAL(?:[ \t]+(?:DA[ \t]+NOTA|DO[ \t]+DOCUMENTO|GERAL|A[ \t]+PAGAR))?|VALOR[ \t]+A[ \t]+PAGAR)[ \t:.-]*(?:R\$[ \t]*)?(?:\r?\n[ \t]*(?:R\$[ \t]*)?)?(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})(?![\d.,])/gi);
  const date = exactMatch(labels,
    /(?:^|\n)[ \t]*(?:DATA(?:[ \t]+(?:D[EA][ \t]+)?(?:EMISSAO|COMPRA|TRANSACAO))?|EMISSAO)[ \t:.-]*(?:\r?\n[ \t]*)?(\d{2}\/\d{2}\/\d{4})\b/gi);
  const issued = date ? date.split('/').reverse().join('-') : '';
  const candidateDate = data.fields.issued || issued;
  const parsed = new Date(candidateDate + 'T00:00:00Z');
  data.fields.issued = Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === candidateDate
    ? candidateDate : '';
  data.fields.total ||= amount.replace(/\./g, '').replace(',', '.');
  const supplier = exactMatch(text,
    /(?:^|\n)[ \t]*(?:ESTABELECIMENTO|RAZ[ÃA]O SOCIAL|FORNECEDOR|EMITENTE)[ \t]*:[ \t]*([^\r\n]{2,160})/gi).trim();
  const normalizedSupplier = supplier.normalize('NFD').replace(/\p{M}/gu, '');
  if (/\p{L}/u.test(supplier) && !/^(?:CNPJ|CPF|DATA|VALOR|ENDERECO)\b/i.test(normalizedSupplier)) {
    data.fields.supplier = supplier;
  }
  return data;
}
