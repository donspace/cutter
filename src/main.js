import { createApp, h } from 'vue'
import App from './App.vue'
import { NMessageProvider } from 'naive-ui'

createApp({
    render() {
        return h(NMessageProvider, null, { default: () => h(App) })
    }
}).mount('#app')