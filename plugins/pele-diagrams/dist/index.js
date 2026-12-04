// Plain ESM on purpose: Quartz loads a plugin's `dist/` directly when it is
// present, so this plugin needs no build step. Edit this file, not a src/ copy.
//
// Renders ```mermaid blocks with Pele (https://pele.run) instead of the mermaid
// bundled in obsidian-flavored-markdown, so that plugin must run with
// `mermaid: false`. Blocks become a plain div before syntax highlighting sees
// them, and stay readable as source if the library cannot be loaded.
//
// Pele draws with CSS variables, so mapping them to the site's theme colors is
// enough to follow light/dark switches; nothing listens for themechange.

const PELE_URL = "https://cdn.jsdelivr.net/npm/pele@1.13.0/dist/esm/lazy.js"
// Pele has no typesetter of its own: `$$...$$` in labels is typeset by the
// `math` resolver below, which KaTeX backs. KaTeX is loaded only for diagrams
// that contain `$$`. The resolver returns just the <math> element (MathML),
// as Pele's docs advise, since Safari misplaces KaTeX's HTML inside SVG.
const KATEX_URL = "https://cdn.jsdelivr.net/npm/katex@0.16.47/dist/katex.mjs"

const style = `.pele-diagram {
  --pele-bg: var(--light);
  --pele-fg: var(--darkgray);
  --pele-fg-on-light: #1f1f1f;
  --pele-fg-on-dark: #ffffff;
  --pele-muted: var(--gray);
  --pele-line: var(--darkgray);
  --pele-surface: var(--highlight);
  --pele-surface-alt: var(--lightgray);
  --pele-border: var(--gray);
  --pele-accent: var(--secondary);
  --pele-font: var(--bodyFont);
  --pele-font-mono: var(--codeFont);
  margin: 1rem 0;
}
.pele-diagram:not([data-pele-state="mounted"]) {
  font-family: var(--codeFont);
  font-size: 0.85rem;
  white-space: pre;
  overflow-x: auto;
}`

const script = `
let peleImport
let katexImport
let mathProbe
// MathML Core (Chrome) ignores mathvariant on <mi>, so \\mathbb{Q} would show
// as a plain Q. Swap such letters for the Unicode math alphanumerics instead.
const VARIANTS = {
  "double-struck": [0x1d538, 0x1d552, 0x1d7d8, { C: "ℂ", H: "ℍ", N: "ℕ", P: "ℙ", Q: "ℚ", R: "ℝ", Z: "ℤ" }],
  script: [0x1d49c, 0x1d4b6, null, { B: "ℬ", E: "ℰ", F: "ℱ", H: "ℋ", I: "ℐ", L: "ℒ", M: "ℳ", R: "ℛ", e: "ℯ", g: "ℊ", o: "ℴ" }],
  fraktur: [0x1d504, 0x1d51e, null, { C: "ℭ", H: "ℌ", I: "ℑ", R: "ℜ", Z: "ℨ" }],
  bold: [0x1d400, 0x1d41a, 0x1d7ce, {}],
}
function toMathAlphanumeric(variant, text) {
  const [upper, lower, digit, holes] = VARIANTS[variant]
  return [...text].map((ch) => {
    if (holes[ch]) return holes[ch]
    if (ch >= "A" && ch <= "Z") return String.fromCodePoint(upper + ch.charCodeAt(0) - 65)
    if (ch >= "a" && ch <= "z") return String.fromCodePoint(lower + ch.charCodeAt(0) - 97)
    if (digit && ch >= "0" && ch <= "9") return String.fromCodePoint(digit + ch.charCodeAt(0) - 48)
    return ch
  }).join("")
}
function applyVariants(math) {
  for (const el of math.querySelectorAll("[mathvariant]")) {
    const variant = el.getAttribute("mathvariant")
    if (!VARIANTS[variant] || el.children.length) continue
    el.textContent = toMathAlphanumeric(variant, el.textContent)
    el.setAttribute("mathvariant", "normal")
  }
}
function mathResolver(katex) {
  return (tex, size) => {
    if (!mathProbe?.isConnected) {
      mathProbe = document.createElement("div")
      mathProbe.style.cssText =
        "position:absolute;left:-9999px;visibility:hidden;display:inline-block;white-space:nowrap"
      document.body.append(mathProbe)
    }
    try {
      mathProbe.innerHTML = katex.renderToString(tex, { displayMode: true, output: "mathml" })
    } catch {
      return null
    }
    mathProbe.style.fontSize = size + "px"
    const expression = mathProbe.querySelector("math")
    if (!expression) return null
    applyVariants(expression)
    const { width, height } = expression.getBoundingClientRect()
    return { html: expression.outerHTML, width, height }
  }
}
async function mountDiagram(element, loadPele) {
  element.dataset.peleState = "loading"
  try {
    const source = element.textContent
    const options = {}
    if (source.includes("$$")) {
      const katex = (await (katexImport ||= import(${JSON.stringify(KATEX_URL)}))).default
      options.math = mathResolver(katex)
    }
    const { mountAsync } = await loadPele()
    const mounted = await mountAsync(element, source, options)
    element.dataset.peleState = "mounted"
    window.addCleanup(() => mounted.destroy())
  } catch (error) {
    element.dataset.peleState = "failed"
    console.error("Failed to render diagram", error)
  }
}
function mountDiagrams() {
  const loadPele = () => (peleImport ||= import(${JSON.stringify(PELE_URL)}))
  for (const element of document.querySelectorAll(".pele-diagram:not([data-pele-state])")) {
    mountDiagram(element, loadPele)
  }
}
document.addEventListener("nav", mountDiagrams)
document.addEventListener("render", mountDiagrams)
`

const replaceMermaid = (node) => {
  for (const [index, child] of (node.children ?? []).entries()) {
    if (child.type === "code" && child.lang === "mermaid") {
      node.children[index] = {
        type: "peleDiagram",
        data: {
          hName: "div",
          hProperties: { className: ["pele-diagram"] },
          hChildren: [{ type: "text", value: child.value }],
        },
      }
    } else {
      replaceMermaid(child)
    }
  }
}

export const PeleDiagrams = () => ({
  name: "PeleDiagrams",
  markdownPlugins() {
    return [() => (tree) => replaceMermaid(tree)]
  },
  externalResources() {
    return {
      js: [{ script, loadTime: "afterDOMReady", contentType: "inline", moduleType: "module" }],
      css: [{ content: style, inline: true }],
    }
  },
})
PeleDiagrams.quartzCategory = "transformer"

export default PeleDiagrams
