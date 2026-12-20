import { regions } from './sections'
import type { Mirroring, Pattern } from './pattern'
// A full-screen triangle covers the viewport. One texel represents one
// stitch, regardless of how many repeats or grid lines are on screen.
const vertex = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`

const fragment = `#version 300 es
precision highp float;
uniform highp sampler2D stitches;
uniform highp sampler2D symbols;
uniform float atlasSide;
uniform highp sampler2D bands;
uniform int direction; // 0 single, 1 stacked rows, 2 side-by-side columns
uniform vec4 view; // origin x, origin y, pixels per stitch, canvas height
uniform vec2 dots; // spacing in pixels, opacity of halfway dots
uniform bvec4 flags; // repeat, grid, horizontal mirror, vertical mirror
out vec4 pixel;

vec4 background(vec2 point) {
  vec2 nearest = round(point * (2.0 / dots.x));
  vec2 offset = point - nearest * (dots.x * 0.5);
  float alpha = 1.0 - smoothstep(0.45, 1.45, length(offset));
  if (any(notEqual(mod(nearest, 2.0), vec2(0.0)))) alpha *= dots.y;
  return vec4(vec3(220,216,206) / 255.0, 1.0) * alpha;
}

void main() {
  vec2 point = vec2(gl_FragCoord.x, view.w - gl_FragCoord.y) - view.xy;
  vec2 cells = vec2(textureSize(stitches, 0));

  vec2 stitch = point / view.z;
  vec2 start=vec2(0.0), span=cells;
  if(direction!=0){
    vec2 wrapped=mod(stitch,cells);
    int band=int(direction==1 ? wrapped.y : wrapped.x);
    vec4 bounds=round(texelFetch(bands,ivec2(band,0),0)*255.0);
    start=bounds.xy;
    span=bounds.zw;
  }
  vec2 relative=stitch-start;
  vec2 edge=min(relative,span-relative)*view.z;
  float inset=min(edge.x,edge.y);
  if (!flags.x && (inset<0.0 || any(greaterThanEqual(relative,span)))) {
    pixel=background(point);
    return;
  }
  vec2 local=mod(stitch,cells);
  if(direction==1)local.x=start.x+mod(relative.x,span.x);
  if(direction==2)local.y=start.y+mod(relative.y,span.y);
  vec4 sampleColor=texelFetch(stitches,ivec2(floor(local)),0);
  if (sampleColor.a < 0.5) {
    pixel = background(point);
    return;
  }
  vec3 color = sampleColor.rgb;
  if (atlasSide > 0.0) {
    vec2 glyph = floor(color.rg * 255.0 + 0.5);
    color = texture(symbols, (glyph + fract(stitch)) / atlasSide).rgb;
  }
  if (flags.y && view.z >= 3.0) {
    vec2 gap = mod(point + 0.5, view.z);
    if (min(gap.x, gap.y) < 1.0)
      color = mix(color, vec3(72,48,31) / 255.0, 0.19);
  }
  vec2 center = abs(local - start - span * 0.5) * view.z;
  if ((flags.z && center.x < 1.0 && mod(stitch.y,0.7) < 0.35)
      || (flags.w && center.y < 1.0 && mod(stitch.x,0.7) < 0.35))
    color = vec3(50,40,52) / 255.0;
  if (flags.x && flags.y) {
    if (inset < 0.0) color = mix(color, vec3(255,253,247) / 255.0, 0.32);
    if (abs(inset) < 1.0) color = vec3(85,56,35) / 255.0;
  }
  pixel = vec4(color,1.0);
}`

export function createGpuGrid(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    failIfMajorPerformanceCaveat: true,
    powerPreference: 'high-performance',
  })
  if (!gl) return null
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  if (
    info &&
    /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i.test(
      gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
    )
  )
    return null

  const program = gl.createProgram()
  if (!program) return null
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) {
      gl.deleteProgram(program)
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Grid shader unavailable', gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    return null
  }
  const texture = gl.createTexture()
  if (!texture) {
    gl.deleteProgram(program)
    return null
  }
  gl.useProgram(program)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.disable(gl.DITHER)
  const atlas = gl.createTexture()
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, atlas)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    null,
  )
  gl.uniform1i(gl.getUniformLocation(program, 'symbols'), 1)
  const atlasSide = gl.getUniformLocation(program, 'atlasSide')
  gl.activeTexture(gl.TEXTURE0)
  const bands = gl.createTexture()
  gl.activeTexture(gl.TEXTURE2)
  gl.bindTexture(gl.TEXTURE_2D, bands)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.uniform1i(gl.getUniformLocation(program, 'bands'), 2)
  const direction = gl.getUniformLocation(program, 'direction')
  gl.activeTexture(gl.TEXTURE0)
  const view = gl.getUniformLocation(program, 'view')
  const dots = gl.getUniformLocation(program, 'dots')
  const flags = gl.getUniformLocation(program, 'flags')
  return {
    setSections(p: Pattern) {
      const stacked = p.sections?.axis !== 'columns'
      const size = stacked ? p.h : p.w
      const data = new Uint8Array(size * 4)
      let index = 0
      for (const r of regions(p)) {
        for (let i = 0; i < (stacked ? r.h : r.w); i++) {
          data.set([r.x, r.y, r.w, r.h], index)
          index += 4
        }
      }
      gl.activeTexture(gl.TEXTURE2)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        size,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        data,
      )
      gl.uniform1i(direction, !p.sections ? 0 : stacked ? 1 : 2)
      gl.activeTexture(gl.TEXTURE0)
    },
    setSymbols(image: HTMLCanvasElement | undefined, side: number) {
      if (image) {
        gl.activeTexture(gl.TEXTURE1)
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          image,
        )
        gl.activeTexture(gl.TEXTURE0)
      }
      gl.uniform1f(atlasSide, side)
    },
    upload(pixels: ImageData) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        pixels.width,
        pixels.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels.data,
      )
    },
    draw(
      x: number,
      y: number,
      unit: number,
      spacing: number,
      fade: number,
      repeat: boolean,
      grid: boolean,
      mirror: Mirroring,
    ) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform4f(view, x, y, unit, canvas.height)
      gl.uniform2f(dots, spacing, fade)
      gl.uniform4i(flags, +repeat, +grid, +mirror.horizontal, +mirror.vertical)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    destroy() {
      gl.deleteTexture(bands)
      gl.deleteTexture(atlas)
      gl.deleteTexture(texture)
      gl.deleteProgram(program)
    },
  }
}
