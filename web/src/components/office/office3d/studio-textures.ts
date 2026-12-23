import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from "three"

const TILE_SIZE = 256
const PLANKS = 8
const BOARD_TONES = [228, 213, 237, 220, 207, 231, 217, 234]

// Staggered seams and low-contrast grain read at a distance without adding
// geometry or a render pass.
export function studioFloorTexture(width: number, depth: number) {
  const pixels = new Uint8Array(TILE_SIZE * TILE_SIZE * 4)
  const boardHeight = TILE_SIZE / PLANKS
  for (let y = 0; y < TILE_SIZE; y += 1) {
    const board = Math.floor(y / boardHeight)
    const row = y % boardHeight
    const joint = (board * 89 + 43) % TILE_SIZE
    const tone = BOARD_TONES[board] ?? 220
    for (let x = 0; x < TILE_SIZE; x += 1) {
      const seam = row === 0 || x === joint
      const grain = Math.sin(row * 1.4 + Math.sin(x * 0.045 + board) * 2) * 3
      const variation = ((x * 41 + y * 61) % 13) / 3 - 2
      const shade = Math.round(tone + grain + variation + (seam ? -26 : row === 1 ? 9 : 0))
      const i = (y * TILE_SIZE + x) * 4
      pixels[i] = shade
      pixels[i + 1] = shade - 9
      pixels[i + 2] = shade - 20
      pixels[i + 3] = 255
    }
  }
  const texture = new DataTexture(pixels, TILE_SIZE, TILE_SIZE)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(width / 3.8, depth / 2.4)
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

// A transparent soft stamp for moving figures and desk-lamp light pools.
// Both use the same texture and never take part in the baked shadow pass.
export function studioFalloffTexture() {
  const size = 64
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const radius = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2
      const darkness = Math.max(0, 1 - radius * radius) ** 2
      const offset = (y * size + x) * 4
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255
      pixels[offset + 3] = Math.round(darkness * 255)
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

export function studioTextileTexture() {
  const size = 32
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const shade = 224 + ((x + y) % 4 < 2 ? 18 : 0) + (x % 3) * 4
      const offset = (y * size + x) * 4
      pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = shade
      pixels[offset + 3] = 255
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(28, 24)
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export function studioWalnutTexture() {
  const width = 128
  const height = 64
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const grain = Math.sin(y * 0.62 + Math.sin(x * 0.058) * 2.5) * 7
      const thin = Math.sin(y * 2.32 + Math.sin(x * 0.026) * 3.6) * 4
      const figure = Math.sin(y * 0.17 + x * 0.01) * 5
      const value = Math.round(224 + grain + thin + figure)
      const offset = (y * width + x) * 4
      pixels[offset] = value + 6
      pixels[offset + 1] = value
      pixels[offset + 2] = value - 9
      pixels[offset + 3] = 255
    }
  }
  const texture = new DataTexture(pixels, width, height)
  texture.colorSpace = SRGBColorSpace
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export function studioPrintTexture() {
  const width = 128
  const height = 96
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const farHill = y < 31 + Math.sin(x * 0.05 + 3) * 8 + Math.cos(x * 0.1) * 6
      const nearHill = y < 18 + Math.sin(x * 0.045 + 0.24) * 7
      const sun = Math.hypot(x - 86, y - 64) < 14
      const color = x < 5 || x >= width - 5 || y < 5 || y >= height - 5 ? [226, 208, 178]
        : nearHill ? [45, 98, 97]
          : farHill ? [116, 149, 140]
            : sun ? [211, 128, 77] : [238, 219, 180]
      pixels.set([...color, 255], (y * width + x) * 4)
    }
  }
  const texture = new DataTexture(pixels, width, height)
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}
