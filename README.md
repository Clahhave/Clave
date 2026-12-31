# CLV · Clave — Marketplace Musical com Custódia Escrow

Aplicação web progressiva (PWA) para compra e venda de instrumentos musicais com busca por raio GPS, feed de sonoridade em vídeo, ofertas diretas e custódia Escrow (taxa de 5% com liberação por PIN de 4 dígitos).

## Estrutura do Projeto

- `index.html` — Landing page, autenticação e aplicativo do cliente (vitrine, sonoridade, Escrow/ofertas e publicação).
- `clv-admin.html` — Painel administrativo restrito (faturamento/Escrow, SAC, antifraude, moderação e diagnóstico).
- `manifest.json`, `service-worker.js`, `offline.html` e `icons/` — Configuração de PWA e fallback offline.
- `supabase/security_and_escrow.sql` — Script SQL com tabela `public.admins`, políticas RLS e funções RPC seguras no servidor.

## Configuração Obrigatória do Supabase

Antes de usar o fluxo de Escrow, ofertas e o painel administrativo em produção:

1. Acesse o **SQL Editor** do seu projeto no Supabase.
2. Abra `supabase/security_and_escrow.sql`, substitua `'seu-admin@exemplo.com'` pelos e-mails reais dos administradores na seção `1. ADMINISTRADORES` e execute o script (**Run**).
3. Verifique no painel `clv-admin.html` → aba **Dev & Diagnóstico** → **Rodar Diagnóstico** se `rpc/is_admin()`, as tabelas e o bucket `anuncios-fotos` aparecem com status OK.

## Como rodar localmente

Como o projeto é 100% estático (HTML/CSS/JS), basta servir a raiz com qualquer servidor HTTP local:

```bash
python3 -m http.server 8080
```

Depois acesse `http://localhost:8080/` (app) e `http://localhost:8080/clv-admin.html` (admin).
