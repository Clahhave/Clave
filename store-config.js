/**
 * Links oficiais das lojas do aplicativo CLV · Clave.
 *
 * Assim que o app for publicado (ou liberado no TestFlight / Play Store),
 * basta preencher as URLs abaixo e fazer o deploy:
 *
 * - iPhone (iOS): quando `iosAppStoreUrl` estiver preenchido, clicar em "Baixar"
 *   abre direto a App Store / TestFlight em 1 toque, sem passar pelo guia do Safari.
 *   Exemplo TestFlight: "https://testflight.apple.com/join/SEU_CODIGO"
 *   Exemplo App Store:  "https://apps.apple.com/br/app/clv-clave/id0000000000"
 *
 * - Android: quando `androidPlayStoreUrl` estiver preenchido, clicar em "Baixar"
 *   abre direto a Google Play Store. Enquanto estiver vazio, baixa o APK direto.
 *   Exemplo Play Store: "https://play.google.com/store/apps/details?id=app.clave.marketplace"
 */
window.CLV_STORE_LINKS = {
  iosAppStoreUrl: '',
  androidPlayStoreUrl: '',
  apkFallbackUrl: '/downloads/CLV-Clave.apk',
  supportEmail: 'clahhve@gmail.com'
};
