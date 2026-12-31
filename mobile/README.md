# CLV · Clave — App Mobile (Android & iOS)

Você pode distribuir e instalar o **CLV · Clave** no celular de **três formas**:

1. **Android — Download direto (`.apk`) já no ar:** `https://clv-deploy.vercel.app/downloads/CLV-Clave.apk` (acionado automaticamente pelo botão **Baixar** no site).
2. **Publicação Oficial — Apple App Store (iPhone / TestFlight) e Google Play Store (Android):**
   - Siga o guia completo passo a passo em **[PUBLICACAO_LOJAS.md](./PUBLICACAO_LOJAS.md)**.
   - Inclui automação pronta em [`../codemagic.yaml`](../codemagic.yaml) para compilar e subir o app de iPhone para o **TestFlight / App Store** sem precisar de Mac.
   - Assim que publicar, preencha as URLs das lojas em [`../store-config.js`](../store-config.js) para o botão **Baixar** abrir direto a App Store (iPhone) e a Google Play Store (Android) em 1 clique.
3. **Instalação via Navegador (PWA):** basta abrir `https://clv-deploy.vercel.app/` no celular.

## Comandos locais (Capacitor 7)

```bash
cd mobile
npm install

# Android (.apk ou .aab para Google Play)
npm run android:aab   # gera Android App Bundle (.aab)
npm run android:apk   # gera APK direto
npm run android:open  # abre no Android Studio com ícones e permissões aplicadas

# iOS (macOS com Xcode — ou use codemagic.yaml sem Mac)
npm run ios:add
npm run ios:brand
npm run ios:open
```
