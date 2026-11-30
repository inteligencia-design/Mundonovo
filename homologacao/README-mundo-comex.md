# Mundo Comex — homologação inicial do Card 11

Esta branch é isolada. Não mesclar em main antes da aprovação. Nenhum workflow de produção foi alterado.

## Executar
A partir de um clone do repositório, trocar para a branch homologacao/mundo-comex-card11 e executar:
```sh
python3 homologacao/serve_comex.py
```
Abrir http://127.0.0.1:8765/homologacao/mundo-comex.html no navegador. O servidor escuta apenas em localhost, serve apenas os arquivos públicos necessários e encaminha as consultas para a API oficial. Não é um serviço de produção nem deve ser exposto à internet.

## Escopo
- Consulta MDIC por NCM (até 20 códigos; até 36 meses por consulta), importação e exportação.
- Filtros em cascata e seleção cruzada de mês, país, produto, UF, via e URF.
- Metanol: 29051100. Palma: SH4 1511. Palmiste: NCMs do coletor anterior, ainda sujeitos à auditoria de abrangência.
- Valores FOB e peso líquido, CIF/frete/seguro quando presentes, preço ponderado e exportação CSV.
- Histórico existente de palma e palmiste como modo separado, sem inventar dados de metanol ou dimensões ausentes.
- Identidade visual institucional e logo reaproveitada.

## Testes realizados
A sintaxe do JavaScript foi compilada. A soma de kg e FOB, o preço ponderado e o agrupamento por país foram comparados com o JSON real de palma de outubro de 2026. Testou-se também o tratamento de CIF ausente e o cadastro do NCM de metanol. Não foi executado um teste de interface completo ou um POST real ao MDIC: o ambiente de execução não resolve o host.

## Pendências para homologação completa
- Teste ao vivo da API e CORS; checar a disponibilidade das métricas e as dimensões combinadas.
- Nomenclatura oficial completa e vigência histórica; taxonomia comercial expandida e revisada.
- Demais gráficos do prompt (mapas, Sankey, sazonalidade, comparação de commodities), notícias, prospecção, fontes externas e análises de biodiesel.
- Integração com sessão principal e ambiente de Pages isolado, sem publicar em produção.
- Auditoria do ZIP do Radar Comex V15, não disponível nesta execução.
- Testes de navegador, responsividade, acessibilidade, desempenho, segurança e exportações Excel/PDF.
