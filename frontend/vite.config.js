import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  plugins:[react(),tailwindcss(),VitePWA({
    registerType:'autoUpdate',
    manifest:{name:'Nyay Sathi',short_name:'Nyay Sathi',theme_color:'#16324f',display:'standalone',start_url:'/'},
    workbox:{navigateFallback:'/index.html'},
  })],
  server:{port:5173,proxy:{'/api':'http://127.0.0.1:3000'}},
});
