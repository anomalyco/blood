import { playSfx } from "./bloodSfx"

// The homepage's copy control without React (bloodUi.tsx, useCopy and CopyHint). changelog.test.ts
// fails when the markup, the timing or the tilts differ.
const COPIED_MS = 1380
const STAMP_TILTS = [-2.4, 1.5, -1.3, 2.2, -1.9, 1.1]

for (const button of document.querySelectorAll(".start-command")) {
  const hint = button.querySelector(".bs-copy")
  const text = Array.from(button.querySelectorAll(".start-line"), line => line.textContent).join("\n")
  let copied = 0
  let timer = 0
  const show = count => {
    copied = count
    hint.toggleAttribute("data-copied", count > 0)
    hint.toggleAttribute("data-odd", count % 2 === 1)
    hint.querySelector(".bs-copied")?.remove()
    if (!count) return
    const stamp = document.createElement("span")
    stamp.className = "bs-stamp bs-copied"
    stamp.setAttribute("role", "status")
    stamp.style.setProperty("--bs-tilt", `${STAMP_TILTS[count % STAMP_TILTS.length]}deg`)
    stamp.textContent = "COPIED"
    hint.append(stamp)
  }
  button.addEventListener("click", async () => {
    if (!navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      return
    }
    show(copied + 1)
    clearTimeout(timer)
    timer = setTimeout(show, COPIED_MS, 0)
    playSfx("copy", copied)
  })
}