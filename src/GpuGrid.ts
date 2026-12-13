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
uniform vec4 view; // origin x, origin y, pixels per stitch, canvas height
uniform bvec3 flags; // repeat, grid, mirror
out vec4 pixel;

void main() {
  vec2 point = vec2(gl_FragCoord.x, view.w - gl_FragCoord.y) - view.xy;
  vec2 cells = vec2(textureSize(stitches, 0));
  vec2 tile = cells * view.z;
  vec2 edge = min(point, tile - point);
  float inset = min(edge.x, edge.y);
  if (!flags.x && inset < 0.0) {
    pixel = vec4(0.0);
    return;
  }
  vec2 stitch = point / view.z;
  vec3 color = texture(stitches, stitch / cells).rgb;
  if (flags.y && view.z >= 3.0) {
    vec2 gap = mod(point + 0.5, view.z);
    if (min(gap.x, gap.y) < 1.0)
      color = mix(color, vec3(72,48,31) / 255.0, 0.19);
  }
  if (flags.z && abs(mod(point.x,tile.x) - tile.x * 0.5) < 1.0
      && mod(stitch.y,0.7) < 0.35)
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
  const view = gl.getUniformLocation(program, 'view')
  const flags = gl.getUniformLocation(program, 'flags')
  return {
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
      repeat: boolean,
      grid: boolean,
      mirror: boolean,
    ) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform4f(view, x, y, unit, canvas.height)
      gl.uniform3i(flags, +repeat, +grid, +mirror)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    destroy() {
      gl.deleteTexture(texture)
      gl.deleteProgram(program)
    },
  }
}
