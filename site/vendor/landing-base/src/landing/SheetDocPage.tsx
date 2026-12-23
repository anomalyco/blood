import type { ComponentType } from "react"
type Page = { title?: string; summary?: string; html?: string; path?: string }
import { highlightBloodBlocks } from "../highlight"
import { Lineage } from "../diagrams/Lineage"
import { BloodLockup, SheetFooter } from "./sheet"
import "./landing.css"

const FIGURES: Record<string, ComponentType> = {
  lineage: Lineage,
}

const SLOT = /<figure data-diagram="([a-z-]+)">[\s\S]*?<\/figure>/g

/**
 * Every docs page (/effects, /tooling, /store, /contracts, /why, ...) on the same full-page sheet as
 * / and the tool pages: the back link, the drop + BLOOD lockup on the text edge, then the title and
 * summary. Below, the page reads as one calm column of essay on that same left edge: a 64-character
 * measure, with code and figures free to run wider. No nav bar, no rail, no rules.
 */
export function SheetDocPage({ page }: { page?: Page; pathname: string }) {
  const html = page ? highlightBloodBlocks(page.html) : "<p>page not found.</p>"
  const parts: ({ html: string } | { figure: string })[] = []
  let last = 0
  for (const m of html.matchAll(SLOT)) {
    parts.push({ html: html.slice(last, m.index) }, { figure: m[1]! })
    last = m.index! + m[0].length
  }
  parts.push({ html: html.slice(last) })

  return (
    <div className="blood-sheet bs-full bs-doc">
      <main className="bs-wide-main">

        <header className="bs-doc-head">
          <BloodLockup href="/" />
          <h1>{(page?.title ?? "Blood").toLowerCase()}</h1>
          {page?.description && <p>{page.description}</p>}
        </header>

        <article className="sd-prose bs-doc-prose">
          {parts.map((part, i) => {
            if ("html" in part) {
              return part.html.trim() ? <div key={i} dangerouslySetInnerHTML={{ __html: part.html }} /> : null
            }
            const Figure = FIGURES[part.figure]
            if (!Figure) return null
            return (
              <div key={i} className="sd-figure">
                <Figure />
              </div>
            )
          })}
        </article>
      </main>

      <SheetFooter />
    </div>
  )
}