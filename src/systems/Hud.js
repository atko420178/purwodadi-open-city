// Elemen antarmuka sederhana: info kota, pesan error, dan panel debug (?debug).

export function showInfo(text) {
  const info = document.createElement('div')
  info.style.cssText = `
    position:fixed;
    top:12px;
    left:12px;
    padding:10px 14px;
    color:white;
    background:rgba(0,0,0,.65);
    font:13px Arial;
    border-radius:8px;
    pointer-events:none;
  `
  info.textContent = text
  document.body.appendChild(info)
}

export function showError(message) {
  const box = document.createElement('div')
  box.style.cssText = `
    position:fixed;
    top:20px;
    left:20px;
    right:20px;
    padding:16px;
    background:#401b1b;
    color:white;
    font:14px Arial;
    z-index:10;
  `
  box.textContent = message
  document.body.appendChild(box)
}

/**
 * Panel debug (aktif dengan ?debug di URL): FPS, draw call, segitiga, geometri, tekstur.
 * Berguna untuk mengukur performa di perangkat sebenarnya.
 */
export function createDebugPanel(renderer, qualityName, extraLines = () => []) {
  const panel = document.createElement('div')
  panel.style.cssText = `
    position:fixed;
    top:12px;
    right:12px;
    padding:8px 12px;
    color:#bff7c4;
    background:rgba(0,0,0,.65);
    font:12px monospace;
    border-radius:8px;
    white-space:pre;
    pointer-events:none;
  `
  document.body.appendChild(panel)

  let frames = 0
  let last = performance.now()

  return function update() {
    frames++
    const now = performance.now()

    if (now - last < 500) return

    const fps = (frames * 1000) / (now - last)
    const { render, memory } = renderer.info

    panel.textContent =
      `kualitas   : ${qualityName}\n` +
      `FPS        : ${fps.toFixed(1)}\n` +
      `draw calls : ${render.calls}\n` +
      `segitiga   : ${render.triangles}\n` +
      `geometri   : ${memory.geometries}\n` +
      `tekstur    : ${memory.textures}` +
      extraLines().map((line) => `\n${line}`).join('')

    frames = 0
    last = now
  }
}
