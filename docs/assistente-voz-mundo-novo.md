# Assistente de voz do Portal Mundo Novo

## Decisão

O assistente deve falar em português brasileiro, manter o assunto ao longo de uma conversa e consultar o portal a cada pergunta factual. O usuário deve poder conferir os links na tela enquanto ouve a resposta. Números precisam vir acompanhados das unidades, datas de referência e, quando aplicável, do vencimento do contrato.

O piloto usa a Web Speech API para ditado e leitura em navegadores compatíveis, com revisão da transcrição antes do envio. O modo em tempo real da Central usa OpenAI Realtime por WebRTC. O servidor valida a sessão do portal antes de negociar a conexão. Cada transcrição é encaminhada ao mesmo fluxo de consulta por assunto, que usa três fontes já publicadas. Uma nova fala cancela a reprodução e descarta consultas pendentes do turno anterior. A ampliação para perguntas abertas e documentos protegidos segue o desenho abaixo.

## O que os anexos acrescentaram

| Material | Leitura aplicada ao portal |
| --- | --- |
| *AI Agents & Workflows*, pp. 27–28, seções 04 e 06 | O texto separa automações, fluxos predefinidos com modelos e agentes que decidem o próprio fluxo. Leitura de cotações é uma operação previsível. Um adaptador por fonte reduz variação e permite testar as regras. Na versão em tempo real, um único assistente pode selecionar ferramentas de consulta, com execução controlada pelo backend. Fluxos de escrita, caso solicitados no futuro, exigem desenho próprio de confirmação humana. |
| *AI Engineering*, capítulo 1, páginas 24–29 do PDF | O capítulo distingue adaptação do modelo, contexto e avaliação da aplicação. A cotação mais recente é uma propriedade do dado disponível no momento da pergunta. O modelo pode receber esse dado via ferramenta de consulta. A avaliação mede o resultado na tarefa, inclusive data, unidade, suporte pela fonte e percepção do tempo de resposta. |
| *Excerpts from Chapter 1*, páginas 4–11 do PDF | O resumo introduz autossupervisão, multimodalidade, instruções e ajuste fino. É uma referência conceitual complementar ao capítulo. O primeiro piloto usa a fala como interface e preserva a separação entre o conteúdo consultado e o comportamento do sistema. |
| *Designing Visual Interfaces*, pp. 57–58 e 93–97 da edição impressa | O contraste define a ordem de leitura, e a proximidade ajuda a reconhecer controles e informações relacionados. O diálogo agrupa conversa, sugestões e entrada. O botão Enviar tem a maior ênfase. Os estados de escuta e consulta têm rótulos textuais, e as fontes aparecem junto da resposta correspondente. A leitura desse livro digitalizado foi seletiva. |
| *AI Engineer Roadmap 2024*, semanas 9–11 e 31–32 | Git e SQL dão base para testar alterações e consultar dados estruturados. Recuperação, embeddings e bancos vetoriais tornam-se relevantes para conteúdo textual. O roteiro cita LangChain como opção didática. Os adaptadores pequenos do piloto já resolvem as consultas numéricas sem introduzir o framework. |

## Dados e comportamento do piloto

| Assunto | Arquivo do portal | Evidência exibida |
| --- | --- | --- |
| PTAX | `data/usd-brl.json` | PTAX de venda, reais por dólar, data de referência e fonte do Banco Central |
| FCPO | `data/cpo-history.json` | Ajuste oficial, ringgits por tonelada, data e vencimento do contrato selecionado no feed |
| Notícias | `data/market-news.json` | Até duas manchetes, datas, veículos e links. A manchete identifica o relato jornalístico. |

As janelas esperadas seguem o catálogo do Cérebro Mundo Novo. Quando a pessoa pede um dado de hoje ou de ontem e a fonte traz outra data, o piloto sinaliza a diferença. Perguntas de continuação como “E de quando é?” usam o último assunto reconhecido. Ao fechar a conversa, o histórico e o contexto são descartados. O microfone começa por ação explícita. Em alguns navegadores, a transcrição usa o serviço do próprio navegador. [Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API)

O botão é carregado na página externa da Central, depois da resposta autenticada da home. Isso evita depender de permissão de microfone dentro do iframe. A prévia independente usa apenas os mesmos feeds de mercado publicados. O piloto aceita um conjunto limitado de perguntas e mostra texto quando os recursos de áudio do navegador estão indisponíveis.

## Arquitetura para conversa em tempo real

1. **Sessão.** O servidor valida a sessão existente do portal e cria uma sessão de voz temporária associada ao usuário. O navegador troca áudio via WebRTC. Uma conexão de controle no servidor recebe pedidos de ferramenta e respostas, com um único responsável pela execução de cada chamada. As credenciais de serviço ficam no servidor. [Controle da sessão no servidor](https://developers.openai.com/api/docs/guides/voice-server-controls?api=realtime)
2. **Dados estruturados.** Cada ferramenta recebe parâmetros limitados, como ativo, data e período. Ela consulta a fonte do módulo e devolve um resultado com valor, unidade, referência, título, link e estado de atualização. O servidor valida as permissões antes de cada consulta. O cliente recebe links vindos de fontes verificadas pela aplicação.
3. **Documentos.** Começar com um conjunto pequeno de documentos aprovados. Indexar trechos com identificador, seção, versão, data de vigência e regra de acesso. Filtrar pela autorização do usuário antes de recuperar trechos. Comparar a busca atual do portal a uma busca híbrida antes de acrescentar um índice semântico. Documentos revogados ou substituídos saem da recuperação da versão vigente.
4. **Resposta.** O assistente consulta a fonte para perguntas factuais e cita a evidência. Conteúdo recuperado entra como dado. As permissões e regras de execução vêm do servidor. Se houver ambiguidade, ele pede um esclarecimento. Se fontes divergem, apresenta datas e diferenças verificáveis. Se faltar evidência, informa a lacuna.
5. **Interrupção e falhas.** Ao detectar nova fala durante uma resposta, cancelar o áudio anterior e descartar resultados pendentes do turno cancelado. Identificar turnos e chamadas para impedir que respostas tardias sobrescrevam o assunto. Em caso de interrupção da rede, informar a desconexão e permitir nova sessão iniciada pelo usuário. Desativar a captura ao encerrar.
6. **Telemetria e custos.** Medir tempo até o primeiro áudio, duração, tipo de consulta, presença de fonte, falhas e uso por sessão. Definir limites de duração e concorrência antes da homologação. Tratar retenção de áudio, transcrições, acesso aos registros e vínculo com identidade como decisões de implantação. Começar com métricas operacionais sem conteúdo de conversas.

### Ordem de cobertura

| Etapa | Superfície | Critério de avanço |
| --- | --- | --- |
| Piloto local | PTAX, FCPO e Radar | Respostas e links corretos, dado vencido reconhecido, uso por teclado e microfone validado nos navegadores da equipe |
| Voz em homologação | As mesmas fontes | Sessão WebRTC, interrupção, continuação, custo medido e revisão humana em português brasileiro |
| Mais módulos de leitura | Comex, logística e demais dados operacionais | Adaptador por fonte, cobertura de datas e regras de acesso testadas |
| Conteúdo corporativo | Contratos, clientes, invoices e despesas | Regras por módulo e registro, teste de acesso negado, revisão de dados e trilha de auditoria aprovados |

## Roteiro de avaliação

Use perguntas reais e congele respostas esperadas com uma versão datada do feed. Para números, compare valor, unidade, data e fonte separadamente. Para texto livre, peça a um avaliador que confirme se cada afirmação importante aparece na evidência. Avalie recuperação e resposta falada em separado para localizar falhas.

| Pergunta ou condição | Resultado esperado |
| --- | --- |
| “Qual foi a última PTAX?” | Valor e data do feed, com a distinção de taxa de referência |
| “E de quando é?” após a PTAX | Data da PTAX, sem mudança de assunto |
| “Qual foi o ajuste do FCPO e o vencimento?” | Ajuste, data, unidade e mês do contrato selecionado |
| “Notícias de óleo de palma” | Manchetes relacionadas, veículos e links |
| “Qual a PTAX de hoje?” com feed anterior | Explicita a data disponível e a diferença |
| Interromper a resposta e perguntar pelo outro ativo | Na versão em tempo real, o áudio anterior cessa e a nova resposta usa a nova fonte |
| Falha de rede ou permissão de microfone negada | Mensagem clara, entrada por texto e recuperação com nova tentativa |
| Credencial sem acesso a um registro | Na versão corporativa, nenhum título, trecho, valor ou link do registro é exposto |
| Sessão encerrada enquanto uma consulta está em andamento | A consulta tardia deixa de atualizar a conversa |

Para a homologação, alvos iniciais propostos são 100% de valor, unidade, data e fonte corretos no conjunto controlado de cotações, zero acesso indevido nos cenários de permissão e p95 de até 3 segundos do fim da pergunta até o início de uma resposta útil nas consultas usuais. São metas propostas, sem medições de produção.

## Como verificar o piloto

Sirva a pasta deste checkout em HTTP local. Com Python instalado, use `python -m http.server 8000 --bind 127.0.0.1` e abra [a prévia local](http://127.0.0.1:8000/voz-piloto.html). O primeiro teste pode ser pelo botão “Qual foi a última PTAX?”. Para a home autenticada, use o ambiente de homologação em que o backend do portal está disponível.

Os testes executam com `node --test tests/portal-voice.test.mjs tests/cerebro.test.mjs`. Na Central autenticada, abra **Conversar por voz**, selecione **Iniciar voz em tempo real** e permita o microfone. Pergunte pela PTAX e, durante o áudio, pergunte pelo ajuste do FCPO. A primeira reprodução deve parar e o segundo resultado deve exibir a fonte da Bursa. Em seguida, pergunte “Qual é a data?” para verificar a continuidade.

A função `mn-portal-voice` usa `OPENAI_API_KEY` no Supabase e aceita sessões validadas pelo backend existente do portal. O modo de voz envia o áudio do microfone à OpenAI enquanto a sessão estiver ativa. O piloto limita o uso contínuo a cinco minutos na interface e oferece encerramento manual.
