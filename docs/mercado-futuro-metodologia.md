# Mercado Futuro · Mundo Novo

## 1. Fundamentação científica

Previsões de preços são estimativas condicionais ao histórico disponível. Choques de oferta, câmbio e política podem alterar o regime. A primeira versão usa modelos univariados simples e compara seus erros com a repetição da última observação. Não constitui recomendação comercial.

O corte é a data da geração no horário de Brasília. O motor estima valores nos horizontes de 30, 60, 90 e 120 dias corridos a partir desse corte. Para o teste histórico, procura a primeira observação posterior ao horizonte, dentro de uma tolerância de 7 dias para séries diárias, 10 para semanais e 35 para mensais. Os horizontes não têm necessariamente o mesmo número de observações.

Modelos disponíveis

- Referência ingênua usa o último valor observado.
- Média móvel usa as últimas 20 observações, ou 3 para dados mensais.
- Deriva extrapola a inclinação média dos logaritmos das últimas 20 diferenças, ou 6 nas séries mensais. A extrapolação é limitada para reduzir valores extremos.
- Referência sazonal mensal procura o mesmo mês do ano anterior.

Em até 400 origens temporais recentes, o motor compara o erro absoluto médio. Só troca a referência ingênua se a redução do MAE superar 5%. Essa regra é operacional e precisa de revisão empírica. São necessárias 20 origens válidas para exibir uma projeção. Séries antigas demais são sinalizadas sem previsão.

As faixas usam os quantis 10% e 90% dos erros logarítmicos retrospectivos do método escolhido. São faixas empíricas, sem garantia de cobertura futura. A seleção e a calibração usam as mesmas origens, portanto a cobertura calculada pode ser otimista. Valores não positivos são excluídos da modelagem logarítmica, o que limita especialmente a análise de episódios extremos do petróleo.

## 2. Biblioteca de conhecimento

Foram extraídos os textos disponíveis dos sete PDFs enviados e consultadas suas estruturas e seções relevantes. A revisão conceitual foi dirigida aos temas abaixo, sem alegar leitura integral de cada página. Páginas indicadas são páginas do arquivo PDF, que podem diferir da numeração impressa.

| Obra | Conceitos e localização | Aplicação, limites e implementação |
|---|---|---|
| Hyndman e Athanasopoulos, *Previsão: Princípios e Prática*, 3ª ed. | Intervalos, pp. 97–103, validação temporal, pp. 116–118, suavização sazonal, p. 199 | Referências e validação por origem para todas as séries. ETS é candidato futuro. Intervalos dependem da estabilidade dos erros. |
| Helyette Geman, *Commodities and Commodity Derivatives* | Preço à vista, futuros e rendimento de conveniência, pp. 11–12 | Distinguir spot, futuros e custo de carregamento. O PDF contém 47 páginas e não disponibiliza o livro integral. Curvas por vencimento exigem dados próprios. |
| *Oil Palm* | Política e uso da terra, p. 25, sustentabilidade, p. 65 | Contexto da palma na Malásia. Relatório contextual, sem modelo quantitativo de preços. |
| Pereira, Angelocci e Sentelhas, *Agrometeorologia* (2002) | Evapotranspiração, pp. 63, 69 e 94–104, balanço hídrico, p. 121 | Relacionar água e estágio da cultura à produtividade. OCR pode conter erros. Aplicação futura exige dados meteorológicos e calibração regional. |
| *Manual de Econometría*, VIU | Regressão e hipóteses dos erros, pp. 18 e 30 | Diagnosticar autocorrelação e heterocedasticidade antes de interpretar coeficientes. Regressões futuras exigem validação temporal. |
| *Time Series Forecasting in Python*, guia Analytics Vidhya | Estacionariedade, p. 9, ARIMA, p. 23 | Testes e modelos candidatos para preços. Testes de estacionariedade não garantem capacidade preditiva. |
| *11 Classical Time Series Forecasting Methods in Python*, cheat sheet | SARIMAX e VAR, p. 7, Holt-Winters, p. 10 | Referência prática para protótipos. Validar especificação e disponibilidade futura das variáveis externas. |

As fórmulas básicas são previsão ingênua igual ao último preço, média aritmética das observações recentes e deriva sobre log(preço). MAE é a média de |realizado − previsto|. RMSE é a raiz da média dos erros ao quadrado. MASE divide o erro absoluto pela média das diferenças absolutas recentes de um passo. Viés é a média de previsto menos realizado. Acurácia direcional compara o sentido das variações.

## 3. Catálogo de fontes

| Fonte | Dados e frequência | Situação e limites |
|---|---|---|
| [BCB PTAX](https://www.bcb.gov.br/estabilidadefinanceira/historicocotacoes) | USD/BRL, dias úteis | Consulta pública automática configurada. Falhou no teste local. Taxa de venda não equivale ao câmbio executado. |
| [FRED Brent](https://fred.stlouisfed.org/series/DCOILBRENTEU) e [WTI](https://fred.stlouisfed.org/series/DCOILWTICO) | Spot EIA, diário | Consulta pública configurada. Falhou no teste local. Conferir condições de uso e atrasos. |
| [Bank Negara Malaysia](https://www.bnm.gov.my/) | USD/MYR, referência diária | Histórico existente no portal. A rotina nova não atualiza diretamente essa fonte. |
| [Bursa Malaysia](https://www.bursamalaysia.com/) | FCPO, contratos futuros em MYR/t | Histórico existente. Validar vencimento, rolagem e licença antes de ampliar a coleta. |
| [DERAL/SEAB-PR](https://www.agricultura.pr.gov.br/) | Soja regional, histórico Maringá | Série local agregada mensalmente. Frequência e defasagem dependem da fonte original. |
| [USDA AMS](https://www.ams.usda.gov/market-news) | Soja e óleo de soja, relatórios | Séries locais reutilizadas. Tipo de cotação da soja precisa de confirmação antes de projetar. Óleo de soja usa data de publicação. |
| [CONAB](https://www.conab.gov.br/) e [USDA PSD](https://apps.fas.usda.gov/psdonline/) | Safras, oferta e demanda | Fontes propostas para integração posterior. Preservar a edição de cada levantamento. |
| [MPOB](https://bepi.mpob.gov.my/) | Palma, produção, estoques, exportações | Estatísticas mensais propostas. Confirmar acesso e licença de cada tabela. |
| [INMET](https://portal.inmet.gov.br/), [NASA POWER](https://power.larc.nasa.gov/), [NOAA](https://www.noaa.gov/), [Copernicus](https://climate.copernicus.eu/) | Clima observado e sazonal | Integração proposta. Resolução espacial e calendário precisam ser registrados. |
| [Comex Stat](https://comexstat.mdic.gov.br/), [OMC](https://www.wto.org/), [EIA](https://www.eia.gov/), [OPEP](https://www.opec.org/) | Comércio, energia e políticas | Fontes propostas. Respeitar termos de uso e disponibilidade de publicações. |

## 4. Dicionário de variáveis

| Mercado | Alvo atual | Variáveis candidatas |
|---|---|---|
| Câmbio | USD/BRL em BRL/USD e USD/MYR em MYR/USD | Selic, juros americanos, inflação, DXY, fluxo de capitais, balança comercial |
| Palma | FCPO em MYR/t | Produção e estoques MPOB, exportações, chuva, idade dos plantios, óleo de soja, petróleo, políticas de biodiesel |
| Soja | Maringá em BRL/saca de 60 kg; cotação USDA pendente de revisão | Área, produtividade, estoques, exportações, câmbio, prêmio e clima |
| Óleo de soja | Referência USDA em centavos de USD/lb | Esmagamento, demanda de biodiesel, palma e petróleo |
| Petróleo | Brent e WTI spot em USD/barril | Estoques, produção, capacidade de refino, demanda, sanções e fretes |

Registrar para cada variável fonte, unidade, data de referência, publicação, coleta, revisão, frequência e qualidade. Preços físicos, futuros, FOB, CIF e custos nacionalizados são grandezas distintas. Conversões exigem câmbio, unidade, frete e tributos explicitados.

## 5. Matriz de hipóteses

| Relação | Hipótese a testar | Defasagem candidata |
|---|---|---|
| Câmbio e preço importado | Depreciação do real pode elevar custo em BRL | Imediata e conforme prazo contratual |
| Estoques de palma e FCPO | Estoques maiores podem pressionar preços | Divulgação mensal e meses seguintes |
| Chuva e produtividade | Déficit em fases críticas pode reduzir rendimento | Semanas a meses, por cultura |
| Óleo de soja e palma | Substituição pode transmitir movimentos de preço | Dias a semanas |
| Petróleo e óleos vegetais | Incentivos de biodiesel podem modificar a relação | Semanas a meses |
| Tarifas e comércio | Restrições podem redirecionar fluxos | Conforme vigência e logística |

Testar retornos e variações estacionárias, correlações móveis e defasagens em janelas de treino. Controlar sazonalidade e múltiplos testes. Correlação isolada não identifica causalidade. A matriz é um plano de pesquisa e não contém resultados estimados.

## 6. Clima e agricultura

O radar atual consulta a API NASA POWER para oito pontos agrícolas representativos. A chuva e a temperatura dos últimos 30 dias são comparadas à climatologia mensal de 1991–2020, ponderada pelos dias disponíveis. A anomalia de chuva é a diferença percentual em relação à média esperada. A umidade relativa do solo é o índice GWETROOT, não um volume de água medido em campo. Os pontos de grade não representam médias estaduais ou nacionais.

A coleta diária conserva a última observação em caso de falha e sinaliza o cache. Previsões sazonais, balanço hídrico por cultura e efeitos de produtividade ainda exigem integração e validação.

Proposta para integração futura

1. Georreferenciar regiões produtoras com área e calendário da cultura, distinguindo palma perene e soja anual.
2. Agregar precipitação, temperatura, radiação e umidade do solo por região e estágio. Comparar com normal climatológica identificada e registrar cobertura espacial.
3. Estimar evapotranspiração de referência por método documentado, como FAO Penman–Monteith, com dados suficientes. Balanço hídrico simplificado usa armazenamento anterior mais chuva efetiva menos evapotranspiração e perdas, limitado à capacidade do solo.
4. Testar efeitos defasados sobre produtividade com séries históricas e validação por safra. Utilizar previsões sazonais probabilísticas para horizontes longos. Não apresentar clima diário de 90 dias como previsão confiável.
5. Manter safras anuais na frequência original. Estimativas mensais só podem ser exibidas como estimativas identificadas.

## 7. Geopolítica e notícias

Registrar identificador do evento, país, mercado, instituição, publicação, ocorrência, vigência, estágio regulatório, fonte, mecanismo de transmissão e direção potencial. Agrupar notícias sobre o mesmo evento por entidade, tema e data. Priorizar documentos oficiais, guardar evidências e revisar eventos ambíguos. Um classificador de texto pode sugerir categorias, com revisão humana. Intensidade e probabilidade não devem ser inventadas. O radar ainda não está automatizado.

## 8. Inteligência geográfica

Associar locais confirmados a município, UF ou coordenadas verificadas e nível de precisão. Mapear clientes, fornecedores, produção, portos e rotas com acesso autorizado. Calcular distâncias geodésicas como aproximação, e usar rotas verificadas para fretes. Cruzamentos com contratos e carteira exigem autorização e controles de acesso. Evitar inferir capacidade ou relacionamento comercial a partir da localização.

## 9. Arquitetura

O script scripts/mercado_futuro.py lê históricos locais e pode consultar BCB e FRED. Normaliza datas, verifica validade, gera projeções e grava data/mercado-futuro.json. A interface lê o arquivo e exibe fonte, corte, histórico, projeções e alertas. O fluxo GitHub Actions está configurado para 09h15 UTC, equivalente a 06h15 em Brasília. A execução agendada depende de o fluxo estar publicado na branch padrão e das permissões de escrita do repositório.

Falhas de coleta preservam a última série disponível e ficam sinalizadas. Dados antigos demais não geram previsão. O histórico local das demais fontes depende dos coletores existentes. Não há contratação de serviços pagos.

ETS, ARIMA/SARIMA, SARIMAX, VAR/VECM, GARCH, árvores e combinações são candidatos posteriores. Exigem testes comparáveis e, para variáveis externas, cenários futuros disponíveis no momento da previsão. Simulações de Monte Carlo e cenários condicionais ainda não foram implementados.

## 10. Plano de validação

Separar treino, seleção, calibração e teste final por tempo. Guardar previsões imutáveis com corte, versão e dados conhecidos na origem. Medir MAE, RMSE, MASE, viés, acurácia direcional, cobertura e WAPE quando o denominador for adequado. Comparar com referência por horizonte e em períodos de crise. Dados revisados e séries históricas sem versões de publicação limitam o teste atual. Os resultados atuais são retrospectivos exploratórios. A cobertura registrada é de calibração, não de teste independente.

## 11. Apresentação

O painel oferece seleção de mercado, histórico e faixas para 30/60/90 dias, modelo, número de origens e MAE. O horizonte visual usa até 183 dias históricos disponíveis. A proposta de evolução inclui janela histórica de nove meses com três meses de previsão, comparativos regionais, mapa, radar climático e político e arquivo de previsões realizadas.

Os limites inferior e superior representam quantis empíricos, não cenários condicionais de baixa e alta. Para esses cenários será necessário definir premissas verificáveis de oferta, demanda, clima e câmbio.

## 12. Limitações, custos e riscos

Os testes locais de acesso ao BCB e ao FRED falharam. A disponibilidade das fontes deve ser confirmada no ambiente de execução. Dados pagos de bolsas, preços físicos e fretes podem exigir licenças. A atualização diária do painel não torna diárias as séries semanais ou mensais. Fontes locais podem conter lacunas e revisões. O tipo de cotação USDA da soja permanece pendente. Não há modelagem causal ou recomendação automática de compra e venda.

O custo computacional inicial é baixo e usa bibliotecas padrão do Python. GitHub Actions pode consumir a cota do plano. APIs, armazenamento de versões e revisão humana podem gerar custos adicionais. Licenças e limites de uso precisam ser avaliados antes da produção.

## 13. Plano de implementação

1. Validar acesso às fontes no ambiente de execução e conferir unidades, vencimentos e histórico de publicação.
2. Publicar após autorização e confirmar execução diária, permissões e alertas de falha.
3. Arquivar previsões por corte e implantar teste final independente com dados disponíveis na origem.
4. Integrar séries agrícolas e climáticas com metadados e autorização para fontes restritas.
5. Testar variáveis externas, notícias e cenários condicionais com revisão de especialistas.
6. Integrar exposição comercial mediante autorização e preservar a decisão dos gestores.
