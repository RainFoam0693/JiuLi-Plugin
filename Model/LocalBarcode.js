import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader"

// 两种二维码识别共用同一个本地 WASM 模块，不在首次解码时访问 CDN。
const require = createRequire(import.meta.url)
const wasmPath = require.resolve("zxing-wasm/reader/zxing_reader.wasm")
prepareZXingModule({ overrides: { wasmBinary: await readFile(wasmPath) } })

export { readBarcodes }
