# Mundo Novo — instruções de desenvolvimento

## Mundo Design Engine (GSAP)

- A integração usa GSAP Core e MotionPathPlugin 3.14.1, com versões fixas e licença oficial: https://gsap.com/standard-license.
- O portal-v7.html é a estrutura externa. A home autenticada é renderizada em um iframe srcdoc com Window próprio. A disponibilidade de GSAP na estrutura externa não comprova disponibilidade no iframe.
- O bloco marcado data-mn-design-engine é a referência atual. A integração no iframe é explícita e limitada à home. Não duplique carregadores nem estenda a módulos protegidos sem testar e revisar segurança.
- Não altere CSP, login, MFA, permissões, tokens, sandbox ou dados corporativos para permitir animações. O login index.html não necessita GSAP; undefined nessa página é esperado.
- Priorize animações discretas, transform/opacity, respeito a prefers-reduced-motion, desempenho em celulares, tablets e TVs; preserve identidade visual preta/dourada/branca e o fundo Terra. Não acrescente novas dependências ou serviços pagos sem aprovação.
- Ao criar animações, confirme o contexto (element.ownerDocument.defaultView), espere a biblioteca e o plugin estarem disponíveis e trate a ausência sem impedir a navegação. Libere timelines/observadores ao remover os elementos.
- Antes de publicar, confira versão, plugin registrado e uma trajetória real, além de sintaxe, navegação, tela cheia e regressões. Não confunda deploy verde com teste funcional.
- Evidências de diagnóstico: GitHub Actions 48912329349 e 48912546110. Os testes isolados comprovaram a biblioteca e o carregamento no iframe de teste, não uma sessão corporativa real. Nunca grave credenciais ou tokens em testes, logs ou repositório.

## Publicação

- Trabalhe em branch isolada, mantenha alterações estritamente no escopo, confira o diff e os testes antes da mesclagem. Não contorne autenticação nem trate testes simulados como validação de produção.
