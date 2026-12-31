# Fichas Prontas para Copiar e Colar — Apple App Store & Google Play Store

Use exatamente os textos, configurações e respostas abaixo ao preencher os formulários no **App Store Connect** (Apple) e no **Google Play Console** (Google).

---

## 1. Arquivos gráficos prontos nesta pasta (`mobile/store-assets/`)
| Arquivo | Dimensão | Onde enviar |
|---|---|---|
| `app-store-icon-1024x1024.png` | `1024×1024` (RGB sem transparência) | Apple App Store Connect (Ícone do App) |
| `play-store-icon-512x512.png` | `512×512` PNG | Google Play Console (Ícone do App) |
| `play-store-feature-1024x500.png` | `1024×500` PNG | Google Play Console (Gráfico de recursos / Feature Graphic — obrigatório) |
| `screenshot-01-inicio-1290x2796.png` | `1290×2796` PNG | App Store (iPhone 6.7") e Google Play (Telefone) — Início & Lojas |
| `screenshot-02-instrumento-1290x2796.png` | `1290×2796` PNG | App Store (iPhone 6.7") e Google Play (Telefone) — Detalhes & Série OK |
| `screenshot-03-sacola-1290x2796.png` | `1290×2796` PNG | App Store (iPhone 6.7") e Google Play (Telefone) — Sacola & CLV Pay 5% |

> **Pronto para envio:** Os 3 prints já atendem ao mínimo exigido pela Apple App Store (iPhone 6.7") e pelo Google Play, sem menções cruzadas entre plataformas.

---

## 2. Textos oficiais (copiar e colar)

- **Nome do App (30 caracteres máx.):**
  `CLV Clave`

- **Subtítulo — Apple App Store (30 caracteres máx.):**
  `Instrumentos musicais seguros`

- **Descrição curta — Google Play (80 caracteres máx.):**
  `Compre e venda instrumentos perto de você com vídeo de som e proteção PIN.`

- **Texto promocional — Apple App Store (170 caracteres máx.):**
  `Ouça o timbre real antes de comprar! Encontre cavaquinhos, violões, 7 cordas e luthiers perto de você com custódia CLV Pay e código PIN na entrega.`

- **Palavras-chave — Apple App Store (100 caracteres máx., separadas por vírgula):**
  `instrumentos,musica,cavaquinho,violao,luthier,samba,choro,bandolim,percussao,loja,usados,escrow`

- **Descrição completa (App Store e Google Play):**
```text
O CLV · Clave é o marketplace musical por proximidade feito para músicos, luthiers e lojas de instrumentos no Brasil.

Encontre cavaquinhos, violões, 7 cordas, bandolins, percussão e acessórios perto de você com total transparência e proteção contra golpes:

• VÍDEO DE SONORIDADE REAL
Ouça o instrumento sendo tocado na aba Sonoridade antes mesmo de fazer sua oferta ou pedido.

• BUSCA POR PROXIMIDADE E LUTHIERS PARCEIROS
Filtre por cidade ou ative o GPS ("Perto de mim") para descobrir lojas e luthiers na sua região, com status Aberta/Fechada, frete e avaliações reais de 1 a 5 estrelas.

• COMPRA PROTEGIDA COM CLV PAY (ESCROW 5%) E CÓDIGO PIN
Monte sua sacola, acompanhe o pedido em tempo real (Aguardando loja → Preparando → Pronto para teste/entrega) e teste o instrumento pessoalmente. O pagamento só é liberado ao vendedor quando você informa seu código PIN exclusivo de 4 dígitos.

• COMBATE A INSTRUMENTOS ROUBADOS
Verificação de número de série e canal rápido de denúncias com moderação ativa.

• MODO PARCEIRO PARA VENDEDORES E LUTHIERS
Anuncie grátis com foto, vídeo de som e localização, configure sua loja, gerencie ofertas e acompanhe seus pedidos pelo celular.

CLV · Clave — Diga não a instrumentos roubados, cultura não tem espaço para isso.
```

---

## 3. Categorias, URLs e Classificação Indicativa
- **Bundle ID / Application ID:** `app.clave.marketplace`
- **Categoria principal:** Compras (`Shopping`)
- **Categoria secundária (Apple):** Música (`Music`)
- **Classificação indicativa:** Livre / 4+ (Apple) • Livre (Google Play — IARC)
- **URL da Política de Privacidade:** `https://clv-deploy.vercel.app/privacidade.html`
- **URL de Suporte (Apple):** `https://clv-deploy.vercel.app/suporte.html`
- **URL de Exclusão de Conta (Google Play):** `https://clv-deploy.vercel.app/suporte.html#exclusao`
- **URL de Marketing (opcional):** `https://clv-deploy.vercel.app/`
- **E-mail de contato público:** `clahhve@gmail.com`

---

## 4. Respostas exatas — Privacidade do App (Apple) & Segurança dos Dados (Google Play)

| Pergunta da loja | Resposta correta |
|---|---|
| O app coleta dados do usuário? | **Sim** |
| Os dados são criptografados em trânsito (HTTPS/TLS)? | **Sim** |
| O usuário pode solicitar a exclusão da conta e dos dados? | **Sim** (no app em *Perfil → Excluir minha conta* e via `https://clv-deploy.vercel.app/suporte.html#exclusao`) |
| **E-mail / ID do usuário** | Coletado • Vinculado à conta • Finalidade: **Funcionalidade do app** (login, pedidos, recuperação de senha) • **Não** usado para rastreamento/anúncios |
| **Localização aproximada / precisa** | Coletado (opcional, somente com permissão) • Finalidade: **Funcionalidade do app** (busca de instrumentos próximos) • **Não** coletado em segundo plano • **Não** usado para rastreamento |
| **Fotos e Vídeos** | Coletado (somente quando o usuário escolhe publicar anúncio) • Finalidade: **Funcionalidade do app** • **Não** usado para rastreamento |
| **Histórico de compras / pedidos** | Coletado • Vinculado à conta • Finalidade: **Funcionalidade do app e prevenção a fraudes** (CLV Pay + PIN) |
| Os dados são vendidos ou usados para rastreamento de terceiros (ATT)? | **Não** (não requer prompt App Tracking Transparency da Apple) |

---

## 5. Notas para o Revisor da Apple (*App Review Notes*)
Cole este texto no campo **Notes** de *App Review Information* no App Store Connect (criando antes uma conta de teste comum, não-admin, no seu app para o revisor testar):

```text
CLV Clave is a Brazilian peer-to-peer musical instrument marketplace (cavaquinho, guitars, percussion, luthiers) with proximity search, sound-check videos, partner store management, and a 4-digit PIN escrow delivery confirmation flow.

Demo account (standard buyer/seller):
Email: <PREENCHA_EMAIL_DE_TESTE>
Password: <PREENCHA_SENHA_DE_TESTE>

Key flows to test:
1. Browse nearby instruments and tap "Sonoridade" tab to watch instrument sound videos.
2. Add an item to the bag and open Checkout to inspect the CLV Pay (5% escrow) summary.
3. Open the "Perfil" tab to view "Minha Loja / Modo Parceiro", "Privacidade & Termos", and self-service account deletion ("Excluir minha conta").
4. Location, Camera, and Photo Library permissions are strictly optional and requested only when the user taps "Perto de mim" or attaches instrument photos/videos.
```

---

## 6. Atenção com a Chave de Upload do Google Play (Importante!)
Antes de subir o primeiro `.aab` no Google Play Console:
- **Gere e guarde com segurança (backup em nuvem/Cofre)** o arquivo de chave de upload (`clv-upload-keystore.jks`) e suas senhas — o Google Play trava o certificado da chave de upload no primeiro envio.
- Comando para gerar sua chave definitiva no seu computador (1 única vez):
```bash
keytool -genkeypair -v -keystore clv-upload-keystore.jks -storetype PKCS12 \
  -alias clvclave -keyalg RSA -keysize 2048 -validity 10000
```
- Depois faça upload desse arquivo `clv-upload-keystore.jks` em **Codemagic → Code signing identities → Android keystores** com o nome **`clv_upload_keystore`** (o mesmo nome já configurado em `codemagic.yaml`).
