# Mundo Viagens · plano de integração

## O que está publicado agora

O módulo Mundo Viagens está disponível dentro do Mundo Connect. Ele oferece campos de destino, datas, viajantes e categoria, e abre a pesquisa em Booking.com / Expedia para hospedagem e Google Flights para voos. O fornecedor conclui a reserva e o pagamento.

## Integrações planejadas

Usar uma camada de provedores no backend autenticado; o navegador nunca recebe tokens dos parceiros.

- **Booking.com Demand API:** hospedagem, busca e redirecionamento ou reserva dependendo da conta. Exige Managed Affiliate Partner, Partner Centre, token e Affiliate ID. A documentação lista voos como “coming soon”.
- **Expedia Rapid:** hospedagem e voos, condicionado a parceria, credenciais de API, revisão do site e habilitação para produção.
- **Amadeus Self-Service:** busca e preço de voos; emissão em produção requer contrato com consolidador de passagens.
- **Skyscanner Travel API:** acesso comercial sujeito a seleção; enquanto não aprovado, manter links/afiliados permitidos.

## Opção para reserva dentro do Mundo Viagens

- **Google Flights:** não é um motor de reservas plug-and-play. A integração oficial de pesquisa é para parceiros selecionados e entrega links para concluir a compra com companhias aéreas/OTAs. Serve para comparação e encaminhamento, não para emitir e devolver o comprovante ao Mundo Viagens.
- **Duffel (voos):** oferece busca, atualização de preço e criação de pedido. O portal ainda precisa coletar passageiros, cobrar por meio seguro, mostrar avisos/condições exigidos e apresentar o recibo/itinerário devolvido pelo provedor.
- **Hotelbeds (hotéis):** oferece disponibilidade, revalidação da tarifa, criação e consulta de reserva, alteração e cancelamento. O caminho de produção inclui perfil, certificação e liberação comercial.
- **Booking.com / Expedia:** também podem suportar reservas no portal com acesso de parceiro e credenciais aprovadas. A disponibilidade varia por programa e contrato.

Caminho recomendado para um MVP transacional: Duffel para voos + Hotelbeds para hospedagem, em backend seguro e com ambiente de teste. Confirmar antes o modelo de cobrança corporativa, quem paga, quem recebe o comprovante e quem atende alterações/cancelamentos. Google Flights pode ficar como comparação externa.

## Sequência para ativar reservas no próprio portal

1. Definir se o produto será benefício interno para colaboradores ou agência aberta a clientes, e quem será o vendedor/merchant of record.
2. Cadastrar Mundo Novo nos programas dos fornecedores e confirmar território, comissões, marca, termos, suporte, alterações e cancelamentos.
3. Escolher primeiro um parceiro para hotéis e outro para voos. Obter credenciais de sandbox e produção.
4. Guardar segredos em variáveis de ambiente do backend; implementar adaptadores com pesquisa, cotação/preço final, criação de reserva, consulta e cancelamento conforme a API permitida.
5. Homologar busca, disponibilidade, moeda, impostos, bagagem, reembolso, proteção de dados e suporte antes de ativar pagamentos ou reservas reais.

## Limites atuais

Ainda não há credenciais, contrato, backend de reservas ou processamento de pagamentos configurados. Os botões de pesquisa são encaminhamentos aos fornecedores e não confirmam reserva, preço nem comissão. Não guardar dados de cartão no portal.
