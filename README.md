# CLV · Clave — App Musical estilo iFood com Custódia Escrow

Aplicativo mobile-first (PWA instalável no celular + empacotamento nativo Android/iOS via Capacitor) para compra e venda de instrumentos musicais com lojas/luthiers parceiros, busca por raio GPS, feed de sonoridade em vídeo, sacola com checkout, custódia Escrow (5% + código PIN de 4 dígitos) e avaliações de 1 a 5 estrelas.

## Estrutura do Projeto

- `index.html` + `styles/clave-ifood.css` — App mobile-first estilo iFood (Início, Buscar, Som, Pedidos/Parceiro e Perfil).
- `clv-admin.html` — Painel administrativo restrito (faturamento/Escrow, SAC, antifraude, moderação e diagnóstico).
- `manifest.json`, `service-worker.js`, `offline.html`, `icons/` e `vendor/` — PWA instalável no celular sem dependência de CDNs externos.
- `mobile/` — Projeto Capacitor pronto para gerar APK/AAB (Android Studio) e app iOS (Xcode).
- `supabase/security_and_escrow.sql` — Base de segurança (RLS, `public.admins` e Escrow no servidor).
- `supabase/ifood_business_rules.sql` — Regras de negócio estilo iFood (lojas parceiras, pedidos em 4 etapas, cancelamento, entrega/retirada e avaliações 1–5★).

## Configuração do Supabase

No **SQL Editor** do Supabase, execute nesta ordem:
1. `supabase/security_and_escrow.sql` (substituindo o e-mail de exemplo pelo seu e-mail de administrador).
2. `supabase/ifood_business_rules.sql` (ativa Lojas/Luthiers, Checkout completo, Gestor de Pedidos em etapas e Avaliações).

## Como usar no celular

- **Hoje mesmo (PWA):** abra o site publicado no Chrome (Android) ou Safari (iPhone) e toque em **Instalar aplicativo** / **Adicionar à Tela de Início**.
- **App Nativo (Android/iOS):** siga as instruções em `mobile/README.md`.
