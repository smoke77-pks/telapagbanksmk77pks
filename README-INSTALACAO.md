# PagBank QR Bridge — projeto final

## Fluxo (telas)
1. Login (CPF + senha de 6 digitos) -> 2. Loading -> 3. QR 1 (desbloqueio)
4. Loading -> 5. QR 2 + ficha da transferencia -> 6. Registro -> Encerramento

O painel `/admin` cria a sessao, envia o link e controla as telas.
O `qr-bridge.mjs` conecta no Chrome oficial via CDP, le o QR, regera limpo
e empurra para a tela certa (slot pela tela: 1-3 = QR1, 4-5 = QR2).

## Instalar
1. Supabase: rode `schema.sql` no SQL Editor.
2. Vercel: importe esta pasta e defina `SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE`, `ADMIN_KEY`, `APP_BASE` (veja `env.example`).
3. Local: `npm install`, abra o Chrome logado (veja `iniciar-bridge.ps1`)
   e rode `npm start` com o `SID` criado no painel.

## Validar
`npm run check` (sintaxe de todos os JS) e depois o teste com o Chrome logado.
