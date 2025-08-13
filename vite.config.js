import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
    plugins: [vue()],
    base: '/cutter/',
    build: {
        outDir: 'docs'            // output folder set to docs
    },
})