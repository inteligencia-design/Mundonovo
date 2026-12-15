# Base de Clientes · Inteligência Comercial

Abra Pipeline Comercial → Base de Clientes. Selecione uma empresa para acessar a ficha 360°, ou abra Radar para revisar as recomendações. Cadastros, correções, registros e tarefas exigem a permissão de edição existente. Configurações exigem o acesso gerencial existente.

## Dados e regras

| Entidade | Fonte | Campos principais |
| --- | --- | --- |
| Empresa | `mn_pipeline_homologacao_companies`, `mn_crm_account_dashboard` | Identidade, carteira, CNPJ, endereço, vínculo documental |
| Perfil | `mn_crm_accounts.intelligence` | Origem inicial e atual, ciclo esperado, responsável, correções e fonte |
| Registros | `mn_crm_account_intelligence_records` | Tipo, dados, fonte, qualidade, data observada e revisão, autor |
| Oportunidades | `mn_crm_opportunities`, `mn_crm_opportunity_intelligence` | Etapa, valor, próxima ação, evidências da pontuação, BANT e SPIN |
| Propostas | `mn_crm_quotes` | Número, aprovação e vínculo com a oportunidade |
| Regras | `mn_crm_intelligence_rules` | Versão, vigência, parâmetros e motivo de revisão |
| Auditoria | `mn_crm_lifecycle_events`, `mn_crm_classification_events` | Classificações, alterações manuais e ator |
| Tarefas | `mn_connect_task_workflow` | Empresa, oportunidade, objetivo, prazo e responsável |

- Pontuação de lead, ICP e KAM calculam a soma dos pesos multiplicados pelo nível de cada critério. A cobertura considera o peso dos itens avaliados com evidência. Intenção e janela exigem evidência de primeira mão do cliente, como pedido de cotação ou compromisso registrado.
- BANT registra orçamento, autoridade, necessidade e prazo por oportunidade. SPIN registra situação, problema, implicação e necessidade de solução. Um avanço requer compromisso, responsável e prazo.
- O ciclo L0 a L7 usa sinais registrados e compras verificadas. O status comercial e o vínculo documental aparecem em campos próprios.
- O RFM combina recência relativa ao ciclo, frequência e valor líquido. O relatório exibe indisponibilidade quando o histórico de compras é insuficiente. A previsão ponderada usa o valor das oportunidades abertas multiplicado pela probabilidade por etapa.
- A qualidade cadastral mede a cobertura dos campos. As recomendações do radar são calculadas quando a carteira é consultada. Uma tarefa interna no Connect pode ser criada na ficha e é atribuída ao usuário atual.

## Demonstração e rollback

Use `clientes-comercial.html?v=lead-intelligence-v1&view=base&demo=1` para abrir 40 empresas fictícias. Alterações feitas ali ficam na sessão do navegador. A suíte `node --test supabase/functions/mn-crm-clientes/intelligence-core.test.mjs` verifica as regras de cálculo.

Para reverter a interface, reverta o commit de publicação no GitHub. Para reverter a função, redeploye a versão anterior. Preserve as tabelas novas para manter os registros já auditados.
