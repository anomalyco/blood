import { useEffect, useRef, type ElementType } from "react"

let measureCtx: CanvasRenderingContext2D | null = null
const getCtx = () => {
  if (typeof document === "undefined") return null
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d")
  return measureCtx
}

export function Justified({ text, as: Tag = "p", className }: { text: string; as?: ElementType; className?: string }) {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = ref.current
    const ctx = getCtx()
    if (!el || !ctx) return

    const compose = () => {
      const width = el.clientWidth
      if (!width) return
      const st = getComputedStyle(el)
      ctx.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`
      const words = text.trim().split(/\s+/)
      const wWidths = words.map(w => ctx.measureText(w).width)
      const spW = ctx.measureText(" ").width
      const n = words.length
      const dp = new Float64Array(n + 1).fill(Infinity)
      const prev = new Int32Array(n + 1).fill(-1)
      dp[0] = 0
      for (let i = 0; i < n; i++) {
        if (dp[i] === Infinity) continue
        let lineW = 0
        for (let j = i; j < n; j++) {
          lineW += wWidths[j]! + (j > i ? spW : 0)
          if (lineW > width * 1.02 && j > i) break
          const isLast = j === n - 1
          const slack = width - lineW
          const gaps = j - i
          let cost = 0
          if (lineW > width) cost = 1e6 + (lineW - width) * 1e4
          else if (!isLast) cost = gaps > 0 ? Math.pow((slack / gaps) / spW, 2.4) * 100 : Math.pow(slack / spW, 2) * 500
          else cost = slack > width * 0.65 ? 8 : 0
          if (dp[i]! + cost < dp[j + 1]!) { dp[j + 1] = dp[i]! + cost; prev[j + 1] = i }
        }
      }
      const lines: [number, number][] = []
      let cur = n
      while (cur > 0) {
        const start = prev[cur]! < 0 ? cur - 1 : prev[cur]!
        lines.push([start, cur])
        cur = start
      }
      lines.reverse()
      const frag = document.createDocumentFragment()
      lines.forEach(([a, b], idx) => {
        const span = document.createElement("span")
        span.className = "bs-justified-line"
        const slice = words.slice(a, b)
        span.textContent = slice.join(" ")
        const gaps = slice.length - 1
        if (idx < lines.length - 1 && gaps > 0) {
          let sum = 0
          for (let k = a; k < b; k++) sum += wWidths[k]!
          const extra = (width - (sum + gaps * spW)) / gaps
          if (extra > -spW * 0.25 && extra < spW * 2.2) span.style.wordSpacing = `${extra.toFixed(2)}px`
        }
        frag.appendChild(span)
      })
      el.replaceChildren(frag)
    }

    compose()
    void document.fonts.ready.then(compose)
    const ro = new ResizeObserver(compose)
    ro.observe(el)
    return () => { ro.disconnect(); el.textContent = text }
  }, [text])

  return <Tag ref={ref} className={className}>{text}</Tag>
}