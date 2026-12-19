# Fechamento global interno

O Sistema Central busca os fechamentos em `mn-market-close` no Supabase. A função valida a sessão do portal e exige a permissão `stocks` (Mercado Acionário). A resposta não é armazenada em cache. O arquivo legado `data/global-market-ticker.json` fica vazio e a rotina do GitHub só executa testes.

## Dados e permissões

Use uma fonte autorizada pelo fornecedor para uso interno da empresa. Confirme na Twelve Data a cobertura do plano para os códigos e instrumentos exatos antes de configurar a coleta. A lista pública de índices descreve a cobertura anunciada, que pode diferir dos históricos disponíveis na conta.

- [Uso de dados da Twelve Data](https://support.twelvedata.com/en/articles/18932660-how-you-can-use-the-data)
- [Cobertura anunciada](https://twelvedata.com/indices)
- [Ajustes do E-mini S&P 500](https://www.cmegroup.com/markets/equities/sp/e-mini-sandp500/settlements)

A revisão do Sistema Central exige os 12 instrumentos previstos: Dow Jones Industrial Average, S&P 500, Nasdaq Composite, Ibovespa, futuro E-mini S&P 500, FTSE Bursa Malaysia KLCI, Nifty 50, IDX Composite, Shanghai Composite, Nikkei 225, Hang Seng e DAX. A data de referência para o teste de atualidade é o pregão mais antigo entre os 12.

## Operação

1. Confirme a cobertura e o uso interno. O coletor opcional da Twelve Data recebe `TWELVE_DATA_API_KEY`, `MARKET_SYMBOLS_JSON` com códigos confirmados e `MARKET_DATA_INTERNAL_USE_AUTHORIZED=yes` no ambiente privado do operador.
2. Para gerar um JSON privado, execute `python scripts/collect_market_ticker.py --output CAMINHO_PRIVADO`. Se usar vários fornecedores, consolide apenas registros autorizados. O formato tem `schema_version: 1` e `quotes` com `id`, `symbol`, `as_of`, `price`, `previous_close` e `source`. Os identificadores aceitos estão no código da função.
3. Configure o JSON no segredo `MARKET_TICKER_INTERNAL_JSON` do Supabase. Atualize esse segredo com os novos fechamentos ao longo dos pregões. As chaves e cotações ficam fora do GitHub.
4. No portal, entre com uma conta com permissão de Mercado Acionário e selecione **Atualizar verificações**. Uma fonte vazia, incompleta ou fora do prazo não conta como em dia.
