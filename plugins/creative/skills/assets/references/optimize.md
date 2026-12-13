# Optimization recipes

Free, open-source CLIs only. Names, versions and flags checked on 2026-12-13 against the tools' sources and docs
(links below); run each tool's `--help` before relying on a flag, because they change between releases. Never
overwrite the original: write to a new file and keep sources out of the shipped folders.

| Tool | Install | Checked |
| --- | --- | --- |
| glTF-Transform CLI | `npm install --global @gltf-transform/cli` | 4.5.1, [gltf-transform.dev/cli](https://gltf-transform.dev/cli), MIT |
| KTX-Software (`ktx`, `toktx`) | release binaries from [KhronosGroup/KTX-Software](https://github.com/KhronosGroup/KTX-Software/releases) | [`ktx create` reference](https://github.khronos.org/KTX-Software/ktxtools/ktx_create.html) |
| gltfpack (meshoptimizer) | native binary from [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer/releases), or `npm install --global gltfpack` (1.3.0) | [gltf/README.md](https://github.com/zeux/meshoptimizer/blob/master/gltf/README.md), MIT |
| `avifenc` (libavif), `cwebp` (libwebp) | the OS package manager (`libavif`, `webp`) | [libavif](https://github.com/AOMediaCodec/libavif), [cwebp](https://developers.google.com/speed/webp/docs/cwebp) |
| fontTools | `pip install fonttools brotli` (brotli is needed for WOFF2) | [fontTools subset](https://fonttools.readthedocs.io/en/latest/subset/), MIT |

## glTF and GLB

Inspect first, then optimize in one pass:

```bash
gltf-transform inspect source/robot.glb
gltf-transform optimize source/robot.glb public/models/robot.glb --compress meshopt --texture-compress ktx2 --texture-size 2048
```

- `--compress`: `meshopt` (the default; compresses geometry and animation, small decoder), `draco` (often smaller
  geometry, larger decoder, geometry only), `quantize` or `false`. Pick one per project, so the page loads one decoder:
  three.js needs `MeshoptDecoder` or `DRACOLoader` set on its `GLTFLoader` (Drei's `useGLTF` sets both up).
- `--texture-compress`: `ktx2` (stays compressed in GPU memory; needs KTX-Software's `toktx` on the PATH, see below),
  `webp` or `avif` (smaller downloads, decoded to raw pixels on the GPU), `auto` (the default: recompress in the
  original format) or `false`. With `ktx2`, colour textures become ETC1S and normal, occlusion and
  metallic-roughness maps UASTC.
- `--texture-size`: the longest side in pixels (default 2048); match `creative.budget.assets.textureMaxPx`.
- `--simplify` is on by default and changes the mesh: compare the result in the scene before shipping it, and turn it
  off (`--simplify false`) for hard-surface models whose silhouette must stay exact.
- Finer control, one step at a time: `gltf-transform meshopt in.glb out.glb --level medium`,
  `gltf-transform draco in.glb out.glb --method edgebreaker`, `gltf-transform resize in.glb out.glb --width 1024 --height 1024`.

The alternative is gltfpack: `gltfpack -i source/robot.glb -o public/models/robot.glb -cc -tc` (`-cc` meshopt with
extra compression, `-tc` KTX2 textures with Basis Universal, `-si 0.5` simplifies to half the triangles). Its README
recommends the native binary over npm for large files and texture compression.

The three.js loader needs the Basis transcoder (`KTX2Loader.setTranscoderPath`) for KTX2 textures; serve the
transcoder files from the app, not a third-party CDN, unless the project already uses one.

## Textures (KTX2 and Basis Universal)

Textures inside a glTF go through `gltf-transform` (above). A standalone texture (an environment map, a texture a shader
loads) is encoded with KTX-Software's `ktx create`:

```bash
# colour: ETC1S, small, some quality loss
ktx create --format R8G8B8A8_SRGB --encode basis-lz --qlevel 192 --generate-mipmap source/albedo.png public/textures/albedo.ktx2
# normal and data maps: UASTC, larger, near lossless; zstd shrinks the download
ktx create --format R8G8B8A8_UNORM --encode uastc-ldr-4x4 --uastc-quality 2 --zstd 18 --generate-mipmap source/normal.png public/textures/normal.ktx2
```

- `--format` is required; sRGB for colour, UNORM for normals and data.
- `basis-lz` (ETC1S) takes `--clevel` (0–6) and `--qlevel` (1–255) and cannot be combined with `--zstd`.
  `uastc-ldr-4x4` takes `--uastc-quality` (0–4) and the `--uastc-rdo*` options; the bare `uastc` value is a deprecated
  alias.
- `gltf-transform etc1s` and `gltf-transform uastc` (with `--slots`, `--quality`, `--level`, `--rdo`, `--zstd`)
  call `toktx`. Newer KTX-Software documentation describes the `ktx` tool and no longer lists `toktx`; if your
  install has no `toktx`, encode with `ktx create` and reference the `.ktx2` files, or use gltfpack.
- Power-of-two sizes (1024, 2048) are the safe choice for mipmaps and older GPUs.
- HDR environment maps: prefer a 1K or 2K `.hdr` (or a prefiltered KTX2) over a 4K `.exr`; the asset budget limits
  both dimensions and bytes.

## Images (AVIF, WebP, crops)

Export one file per breakpoint crop from the source, then encode:

```bash
avifenc -q 60 source/hero-wide.png public/images/hero-wide.avif
cwebp -q 78 -resize 1600 0 source/hero-wide.png -o public/images/hero-wide.webp
```

- `avifenc -q` (0–100) sets quality; `avifenc --help` lists the speed and per-channel options of the installed version.
  `cwebp -q` (0–100, default 75), `-resize <w> <h>` (0 keeps the aspect ratio), `-crop x y w h` before resizing.
- **Art-directed crops:** a different crop per breakpoint, not one image scaled down. Serve them with `<picture>`, AVIF
  first, WebP next, and the subject inside the safe area of every crop:

  ```html
  <picture>
    <source media="(min-width: 64rem)" type="image/avif" srcset="/images/hero-wide.avif">
    <source media="(min-width: 64rem)" type="image/webp" srcset="/images/hero-wide.webp">
    <source type="image/avif" srcset="/images/hero-tall.avif">
    <img src="/images/hero-tall.webp" width="900" height="1200" alt="…" fetchpriority="high">
  </picture>
  ```

- Always set `width` and `height` (or `aspect-ratio`), so nothing shifts while it loads; `loading="lazy"` below the
  fold, never on the largest above-the-fold image. Next's `<Image>` and Nuxt Image generate these formats from one
  source; then commit only the source size the layout needs.

## Fonts

```bash
fonttools subset source/Display.ttf --unicodes="0000-00FF,0130-0131,0152-0153,011E-011F,015E-015F" \
  --layout-features="kern,liga,calt" --flavor=woff2 --output-file=public/fonts/Display-latin.woff2
```

- `--unicodes` takes hex code points and ranges; cover every language the site ships (the example adds the Turkish
  letters to Basic Latin and Latin-1). `--text-file` subsets to the characters of a file, useful for a display face
  used only in headlines, but every later copy change then needs a new subset.
- `--layout-features` keeps the OpenType features the typography uses (`=` replaces the list, `+=` adds); `*` keeps
  all of them.
- WOFF2 only, one file per family and axis range in use; a variable font often beats three static weights.
- `font-display`: `swap` for text faces (the text shows at once in the fallback), `optional` or `swap` with a tuned
  fallback (`size-adjust`, `ascent-override`) for a display face whose swap would shift the layout. Preload only the
  face the first view needs.
- Check the licence first (`provenance.md`): subsetting and converting are modifications.

## Rive and Lottie

- Measure what ships: `ls -l public/anim` and the runtime's size in the bundle report.
- **Rive:** export only the artboards, state machines and animations the page uses; images inside a `.riv` file are
  often most of its size, so compress them before import or load them as referenced assets. The runtime
  (`@rive-app/canvas`, or the WebGL2 runtime only when needed) is loaded lazily with the section.
- **Lottie:** prefer dotLottie (`.lottie`, a zipped archive that the `@lottiefiles/dotlottie-web` player, 0.83.2,
  plays alongside plain `.json`) over raw JSON; remove hidden layers and embedded raster images, round keyframe
  precision in the export settings, and replace a Lottie that only fades or moves with CSS.
- A Lottie `.json` is not seen by `asset-budget.mjs` (the extension is too generic); record it in
  `PROVENANCE.json` anyway.
