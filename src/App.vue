<template>
    <n-config-provider>
        <div class="p-20 max-w-6xl mx-auto">
            <n-card title="CDN Audio Cutter (Client-side)">
                <n-form :model="form" label-placement="left" label-width="140">

                    <n-form-item label="Select Audio File">

                        <input type="file" @change="onFileChange" accept="audio/*" />
                    </n-form-item>


                    <div class="grid" style="grid-template-columns: 1fr 1fr; gap: 12px;">
                        <audio ref="sourceAudio" controls :src="sourceObjectUrl" style="width: 800px;" />
                        <n-space>
                            <n-spin :spinning="loading" size="small">
                                <p> </p>
                            </n-spin>
                        </n-space>
                    </div>


                    <n-divider>Cutting Options</n-divider>


                    <div class="grid" style="grid-template-columns: 1fr 1fr; gap: 12px; width: 500px;">
                        <n-form-item label="Start (mm:ss or s)">
                            <n-input v-model:value="form.startStr" placeholder="0:05 or 5" />
                        </n-form-item>
                        <n-form-item label="End (mm:ss or s)">
                            <n-input v-model:value="form.endStr" placeholder="0:17 or 17" />
                        </n-form-item>
                    </div>


                    <n-space class="mt-4">
                        <n-button type="success" @click="cutAndPreview" :disabled="!sourceBuffer">Cut &
                            Preview</n-button>
                        <n-button type="tertiary" @click="resetClip" :disabled="!clipUrl">Reset Clip</n-button>
                    </n-space>

                    <n-divider v-if="clipUrl">Clip Preview</n-divider>
                    <div v-if="clipUrl">
                        <audio :src="clipUrl" controls style="width:100%" />



                        <!-- Name generator -->
                        <div class="p-6 max-w-md mx-auto space-y-4">
                            <n-space>
                                <n-form-item label="Album">
                                    <n-select style="width: 200px;" v-model:value="selectedAlbum" :options="cdOptions"
                                        placeholder="Select CD" />
                                </n-form-item>


                                <n-form-item label="CD Number">
                                    <n-input v-model:value="selectedCDNumber" placeholder="example name" />
                                </n-form-item>

                                <!-- Text input -->
                                <n-form-item label="Audio Number">
                                    <n-input v-model:value="selectedAudioNumber" placeholder="example name" />
                                </n-form-item>

                            </n-space>
                            <!-- Dropdown 1 -->

                            <n-space>
                                <n-form-item label="Name tags">
                                    <n-input style="width: 200px;" v-model:value="nameTags"
                                        placeholder="example name" />
                                </n-form-item>

                                <!-- Generated Compound Name -->
                                <n-form-item label="Generated Name">
                                    <n-input style="width: 520px;" :value="compoundName" disabled />
                                </n-form-item>
                            </n-space>

                        </div>
                        <n-form-item label="Output Filename">
                            <n-input v-model:value="form.filename" style="width:500px" placeholder="clip.wav" />
                        </n-form-item>

                        <n-space class="mt-3">
                            <n-button type="primary" @click="downloadClip">Download</n-button>
                            <span>→ Will download as <strong>{{ downloadName }}</strong></span>
                        </n-space>
                    </div>
                </n-form>
            </n-card>
        </div>
    </n-config-provider>
</template>

<script setup>
import { ref, reactive, computed, onBeforeUnmount } from 'vue'
import { useMessage, NConfigProvider, NCard, NForm, NFormItem, NInput, NButton, NSpace, NDivider, NAlert, NSpin, NSelect } from 'naive-ui'

const message = useMessage()

const form = reactive({
    url: '',
    startStr: '0',
    endStr: '',
    filename: 'clip.wav',
})

const loading = ref(false)
const sourceAudio = ref(null)
const sourceArrayBuffer = ref(null)
const sourceBuffer = ref(null) // AudioBuffer
const sourceObjectUrl = ref('')
const duration = ref(0)

const clipUrl = ref('')
const clipBlob = ref(null)

const sourceReady = computed(() => !!sourceBuffer.value)
const downloadName = computed(() => (form.filename?.trim() || 'clip.wav'))

function formatTime(sec) {
    if (!Number.isFinite(sec)) return '0:00'
    const s = Math.max(0, Math.floor(sec))
    const m = Math.floor(s / 60)
    const r = s % 60
    return `${m}:${r.toString().padStart(2, '0')}`
}

function parseTimeToSeconds(str) {
    if (!str) return 0
    const t = String(str).trim()
    if (/^\d+(?:\.\d+)?$/.test(t)) return parseFloat(t)
    const parts = t.split(':').map(Number)
    if (parts.some(n => Number.isNaN(n))) return 0
    if (parts.length === 2) return parts[0] * 60 + parts[1]        // mm:ss
    if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / (parts[2] < 10 ? 10 : 100) // mm:ss:x or mm:ss:xx
    return 0
}


async function onFileChange(e) {
    resetAll()
    const file = e.target.files[0]
    if (!file) return
    form.filename = file.name || 'clip.wav'
    loading.value = true
    try {
        const ab = await file.arrayBuffer()
        sourceArrayBuffer.value = ab

        const audioCtx = new (window.AudioContext || window.webkitAudioContext)()
        const buffer = await audioCtx.decodeAudioData(ab.slice(0))
        sourceBuffer.value = buffer
        duration.value = buffer.duration

        // object URL for preview
        const blob = new Blob([ab])
        sourceObjectUrl.value = URL.createObjectURL(blob)

        message.success('Source loaded')
    } catch (err) {
        console.error(err)
        message.error('Failed to read/parse audio file.')
    } finally {
        loading.value = false
    }
}


function validateRange(startSec, endSec) {
    if (!sourceBuffer.value) return 'Load a source first.'
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) return 'Invalid time format.'
    if (startSec < 0 || endSec < 0) return 'Times must be ≥ 0.'
    if (endSec <= startSec) return 'End must be greater than start.'
    if (startSec >= sourceBuffer.value.duration) return 'Start is beyond duration.'
    if (endSec > sourceBuffer.value.duration) return 'End exceeds duration.'
    return null
}

function cutBuffer(buffer, startSec, endSec) {
    const { numberOfChannels, sampleRate, length } = buffer
    const startFrame = Math.floor(startSec * sampleRate)
    const endFrame = Math.floor(endSec * sampleRate)
    const frameCount = Math.max(0, endFrame - startFrame)

    const out = new AudioBuffer({ length: frameCount, numberOfChannels, sampleRate })
    for (let ch = 0; ch < numberOfChannels; ch++) {
        const inData = buffer.getChannelData(ch).subarray(startFrame, endFrame)
        out.copyToChannel(inData, ch, 0)
    }
    return out
}

function audioBufferToWavBlob(buffer) {
    const numCh = buffer.numberOfChannels
    const sampleRate = buffer.sampleRate
    const length = buffer.length

    // Interleave (for 2ch) or just write mono, 32-bit float -> 16-bit PCM
    const channels = []
    for (let ch = 0; ch < numCh; ch++) channels.push(buffer.getChannelData(ch))

    const bytesPerSample = 2
    const blockAlign = numCh * bytesPerSample
    const dataSize = length * blockAlign
    const bufferSize = 44 + dataSize
    const wavBuffer = new ArrayBuffer(bufferSize)
    const view = new DataView(wavBuffer)

    // RIFF header
    writeString(view, 0, 'RIFF')
    view.setUint32(4, 36 + dataSize, true)
    writeString(view, 8, 'WAVE')
    // fmt chunk
    writeString(view, 12, 'fmt ')
    view.setUint32(16, 16, true) // PCM chunk size
    view.setUint16(20, 1, true) // format = PCM
    view.setUint16(22, numCh, true)
    view.setUint32(24, sampleRate, true)
    view.setUint32(28, sampleRate * blockAlign, true) // byte rate
    view.setUint16(32, blockAlign, true) // block align
    view.setUint16(34, 16, true) // bits per sample
    // data chunk
    writeString(view, 36, 'data')
    view.setUint32(40, dataSize, true)

    // Write interleaved PCM
    let offset = 44
    for (let i = 0; i < length; i++) {
        for (let ch = 0; ch < numCh; ch++) {
            const sample = Math.max(-1, Math.min(1, channels[ch][i] || 0))
            const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff
            view.setInt16(offset, int16, true)
            offset += 2
        }
    }

    return new Blob([wavBuffer], { type: 'audio/wav' })
}

function writeString(view, offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
}

function revoke(url) {
    if (url) URL.revokeObjectURL(url)
}

function resetAll() {
    revoke(sourceObjectUrl.value)
    sourceObjectUrl.value = ''
    sourceArrayBuffer.value = null
    sourceBuffer.value = null
    duration.value = 0
    resetClip()
}

function resetClip() {
    revoke(clipUrl.value)
    clipUrl.value = ''
    clipBlob.value = null
}

function cutAndPreview() {
    if (!sourceBuffer.value) {
        message.error('Load a source first.')
        return
    }
    const start = parseTimeToSeconds(form.startStr)
    const end = parseTimeToSeconds(form.endStr || String(duration.value))
    const err = validateRange(start, end)
    if (err) {
        message.error(err)
        return
    }

    try {
        const cut = cutBuffer(sourceBuffer.value, start, end)
        const blob = audioBufferToWavBlob(cut)
        clipBlob.value = blob
        revoke(clipUrl.value)
        clipUrl.value = URL.createObjectURL(blob)
        message.success(`Created clip ${formatTime(end - start)}`)
    } catch (e) {
        console.error(e)
        message.error('Failed to cut audio')
    }
}

function downloadClip() {
    if (!clipBlob.value) {
        message.error('Create a clip first.')
        return
    }
    const a = document.createElement('a')
    a.href = clipUrl.value
    a.download = downloadName.value.endsWith('.wav') ? downloadName.value : `${downloadName.value}.wav`
    document.body.appendChild(a)
    a.click()
    a.remove()
}

onBeforeUnmount(() => {
    revoke(sourceObjectUrl.value)
    revoke(clipUrl.value)
})

// Code for name generation
const cdOptions = [
    { label: 'CD106', value: 'CD' },
    { label: 'CDPV', value: 'CDPV' },
    { label: 'CDSS', value: 'CDSS' },
    { label: 'CDKTNK', value: 'CDKTNK' },
    { label: 'CDCV', value: 'CDCV' },
    { label: 'CDP', value: 'CDP' },
    { label: 'CDSPA', value: 'CDSPA' },
    { label: 'CDSA', value: 'CDSA' },
    { label: 'CDA', value: 'CDA' },
    { label: 'CDSAB', value: 'CDSAB' },
    { label: 'CDS', value: 'CDS' },
    { label: 'CDKE', value: 'CDKE' },
]


const selectedAlbum = ref('')
const selectedCDNumber = ref('')
const selectedAudioNumber = ref('')
const nameTags = ref('')

// Computed compound name
const compoundName = computed(() => {

    var startTime = form.startStr.split(":").length == 3 ? (form.startStr.split(":")[0] + ":" + form.startStr.split(":")[1]) : form.startStr;
    var endTime = form.endStr.split(":").length == 3 ? (form.endStr.split(":")[0] + ":" + form.endStr.split(":")[1]) : form.endStr;

    startTime = "00-" + startTime.replace(":", "-")
    endTime = "00-" + endTime.replace(":", "-")

    if (!selectedAlbum.value || !selectedCDNumber.value || !selectedAudioNumber.value || !nameTags.value) return ''
    var genFileName = `${nameTags.value.replace(/ /g, "_")}-${selectedAlbum.value + selectedCDNumber.value}-${selectedAudioNumber.value}-S${startTime}-E${endTime}`
    form.filename = genFileName;
    return genFileName;
})
//Code for name generation ends




</script>

<style>
html,
body,
#app {
    height: 100%;
    margin: 0;
}

body {
    font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, "Helvetica Neue", Arial, "Apple Color Emoji", "Segoe UI Emoji";
}

.p-20 {
    padding: 20px;
}

.max-w-6xl {
    max-width: 1120px;
}

.mx-auto {
    margin-left: auto;
    margin-right: auto;
}

.mt-3 {
    margin-top: 12px;
}

.mt-4 {
    margin-top: 16px;
}

.grid {
    display: grid;
}
</style>