# CLV · Clave — App Mobile (Android & iOS)

Você pode usar o **CLV · Clave** no celular de **duas formas**:

## Opção 1 — Instalar direto hoje pelo navegador (PWA — Zero loja)
1. Abra `https://clv-deploy.vercel.app/` no navegador do celular.
2. **Android (Chrome):** toque em **Instalar** no banner do topo (ou `⋮` → **Instalar aplicativo**).
3. **iPhone (Safari):** toque em **Compartilhar (`□↑`)** → **Adicionar à Tela de Início**.

O app abre em tela cheia (`standalone`), com ícone próprio, GPS nativo e fallback offline.

---

## Opção 2 — Gerar APK / App Nativo para Play Store e App Store (Capacitor)
No seu computador com **Node.js 20+** e **Android Studio** (ou **Xcode** no Mac):

```bash
cd mobile
npm install

# Android (gera projeto nativo e abre no Android Studio para gerar APK/AAB)
npm run android:add
npm run android:open

# iOS (somente macOS com Xcode)
npm run ios:add
npm run ios:open
```

Sempre que alterar `index.html` ou `styles/clave-ifood.css` na raiz, rode:

```bash
cd mobile
npm run cap:sync
```

> **Permissão de GPS no Android (`AndroidManifest.xml`):** ao gerar o projeto Android, confirme que as permissões `ACCESS_COARSE_LOCATION` e `ACCESS_FINE_LOCATION` estão presentes para o botão **"Usar minha localização atual (GPS)"** funcionar nativamente.
