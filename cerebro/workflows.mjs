export default [
  {
    "file": "bursa-collect.yml",
    "name": "Bursa Malaysia - authorized checks",
    "schedule": [
      "0 11,15,21 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "cattalini.yml",
    "name": "Cattalini Line Up",
    "schedule": [
      "7,22,37,52 * * * *"
    ],
    "dispatch": true
  },
  {
    "file": "cnn-money-live.yml",
    "name": "CNN Money - live discovery",
    "schedule": [
      "7,27,47 * * * *"
    ],
    "dispatch": true
  },
  {
    "file": "collect-comexstat.yml",
    "name": "Atualizar Mundo Comex",
    "schedule": [
      "25 13 * * 1-5"
    ],
    "dispatch": true
  },
  {
    "file": "collect-eodhd-markets.yml",
    "name": "Collect global markets",
    "schedule": [
      "15 21 * * 1-5"
    ],
    "dispatch": true
  },
  {
    "file": "collect-open-fx.yml",
    "name": "Collect open FX histories",
    "schedule": [
      "10 22 * * 1-5"
    ],
    "dispatch": true
  },
  {
    "file": "collect-usda-meal-beans.yml",
    "name": "Collect USDA meal and soybeans",
    "schedule": [
      "45 21 * * 1-5"
    ],
    "dispatch": true
  },
  {
    "file": "collect-usda-soybean-oil.yml",
    "name": "Collect USDA soybean oil",
    "schedule": [
      "30 21 * * 1,2"
    ],
    "dispatch": true
  },
  {
    "file": "diagnose-bursa-access.yml",
    "name": "Diagnóstico de acesso Bursa Malaysia (manual)",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "discover-eodhd.yml",
    "name": "EODHD targeted discovery",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "download-hero-image.yml",
    "name": "Baixar imagem do banner principal",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "download-home-images.yml",
    "name": "Baixar imagens dos banners",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "global-economic-indicators.yml",
    "name": "Inteligência econômica global",
    "schedule": [
      "35 4,10,16,22 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "global-market-ticker.yml",
    "name": "Global Market Ticker - fechamento diario autorizado",
    "schedule": [
      "0 */3 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "gsap-diagnostico-isolado.yml",
    "name": "GSAP - auditoria isolada",
    "schedule": [],
    "dispatch": false
  },
  {
    "file": "import-fcpo-csv.yml",
    "name": "Importar FCPO de CSV autorizado",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "layout-audit.yml",
    "name": "Mundo Novo Layout Auditor",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "market-movers.yml",
    "name": "Market movers",
    "schedule": [
      "15 15,18,21 * * 1-5"
    ],
    "dispatch": true
  },
  {
    "file": "mercado-futuro.yml",
    "name": "Mercado Futuro · análise diária",
    "schedule": [
      "15 9 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "mercado-story.yml",
    "name": "Gerar resumo Instagram",
    "schedule": [
      "5 20 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "mpob-weekly.yml",
    "name": "Atualizar precos semanais MPOB",
    "schedule": [
      "30 7 * * 1"
    ],
    "dispatch": true
  },
  {
    "file": "natural-gas.yml",
    "name": "Henry Hub history",
    "schedule": [
      "25 12,21 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "supply-demand-images.yml",
    "name": "Supply demand illustrations",
    "schedule": [
      "15 10 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "test-alpha-vantage.yml",
    "name": "Test Alpha Vantage coverage",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "test-bursa-fcpo-download.yml",
    "name": "Testar download FCPO Bursa Malaysia",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "test-eodhd.yml",
    "name": "Test EODHD coverage",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "test-finnhub.yml",
    "name": "Test Finnhub coverage",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "test-fmp-futures.yml",
    "name": "FMP targeted futures test",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "test-fmp.yml",
    "name": "Test FMP market coverage",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "test-twelve-data.yml",
    "name": "Test Twelve Data coverage",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "test-usda-market-news.yml",
    "name": "Test USDA Market News",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "teste-mpob-semanal.yml",
    "name": "Testar download semanal MPOB",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "tire-ncm.yml",
    "name": "NCM pneus - Classif",
    "schedule": [
      "15 9 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "update-all-commodities.yml",
    "name": "Trading Global - Update All Commodities",
    "schedule": [
      "30 22 * * 1-5"
    ],
    "dispatch": true
  },
  {
    "file": "update-brent-history.yml",
    "name": "Atualizar histórico Brent",
    "schedule": [
      "41 */3 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "update-cpo-history.yml",
    "name": "Atualizar CPO FCPO Commodities API",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "update-market-news.yml",
    "name": "Atualizar notícias Trading Global",
    "schedule": [
      "17,37,57 * * * *"
    ],
    "dispatch": true
  },
  {
    "file": "update-ptax-history.yml",
    "name": "Atualizar histórico PTAX",
    "schedule": [
      "17 */3 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "update-soybean-history.yml",
    "name": "Atualizar histórico soja CBOT",
    "schedule": [
      "52 */3 * * *"
    ],
    "dispatch": true
  },
  {
    "file": "update-usd-brl.yml",
    "name": "Atualizar PTAX USD-BRL",
    "schedule": [
      "15 13,17,21 * * 1-5"
    ],
    "dispatch": true
  },
  {
    "file": "validate-eodhd.yml",
    "name": "EODHD advanced market validation",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "validate-fcpo-csv.yml",
    "name": "Validar CSV FCPO offline (sem download bloqueado)",
    "schedule": [],
    "dispatch": true
  },
  {
    "file": "world-inflation.yml",
    "name": "Atualizar inflação mundial",
    "schedule": [
      "15 4,10,16,22 * * *"
    ],
    "dispatch": true
  }
];
