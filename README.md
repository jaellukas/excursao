# ExcursãoPay — Reservas, Acompanhantes e Pagamentos

Aplicativo web responsivo (Mobile-first / PWA) para gestão completa de excursões: cadastro de passageiros, gerenciamento de acompanhantes, pagamentos flexíveis (total ou entrada/sinal + saldo) via Pix ou Cartão (com simulação local pronta para testar) e relatório financeiro completo para o organizador.

## Como executar localmente

1. Instale as dependências (caso ainda não tenha instalado):
   ```bash
   npm install
   ```
2. Inicie o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```
3. Acesse no navegador (celular ou computador):
   - **Área do Passageiro (Cadastro / Login):** `http://localhost:3000`
   - **Painel do Passageiro (após login):** `http://localhost:3000/painel`
   - **Portal do Organizador / Relatórios:** `http://localhost:3000/admin`

> **Acesso padrão do Organizador (Admin):**
> - E-mail: `admin@excursao.com`
> - Senha: `admin123`
>
> No painel `/admin`, você pode clicar em **"Carregar Dados de Exemplo"** para popular passageiros, acompanhantes e pagamentos fictícios e visualizar imediatamente os relatórios, filtros e exportação CSV.

## Funcionalidades

- **Cadastro e Login do Passageiro**: CPF validado, telefone/WhatsApp, e-mail e escolha do ponto de embarque (o passageiro entra informando apenas o seu **CPF**, sem senha).
- **Equipe de até 3 Organizadores (`/admin`)**: O organizador principal cria seu próprio login e pode adicionar mais 2 co-organizadores pelo CPF deles.
- **Gerenciamento de Acompanhantes**: O titular pode adicionar, editar e remover acompanhantes (adultos ou crianças) e acompanhar o saldo de cada pessoa.
- **Checkout Unificado e Flexível**: Selecione você e/ou seus acompanhantes em um único pagamento (quitação total, entrada/sinal mínima ou valor personalizado) via **Pix (QR Code + Copia e Cola)** ou **Cartão de Crédito**.
- **Simulação Local de Recebimento**: Gere o Pix e clique em *"Simular Pagamento Recebido"* para testar a compensação automática, atualização dos saldos e geração de comprovante imprimível.
- **Relatório Completo para o Organizador (`/admin`)**:
  - Total arrecadado na conta, total previsto, saldo a receber, valores por forma de pagamento (Pix/Cartão) e embarques por ponto.
  - Extrato detalhado de todas as transações (quem pagou e quanto foi alocado para cada viajante), com filtros por busca, status, método e período.
  - Lista geral de passageiros e acompanhantes com status (`QUITADO`, `PARCIAL`, `PENDENTE`) e ajuste manual de valor/desconto.
  - Exportação **CSV (Excel)** e **Impressão / PDF** formatada.
  - Configuração da excursão e da conta recebedora (Chave Pix, Titular e Banco).

## Conectando Pagamento Real (Produção)

O arquivo `src/lib/payment-gateway.ts` centraliza o adaptador de cobrança. Para ativar recebimento real automático direto na sua conta bancária via **Mercado Pago** ou **Asaas**, configure as credenciais em `.env.local` (`PAYMENT_PROVIDER`, `MP_ACCESS_TOKEN` ou `ASAAS_API_KEY`) e publique o projeto em uma URL HTTPS para receber os webhooks de confirmação.

## Banco de Dados (Neon PostgreSQL + fallback SQLite local)

- **Em nuvem / produção (Neon + Vercel):** basta definir a variável de ambiente `DATABASE_URL` com a string de conexão do seu banco no **Neon** (veja `.env.example`). Na primeira requisição, o app cria automaticamente todas as tabelas e configurações iniciais no PostgreSQL.
- **Localmente sem `DATABASE_URL`:** o app utiliza automaticamente SQLite local (`data/excursao.db`, via `node:sqlite`) para facilitar testes offline.
