import fs from 'node:fs'

const targetFile = process.argv[2]
if (!targetFile) {
    throw new Error('usage: node scripts/customize.mjs <path-to-config.js>')
}

const appName = process.env.APP_NAME || 'Whif AI'
const appPackage = process.env.APP_PACKAGE || 'com.whifai.chat'
const minSdk = Number(process.env.MIN_SDK || 34)
const compileSdk = Number(process.env.COMPILE_SDK || 37)
const targetSdk = Number(process.env.TARGET_SDK || 37)

let src = fs.readFileSync(targetFile, 'utf8')

function replaceAllSafe(from, to, label) {
    if (!src.includes(from)) {
        console.warn(`[WARN] customize skipped (${label}): anchor not found`)
        return
    }
    src = src.split(from).join(to)
}

replaceAllSafe("'com.Vali98.ChatterUIDev'", `'${appPackage}.dev'`, 'dev package id')
replaceAllSafe("'com.Vali98.ChatterUI'", `'${appPackage}'`, 'prod package id')
replaceAllSafe(
    "IS_DEV ? 'ChatterUI (DEV)' : 'ChatterUI'",
    `IS_DEV ? '${appName} (DEV)' : '${appName}'`,
    'app display name'
)

if (!src.includes(`minSdkVersion: ${minSdk}`)) {
    replaceAllSafe(
        'largeHeap: true,',
        `largeHeap: true,\n                        minSdkVersion: ${minSdk},\n                        compileSdkVersion: ${compileSdk},\n                        targetSdkVersion: ${targetSdk},`,
        'android sdk versions'
    )
}

fs.writeFileSync(targetFile, src, 'utf8')
console.log(
    `[OK] Customized ${targetFile} -> name="${appName}", pkg="${appPackage}", sdk=${minSdk}/${compileSdk}/${targetSdk}`
)
