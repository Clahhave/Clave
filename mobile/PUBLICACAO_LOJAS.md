# Guia de Publicação — CLV · Clave na Apple App Store (iPhone) e Google Play Store (Android)

Tudo o que as lojas exigem já está pronto no repositório (`mobile/`, `codemagic.yaml`, `store-config.js`, `privacidade.html`, `termos.html`, `suporte.html` e exclusão de conta no app).

---

## Pré-requisito único no Supabase (1 minuto)
Para que o botão **Perfil → Excluir minha conta** (obrigatório pela Apple e pelo Google) remova a conta imediatamente no banco:
1. Abra o **SQL Editor** do seu projeto Supabase.
2. Cole e execute o arquivo [`supabase/store_compliance.sql`](../supabase/store_compliance.sql).

---

## URLs oficiais prontas para colar nas duas lojas
Use exatamente estas URLs nos cadastros do **App Store Connect** e do **Google Play Console**:
- **Bundle ID / Application ID:** `app.clave.marketplace`
- **Nome do App:** `CLV Clave`
- **Política de Privacidade (Privacy Policy URL):** `https://clv-deploy.vercel.app/privacidade.html`
- **Suporte (Support URL):** `https://clv-deploy.vercel.app/suporte.html`
- **Exclusão de Conta (Account / Data Deletion URL — Google Play):** `https://clv-deploy.vercel.app/suporte.html#exclusao`
- **Termos de Uso:** `https://clv-deploy.vercel.app/termos.html`
- **E-mail de contato:** `clahhve@gmail.com`

---

## Parte 1 — Publicar no iPhone (Apple TestFlight & App Store)

> **Não precisa ter Mac!** O arquivo [`codemagic.yaml`](../codemagic.yaml) na raiz compila o projeto iOS em um Mac na nuvem (o Codemagic oferece minutos gratuitos mensais em macOS M2) e envia automaticamente para o TestFlight.

### 1. Criar conta Apple Developer
1. Acesse https://developer.apple.com/programs/enroll/ com seu Apple ID (US$ 99/ano).
2. Aguarde a aprovação (normalmente 24h a 48h).

### 2. Cadastrar o App no App Store Connect
1. Acesse https://appstoreconnect.apple.com → **Meus Apps** → **`+` Novo App**.
2. Preencha:
   - **Plataforma:** iOS
   - **Nome:** `CLV Clave`
   - **Idioma principal:** Português (Brasil)
   - **ID do Pacote (Bundle ID):** registre `app.clave.marketplace` em *Certificates, Identifiers & Profiles → Identifiers* e selecione-o aqui.
   - **SKU:** `clv-clave-ios-001`
3. Copie o **Apple ID numérico** gerado em *Informações do App* (ex.: `6739123456`).

### 3. Compilar e enviar para o TestFlight (sem Mac, via Codemagic)
1. Crie uma conta gratuita em https://codemagic.io conectando seu GitHub (`Clahhave/Clave`).
2. Em **App Store Connect → Usuários e Acesso → Integrações → Chaves da API**, gere uma chave com permissão **App Manager** (`.p8`), anote `Issuer ID` e `Key ID`, e cadastre no Codemagic com o nome `clv_app_store_connect`.
3. Em [`codemagic.yaml`](../codemagic.yaml), substitua `APP_STORE_APPLE_ID: 0000000000` pelo seu Apple ID numérico.
4. No Codemagic, rode o workflow **`CLV Clave — iOS (TestFlight & App Store)`**.
   - Ele gera automaticamente o ícone 1024×1024 sem transparência, as permissões em português no `Info.plist`, compila o `.ipa` assinado e sobe direto para o **TestFlight**!

### 4. Testar em 1 clique no iPhone imediatamente (TestFlight) e publicar na App Store
1. Assim que o build aparecer na aba **TestFlight** do App Store Connect, ative um **Link Público do TestFlight** (`https://testflight.apple.com/join/...`) — já permite baixar no iPhone em 1 clique!
2. Na aba **App Store**, preencha:
   - **URL de Política de Privacidade:** `https://clv-deploy.vercel.app/privacidade.html`
   - **URL de Suporte:** `https://clv-deploy.vercel.app/suporte.html`
   - **Captura de tela (iPhone 6.7"):** tire 3 a 5 prints do app aberto no celular (`Início`, `Detalhes do instrumento`, `Sacola / CLV Pay`, `Pedidos com PIN`, `Perfil`).
   - **Conta de demonstração para o revisor da Apple:** informe um e-mail/senha de teste válido (não admin) em *Notas de Revisão*.
3. Clique em **Adicionar para Revisão** → **Enviar para Revisão** (geralmente 24h a 48h).

> **Tem Mac com Xcode?** Você também pode compilar localmente:
> ```bash
> cd mobile
> npm install
> npm run ios:add
> npm run ios:brand
> npx cap open ios
> ```
> Depois no Xcode: selecione seu *Team* em *Signing & Capabilities*, escolha **Any iOS Device (arm64)** e clique em **Product → Archive → Distribute App → App Store Connect**.

---

## Parte 2 — Publicar no Android (Google Play Store)

1. Crie sua conta no **Google Play Console** em https://play.google.com/console (taxa única de US$ 25).
2. Crie um novo app: **CLV Clave**, idioma **Português (Brasil)**, Gratuito.
3. Gere o arquivo **`.aab` (Android App Bundle)** assinado:
   - **Pelo Codemagic:** cadastre sua chave de upload (`clv_upload_keystore`) e rode o workflow **`CLV Clave — Android (Google Play .aab)`**.
   - **Ou localmente (Windows/Linux/Mac):**
     ```bash
     cd mobile
     npm install
     KEYSTORE_PATH=/caminho/upload.jks KEYSTORE_PASS=sua_senha KEY_ALIAS=clvclave npm run android:aab
     ```
4. Suba o `.aab` em **Teste interno** ou **Produção**, preencha **Segurança dos dados** + **Política de Privacidade** (`https://clv-deploy.vercel.app/privacidade.html`) + **Exclusão de conta** (`https://clv-deploy.vercel.app/suporte.html#exclusao`) e envie para revisão.

---

## Parte 3 — Ativar o botão "Baixar" em 1 clique indo direto para a App Store e Play Store

Assim que tiver os links (seja o link do **TestFlight** ou da **App Store** / **Google Play**), basta editar **2 linhas** em [`store-config.js`](../store-config.js) na raiz do projeto:

```js
window.CLV_STORE_LINKS = {
  iosAppStoreUrl: 'https://apps.apple.com/br/app/clv-clave/idSEU_APPLE_ID',
  androidPlayStoreUrl: 'https://play.google.com/store/apps/details?id=app.clave.marketplace',
  apkFallbackUrl: '/downloads/CLV-Clave.apk',
  supportEmail: 'clahhve@gmail.com'
};
```

Faça commit na `main` → a Vercel publica na hora → e a partir desse momento:
- **No iPhone:** tocar em **Baixar** abre direto a **App Store** (ou **TestFlight**) em 1 toque, **sem ir para o Safari**!
- **No Android:** tocar em **Baixar** abre direto a **Google Play Store** (e enquanto `androidPlayStoreUrl` estiver vazio, baixa o `CLV-Clave.apk` automaticamente).
