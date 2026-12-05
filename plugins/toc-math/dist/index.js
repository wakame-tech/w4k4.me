// Plain ESM on purpose: Quartz loads a plugin's `dist/` directly when it is
// present, so this plugin needs no build step. Edit this file, not a src/ copy.
//
// table-of-contents (order 50) stores each heading as plain text, which drops
// the `$` around inline math and leaves raw TeX such as `\mathbb{Q}[x]` in the
// TOC. Run after it and mark the math in those entries with U+2061 (invisible)
// on both sides; the script below typesets the marked parts with KaTeX. Without
// the script the entry reads as before. Slugs are left alone, so anchors keep
// matching the heading ids.

// KaTeX's HTML output needs the stylesheet the latex plugin already loads, so
// use the same version.
const KATEX_URL = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.mjs"
const MARK = "⁡"

// mdast-util-to-string, plus the marked variant for inlineMath.
const toText = (node, mark) => {
  if (mark && node.type === "inlineMath") return MARK + node.value + MARK
  if (typeof node.value === "string") return node.value
  if (typeof node.alt === "string") return node.alt
  return (node.children ?? []).map((child) => toText(child, mark)).join("")
}

const collectHeadings = (node, out) => {
  if (node.type === "heading") out.push(node)
  else for (const child of node.children ?? []) collectHeadings(child, out)
  return out
}

const script = `
const MARK = "\\u2061"
let katexImport
async function typesetToc() {
  const links = [...document.querySelectorAll(".toc a[data-for]")].filter(
    (a) => !a.dataset.tocMath && a.textContent.includes(MARK),
  )
  if (links.length === 0) return
  let katex
  try {
    katex = (await (katexImport ||= import(${JSON.stringify(KATEX_URL)}))).default
  } catch (error) {
    console.error("Failed to load KaTeX for the table of contents", error)
    return
  }
  for (const a of links) {
    a.dataset.tocMath = "done"
    const parts = a.textContent.split(MARK)
    a.replaceChildren(
      ...parts.map((part, i) => {
        if (i % 2 === 0) return document.createTextNode(part)
        const span = document.createElement("span")
        try {
          katex.render(part, span, { throwOnError: false, output: "html" })
        } catch {
          span.textContent = part
        }
        return span
      }),
    )
  }
}
document.addEventListener("nav", typesetToc)
`

export const TocMath = () => ({
  name: "TocMath",
  markdownPlugins() {
    return [
      () => (tree, file) => {
        const toc = file.data.toc
        if (!Array.isArray(toc) || toc.length === 0) return
        const marked = new Map()
        for (const heading of collectHeadings(tree, [])) {
          const withMarks = toText(heading, true)
          if (withMarks.includes(MARK)) marked.set(toText(heading, false), withMarks)
        }
        if (marked.size === 0) return
        file.data.toc = toc.map((entry) =>
          marked.has(entry.text) ? { ...entry, text: marked.get(entry.text) } : entry,
        )
      },
    ]
  },
  externalResources() {
    return {
      js: [{ script, loadTime: "afterDOMReady", contentType: "inline", moduleType: "module" }],
    }
  },
})
TocMath.quartzCategory = "transformer"

export default TocMath
