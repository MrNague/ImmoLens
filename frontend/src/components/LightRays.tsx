import { useEffect, useRef } from 'react'

/**
 * Decorative light rays: icy cyan arcs of fine lines sweeping over a
 * near-black surface, drawn by a small WebGL fragment shader on a canvas
 * that fills its parent. Hidden from assistive technology. Without WebGL the
 * canvas stays empty and the parent's own background shows; under
 * prefers-reduced-motion it draws one still frame.
 */

const VERTEX = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAGMENT = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;

void main() {
  vec2 p = gl_FragCoord.xy / uRes.y;
  float aspect = uRes.x / uRes.y;
  // The arcs bend around a point far below the left half of the surface.
  vec2 d = p - vec2(aspect * 0.32, -0.95);
  float r = length(d);
  float a = atan(d.y, d.x);
  float t = uTime;

  // Let the arcs breathe a little.
  float rw = r + 0.06 * sin(a * 3.0 + t * 0.22) + 0.03 * sin(a * 7.0 - t * 0.35);

  // Broad bands of light, made of fine parallel lines.
  float bands = pow(0.5 + 0.5 * sin(rw * 5.0 - t * 0.45), 2.0);
  float fine = smoothstep(0.25, 1.0, 0.5 + 0.5 * sin(rw * 240.0));
  // Diagonal rays sliding across the arcs.
  float rays = pow(0.5 + 0.5 * sin(a * 14.0 + rw * 4.0 + t * 0.12), 3.0);

  float light = bands * (0.35 + 0.65 * fine) * (0.25 + 0.75 * rays);
  vec3 deep = vec3(0.04, 0.32, 0.50);
  vec3 ice = vec3(0.42, 0.90, 0.98);
  vec3 col = mix(deep, ice, bands) * light * 1.6;
  // Soft glow along the bands, then white-hot highlights.
  col += ice * bands * rays * 0.12;
  col += vec3(0.88, 0.97, 1.0) * pow(light, 2.5) * 0.7;

  gl_FragColor = vec4(vec3(0.012, 0.02, 0.035) + col, 1.0);
}
`

const FRAME_MS = 1000 / 30

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

export default function LightRays({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const host = canvas?.parentElement
    if (!canvas || !host) return
    let gl: WebGLRenderingContext | null = null
    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
    } catch {
      gl = null
    }
    if (!gl) return

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX)
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
    const program = gl.createProgram()
    if (!vs || !fs || !program) return
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
    gl.useProgram(program)

    // One triangle that covers the whole viewport.
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)
    const uRes = gl.getUniformLocation(program, 'uRes')
    const uTime = gl.getUniformLocation(program, 'uTime')

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const start = performance.now()
    let raf = 0
    let last = 0
    let visible = true

    function resize() {
      const rect = host!.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas!.width = Math.max(1, Math.round(rect.width * dpr))
      canvas!.height = Math.max(1, Math.round(rect.height * dpr))
      gl!.viewport(0, 0, canvas!.width, canvas!.height)
    }

    function draw(now: number) {
      gl!.uniform2f(uRes, canvas!.width, canvas!.height)
      // A fixed moment when still, so the frame always looks the same.
      gl!.uniform1f(uTime, reduced ? 12 : (now - start) / 1000 + 12)
      gl!.drawArrays(gl!.TRIANGLES, 0, 3)
    }

    function frame(now: number) {
      raf = requestAnimationFrame(frame)
      if (!visible || now - last < FRAME_MS) return
      last = now
      draw(now)
    }

    resize()
    draw(performance.now())
    canvas.dataset.ready = 'true'

    const ro =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            resize()
            draw(performance.now())
          })
    ro?.observe(host)

    if (reduced) return () => ro?.disconnect()

    const io =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting
          })
    io?.observe(host)
    raf = requestAnimationFrame(frame)

    return () => {
      cancelAnimationFrame(raf)
      ro?.disconnect()
      io?.disconnect()
    }
  }, [])

  return <canvas ref={ref} className={`light-rays${className ? ` ${className}` : ''}`} aria-hidden="true" />
}
