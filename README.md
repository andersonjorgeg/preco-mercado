# preco-mercado

Cole o texto de uma NFC-e e acompanhe o preço de cada produto ao longo do tempo. CPF e nome do consumidor não são gravados.

## Configurar o Supabase (uma vez)

1. Crie um projeto em https://supabase.com.
2. **SQL Editor**: cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. **Authentication > Users > Add user**: crie seu usuário (e-mail e senha, com *Auto Confirm User*).
4. **Authentication > Sign In / Providers**: desative *Allow new users to sign up*.
5. Copie a **Project URL** e a chave **anon / publishable** (nunca a `service_role` / `secret`).

## Rodar no computador

```bash
cp .env.example .env   # preencha com a URL e a chave
npm install
npm run dev
```

## Publicar (Vercel)

Importe este repositório em https://vercel.com, adicione as variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` e faça o deploy.

## Testes

```bash
npm test
```

## Limites

- Produtos são agrupados pela descrição exata da nota; mercados diferentes costumam escrever nomes diferentes.
- Na aba **Pesquisa**, em cada produto você pode lançar o preço que viu num mercado antes de comprar; ele é comparado com o último preço pago.
- No **Dashboard**, **Mês a mês** compara os preços pagos em dois meses.
- A aba **Dashboard** mostra, em barras separadas por mercado, a evolução do preço de cada produto e o que mais mudou.
- Para apagar uma compra, use o **Table Editor** do Supabase (tabela `compras`; os itens saem junto).
