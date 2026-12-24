# Third-Party Notices

Blood is released under the MIT License (see [LICENSE](LICENSE)). It also incorporates or derives
from the following third-party works. Each entry lists the files involved, the upstream
copyright notice, and the license that applies.

## Unicode License V3

Unicode character data and property tables used by `std/unicode.blood`, `std/unicode_tests.blood`,
`std/url/idna/data.blood`, and `pkg/regex/` are Copyright © 1991-2026 Unicode, Inc.
Licensed under the Unicode License V3; the full text is in [UNICODE-LICENSE.txt](UNICODE-LICENSE.txt)
(copied into each packaged tool release archive).

## notcurses — Apache License 2.0

The octant lookup table in `pkg/terminal/subcell.blood` is derived from notcurses' `octtrans`.

- Copyright (c) Nick Black and notcurses contributors
- Licensed under the Apache License, Version 2.0 (text below)
- Source: <https://github.com/dankamongmen/notcurses>

## Project Wycheproof — Apache License 2.0

The cryptographic test vectors in `pkg/tls/` (`aead_tests.blood`, `ecdsa_tests.blood`,
`hkdf_tests.blood`, and `rsa_tests.blood`) and `std/crypto/` (`ed25519_tests.blood`,
`x25519_tests.blood`, and `chacha20_poly1305_tests.blood`) that cite Wycheproof are taken from
Project Wycheproof.

- Copyright (c) Google LLC and Project Wycheproof contributors
- Licensed under the Apache License, Version 2.0 (text below)
- Source: <https://github.com/C2SP/wycheproof>

## Zstandard — BSD License

The 4 KiB backward-DP match planner in `std/compress/deflate/encode/dp.blood` (`plan_longest`) and
`std/compress/deflate/encode/dispatch.blood` (`deflate_planned`) is re-implemented in Blood from
Meta's Zstandard optimal parser.

- Copyright (c) Meta Platforms, Inc. and affiliates. All rights reserved.
- Licensed under the BSD License (text below), selected from upstream's dual license.
- Source: <https://github.com/facebook/zstd>

## libdeflate — MIT License

The dual-link lazy match search in `std/compress/deflate/encode/mid.blood` (`lazy_probe` and its surrounding
probe, scoring, and two-byte skip logic) is re-implemented in Blood from libdeflate's
`deflate_compress.c`.

- Copyright 2016 Eric Biggers
- Copyright 2024 Google LLC
- Licensed under the MIT License (text below)
- Source: <https://github.com/ebiggers/libdeflate>

## Ghostty — MIT License

The following tables and vectors are derived from Ghostty / `libghostty-vt` (MIT License):

- `pkg/terminal/subcell.blood`: octant lookup table (also derived from Ghostty v1.3.1).
- `pkg/terminal/host_modes_tests.blood`: Dvorak key-encoding vectors from Ghostty's encoder.
- `pkg/vt/protocol/dcs.blood`: 273-entry `XTGETTCAP` capability table matching `libghostty-vt`
  1.1.0 (270 terminfo entries from `terminfo/ghostty.zig` plus 3 synthetic entries `TN`, `Co`,
  `RGB` from `terminfo/Source.zig`).
- `pkg/vt/protocol/osc_ext.blood`: 782-entry X11 named color table and color parsing matching
  `terminal/color.zig` and `terminal/x11_color.zig`.
- `pkg/vt/kitty/unicode.blood`: 297-entry Kitty graphics protocol Unicode placeholder diacritic
  table, sourced from MIT-licensed `libghostty-vt` 1.1.0 (`terminal/kitty/graphics_unicode.zig`).

- Copyright (c) Mitchell Hashimoto and Ghostty contributors
- Licensed under the MIT License (text below)
- Source: <https://github.com/ghostty-org/ghostty>

## musl — MIT License

The wasm binary32/binary64 fma and remainder algorithms in `compiler/llvm/runtime/wasm_math.blood`
are derived from musl's `fmaf.c` and `fmod.c`.

- Copyright © 2005-2020 Rich Felker, et al.
- Licensed under the MIT License (text below)
- Source: <https://musl.libc.org/>

## FDLIBM — LicenseRef-FDLIBM

The `erf` and `erfc` piecewise rational approximation coefficients in `std/math/special.blood`
(and the `expm1` / `log2` / `log10` constants carried through `musl` in `std/math/exp.blood`)
derive from Sun Microsystems' FDLIBM (`s_erf.c`, `s_expm1.c`).

- Licensed under `LicenseRef-FDLIBM` (Sun Microsystems permissive notice below)
- Source: <https://www.netlib.org/fdlibm/>

```text
Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.

Developed at SunPro, a Sun Microsystems, Inc. business.
Permission to use, copy, modify, and distribute this software
is freely granted, provided that this notice is preserved.
```

## Brotli RFC 7932 static dictionary — MIT License

The Brotli decoder in `pkg/brotli/brotli.blood` embeds the static dictionary defined by
RFC 7932, © the Brotli Authors.

- Copyright (c) the Brotli Authors
- Licensed under the MIT License (text below)
- Source: <https://github.com/google/brotli>

## image-rs — MIT License or Apache License 2.0

The VP8 loop filters, YUV-to-RGB coefficients, and point upsampling in `pkg/image/` follow
image-rs 0.24.8; `pkg/image/fixtures/` contains synthetic test images generated for this
repository.

- Copyright (c) PistonDevelopers and image-rs contributors
- Licensed under the MIT License (text below) or the Apache License, Version 2.0 (text below)
- Source: <https://github.com/image-rs/image>

## tree-sitter-javascript — MIT License

The JavaScript external scanner in `pkg/tree_sitter/scanner.blood` is ported from
`tree-sitter-javascript`'s `src/scanner.c`.

- Copyright (c) 2014 Max Brunsfeld
- Licensed under the MIT License (text below)
- Source: <https://github.com/tree-sitter/tree-sitter-javascript>

## jsdiff — BSD 3-Clause License

The line-diff tie-breaking, diagonal-window pruning, and patch-header layout in `pkg/diff/jsdiff.blood`
follow `jsdiff` 8.0.4.

- Copyright (c) 2009-2015, Kevin Decker <kpdecker@gmail.com>
- Licensed under the BSD 3-Clause License (text below)
- Source: <https://github.com/kpdecker/jsdiff>

## OpenCode — MIT License

The text-matching fallback passes in `pkg/diff/edit_match.blood` follow OpenCode's `edit.ts`
replacement matcher.

- Copyright (c) 2025 opencode
- Licensed under the MIT License (text below)
- Source: <https://github.com/anomalyco/opencode>

## OpenTUI — MIT License

The conformance test vectors in `pkg/terminal/opentui_conformance_tests.blood` are ported from
OpenTUI.

- Copyright (c) 2025 opentui
- Licensed under the MIT License (text below)
- Source: <https://github.com/anomalyco/opentui>

## Żmij — MIT License

The shortest round-trip IEEE-754 decimal formatting algorithm and power-of-ten table layout in
`std/text/f32.blood` and `std/text/f64.blood` follow Victor Zverovich's Żmij.

- Copyright (c) 2025 Victor Zverovich
- Licensed under the MIT License (text below)
- Source: <https://github.com/vitaut/zmij>

## Dragonbox — Apache License 2.0 with LLVM Exceptions or Boost Software License 1.0

The shorter-interval check for exact powers of two and register layout conventions in
`std/text/f32.blood` and `std/text/f64.blood` follow Dragonbox.

- Copyright 2020-2025 Junekey Jeon
- Dual-licensed under the Apache License, Version 2.0 with LLVM Exceptions or the Boost Software
  License, Version 1.0. Blood uses it under the Apache License, Version 2.0 with LLVM Exceptions
  (both texts below).
- Source: <https://github.com/jk-jeon/dragonbox>

## 1BRC — Apache License 2.0

The 413 weather station names and mean temperatures in `bench/1brc/gen_1brc.c` are taken from
`gunnarmorling/1brc`'s `CreateMeasurements.java`.

- Copyright 2023 The original authors
- Licensed under the Apache License, Version 2.0 (text below)
- Source: <https://github.com/gunnarmorling/1brc>

## Zoekt — Apache License 2.0

The behavioral parity tests in `bench/zoekt/blood/parity_tests.blood` are adapted from upstream Go
tests in `sourcegraph/zoekt/index/*_test.go` using fresh synthetic data.

- Copyright 2016 Google Inc. and Zoekt contributors
- Licensed under the Apache License, Version 2.0 (text below)
- Source: <https://github.com/sourcegraph/zoekt>

## wayland-protocols — MIT License

The generated Wayland protocol client stubs in `pkg/ui/linux/third_party/`
(`xdg-shell-client-protocol.h`, `xdg-shell-protocol.c`,
`xdg-decoration-unstable-v1-client-protocol.h`, `xdg-decoration-unstable-v1-protocol.c`,
`cursor-shape-v1-client-protocol.h`, and `cursor-shape-v1-protocol.c`) are produced from
upstream `wayland-protocols` XML definitions and retain their upstream MIT headers.

- `xdg-shell`: Copyright © 2008-2013 Kristian Høgsberg; Copyright © 2013 Rafael Antognolli;
  Copyright © 2013 Jasper St. Pierre; Copyright © 2010-2013 Intel Corporation;
  Copyright © 2015-2017 Samsung Electronics Co., Ltd; Copyright © 2015-2017 Red Hat Inc.
- `xdg-decoration-unstable-v1`: Copyright © 2018 Simon Ser
- `cursor-shape-v1`: Copyright 2018 The Chromium Authors; Copyright 2023 Simon Ser
- Licensed under the MIT License (text below)
- Source: <https://gitlab.freedesktop.org/wayland/wayland-protocols>

## WHATWG HTML named character references — CC BY 4.0 / BSD 3-Clause

`pkg/html/entity/table.blood` embeds the WHATWG HTML Living Standard named character-reference
dataset (2,125 semicolon-terminated entries and the 106 semicolon-less legacy names). Copyright ©
WHATWG (Apple, Google, Mozilla, Microsoft). The dataset is licensed under CC BY 4.0, with
source-code portions under the BSD 3-Clause License.
Source: <https://html.spec.whatwg.org/entities.json>
(linked from <https://html.spec.whatwg.org/multipage/named-characters.html>); the WHATWG license is
at <https://github.com/whatwg/html/blob/main/LICENSE>.

## Pandoc templates — BSD 3-Clause License

`bpandoc` embeds or adapts template chrome and default styles from Pandoc 3.15's `data/templates`
directory (tag `3.15`, commit `b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9`):

- `apps/bpandoc/core/cli/batch2_options.blood`: exact default template outputs from the already-listed `data/templates` files (html5, latex, beamer, revealjs, slidy, dzslides, s5, slideous, typst, man, ms, rtf, docbook4, docbook5, org, tei, t2t, vimdoc, jats_archiving, jats_publishing, jats_articleauthoring, texinfo) printed by `-D`/`--print-default-template`; trivial `$body$` templates for BBCode-family and Haddock
- `apps/bpandoc/html/template.blood`: `data/templates/default.html5` and `data/templates/styles.html`
- `apps/bpandoc/citeproc.blood`: citation CSS from `data/templates/styles.citations.html`,
  included by `data/templates/styles.html` under `$if(csl-css)$` (lines 242--244)
- `apps/bpandoc/latex.blood`: `data/templates/default.latex` and its rendered partials
  `passoptions.latex`, `fonts.latex`, `font-settings.latex`, `common.latex`,
  `after-header-includes.latex`, and `hypersetup.latex`
- `apps/bpandoc/ast/beamer.blood`: standalone Beamer template chrome from
  `data/templates/default.beamer` and its rendered `*.latex` partials
- `apps/bpandoc/ast/slidy_template.blood`: standalone Slidy template chrome from
  `data/templates/default.slidy` and the base/display/syntax-highlight partials from
  `data/templates/styles.html` (BSD 3-Clause option as described above).
- `apps/bpandoc/ast/dzslides_template.blood`: standalone DZSlides template chrome and inline
  default CSS from `data/templates/default.dzslides`, plus the shared base/display/
  syntax-highlight `styles.html` partial (BSD 3-Clause option). Pandoc's `$dzslides-core$`
  resource originates in `data/dzslides/template.html`, outside `data/templates`, has no
  copyright/license header, and is **not** copied or embedded here.
- `apps/bpandoc/ast/s5_template.blood`: standalone S5 template chrome from
  `data/templates/default.s5` and the shared `styles.html` partial (BSD 3-Clause option).
  External S5 scripts/stylesheets are referenced only through URL variables and are not
  copied or embedded.
- `apps/bpandoc/ast/slideous_template.blood`: standalone Slideous template chrome from
  `data/templates/default.slideous` and the shared `styles.html` partial (BSD 3-Clause
  option). External Slideous scripts/stylesheets are referenced only through URL variables
  and are not copied or embedded.
- `apps/bpandoc/ast/revealjs_template.blood`: standalone Reveal.js template chrome from
  `data/templates/default.revealjs`, the base partial from `data/templates/styles.html`,
  and the default syntax-highlighting CSS emitted by that styles partial for highlighted code
- `apps/bpandoc/ast/chunkedhtml_template.blood`: standalone chunked HTML template chrome from
  `data/templates/default.chunkedhtml`, the base/display styles from
  `data/templates/styles.html`, and the default syntax-highlighting CSS emitted for highlighted code
- `apps/bpandoc/man.blood`: standalone template chrome from `data/templates/default.man`
- `apps/bpandoc/roff/ms.blood`: standalone template chrome from `data/templates/default.ms`
- `apps/bpandoc/rtf/writer.blood`: standalone template chrome from `data/templates/default.rtf`
- `apps/bpandoc/jats/writer_meta.blood`: JATS standalone template chrome and front-matter
  layout from `data/templates/default.jats_archiving`, `default.jats_publishing`,
  `default.jats_articleauthoring`, `article.jats_publishing`, and `affiliations.jats`
- `apps/bpandoc/outputs/texinfo.blood`: standalone template chrome from `data/templates/default.texinfo`
- `apps/bpandoc/docbook/writer.blood`: standalone template chrome from `data/templates/default.docbook4`
  and `data/templates/default.docbook5`
- `apps/bpandoc/org/writer.blood`: standalone template chrome from `data/templates/default.org`
- `apps/bpandoc/t2t/writer.blood`: standalone default template chrome from
  `data/templates/default.t2t`
- `apps/bpandoc/tei/writer.blood`: standalone TEI template chrome from
  `data/templates/default.tei` (BSD 3-Clause option as described above).
- `apps/bpandoc/typst/template.blood`: the static Typst template prefix from
  `data/templates/default.typst` and its rendered partial `data/templates/template.typst`.
  The localized abstract-title strings in that file were independently obtained from
  black-box Pandoc 3.15 CLI observations on synthetic JSON inputs, not copied from Pandoc
  source or GPL data files.
- `apps/bpandoc/vimdoc/writer.blood`: standalone Vimdoc template chrome from
  `data/templates/default.vimdoc`.
- `apps/bpandoc/context/template.blood`: standalone ConTeXt template chrome from
  `data/templates/default.context` (BSD 3-Clause option as described above).

Pinned upstream template paths at commit
`b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9`:
[`default.html5`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.html5),
[`styles.html`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/styles.html),
[`styles.citations.html`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/styles.citations.html),
[`default.latex`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.latex),
[`default.beamer`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.beamer),
[`default.revealjs`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.revealjs),
[`default.chunkedhtml`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.chunkedhtml),
[`default.slidy`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.slidy),
[`default.dzslides`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.dzslides),
[`default.s5`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.s5),
[`default.slideous`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.slideous),
[`passoptions.latex`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/passoptions.latex),
[`fonts.latex`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/fonts.latex),
[`font-settings.latex`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/font-settings.latex),
[`common.latex`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/common.latex),
[`after-header-includes.latex`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/after-header-includes.latex),
[`hypersetup.latex`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/hypersetup.latex),
[`default.man`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.man),
[`default.ms`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.ms),
[`default.rtf`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.rtf),
[`default.texinfo`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.texinfo),
[`default.context`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.context),
[`default.docbook4`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.docbook4),
[`default.docbook5`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.docbook5),
[`default.org`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.org),
[`default.tei`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.tei),
[`default.t2t`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.t2t),
[`default.typst`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.typst),
[`default.vimdoc`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.vimdoc),
[`template.typst`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/template.typst),
[`default.jats_archiving`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.jats_archiving),
[`default.jats_publishing`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.jats_publishing),
[`default.jats_articleauthoring`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/default.jats_articleauthoring),
[`article.jats_publishing`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/article.jats_publishing),
and
[`affiliations.jats`](https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/data/templates/affiliations.jats).

Pandoc's upstream `COPYRIGHT` states: "Pandoc's templates (in `data/templates`) are dual-licensed
as either GPL (v2 or higher, same as pandoc) or (at your option) the BSD 3-clause license." This
repository takes the BSD 3-Clause option for those template materials only. Pandoc's core code,
including its writers, is GPL-2.0-or-later and is not covered by this notice.

Verification of embedded JS/CSS headers for the HTML slide templates: `default.dzslides`
contains inline CSS only (part of the `data/templates` BSD-3-Clause material) and no separate
copyright header; `default.s5` and `default.slideous` embed no JavaScript or stylesheet code
and reference external S5/Slideous assets only through template URL variables. The
`$dzslides-core$` JavaScript/CSS block is not part of `data/templates`; it is sourced from
`data/dzslides/template.html` with no clear copyright/license header, so it is not copied.
DZSlides standalone output therefore omits that core block unless the user supplies it through
`-V dzslides-core=...` or metadata.

- Copyright (c) 2014--2024, John MacFarlane
- Licensed under the BSD 3-Clause License (text below)
- Source: <https://github.com/jgm/pandoc/blob/b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9/COPYRIGHT#L70-L75>

## Independently implemented bpandoc math/list helpers - provenance note (not a license grant)

The TeX math symbol tables, scanner and shared event stream in
`apps/bpandoc/shared/tex_symbols.blood`, the man and RTF math-emitter scopes in
`apps/bpandoc/man.blood` and `apps/bpandoc/rtf.blood`, and the RTF
list-item/list-definition scaffolding in `apps/bpandoc/rtf.blood` and
`apps/bpandoc/rtf/fields.blood` are independently written for `bpandoc`.
They are not part of the BSD-3-Clause Pandoc template materials listed above.

Exact references and methods:

- **LaTeX commands and math classes:** command names, argument conventions and
  operator classes follow the standard references "LaTeX2e: An unofficial
  reference manual" (latex2e-help-texinfo; distributed under the Latex2e
  License, SPDX identifier Latex2e, not LPPL) and "User's Guide for the
  amsmath Package (Version 2.1)" (American Mathematical Society and LaTeX
  Project, 2020; included in the amsmath bundle, whose README states the
  contents are under LPPL 1.3c or later). These titles are cited only as
  public convention references; no LaTeX source or manual text was copied or
  bundled.
- **Unicode scalar values and style alphabets:** Greek and Coptic, Mathematical
  Operators (U+2200..U+22FF), Combining Diacritical Marks
  (U+0300..U+036F), and Mathematical Alphanumeric Symbols
  (U+1D400..U+1D7FF) follow the Unicode Character Database and Standard charts
  (`https://www.unicode.org/Public/UCD/latest/ucd/UnicodeData.txt` and the
  Unicode code charts), under the Unicode License V3 already included in
  `UNICODE-LICENSE.txt`. No UCD files are bundled by these helpers.
- **roff/man syntax:** output syntax for `groff_man(7)` and `groff(7)`
  font escapes, `^...^`/`~...~`, `.RS`/`.RE` display blocks and groff
  `--ascii` escapes follows the groff project manual pages
  (GPL-3.0-or-later); used as syntax documentation only, with no groff source
  or manual text copied.
- **RTF syntax:** "Rich Text Format (RTF) Specification, Version 1.9.1"
  (Microsoft Corporation, March 2008) was used as the syntax reference for
  list-table, list-override, list-item and HYPERLINK fields; no RTF
  implementation source was copied. This Microsoft white paper is marked
  copyright 2008 Microsoft Corporation, all rights reserved; no text from it
  is reproduced here.
- **Black-box behavior checks:** supported/fallback math forms and exact output
  byte layouts were checked by running the local Pandoc 3.15 CLI
  (GPL-2.0-or-later) on synthetic inputs. No upstream Pandoc or texmath source,
  GPL data file or fixture text was read or copied for these replacements;
  existing `bpandoc` tests were used only as verification interfaces.

Method: the tables map independently documented command names to Unicode
scalar values; the parser is a new bounded scanner/event builder; the man/RTF
emitters and RTF list scaffolding are new writers over those events and
standard roff/RTF syntax. Before growth, the parser charges aggregate work
(TEX_MATH_MAX_WORK = 100000), event count (TEX_MATH_MAX_EVENTS = 4000), and
expanded slice bytes (TEX_MATH_MAX_EXPANDED_BYTES = 65536) in addition to the
128-level depth cap; exceeding any bound aborts the whole math parse so the
writer emits complete escaped TeX fallback with no truncation. Standalone
template chrome in `man.blood` and `rtf.blood` remains under the
BSD-3-Clause Pandoc template notice above.
This note records provenance and method transparently; it is not legal advice
or a legal-clearance opinion, and it does not alter the licenses of any
third-party specification or software mentioned.

## MIT License

The MIT License below applies to each component above marked "MIT License", with the copyright
holder and year named in that component's entry:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software
> and associated documentation files (the "Software"), to deal in the Software without
> restriction, including without limitation the rights to use, copy, modify, merge, publish,
> distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
> Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or
> substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
> BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
> NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
> DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## Apache License 2.0

The Apache License, Version 2.0 below applies to each component above marked "Apache License
2.0", with the copyright holder named in that component's entry. The text is the license's terms
and conditions as published at <https://www.apache.org/licenses/LICENSE-2.0>:

```text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS
```

## LLVM Exceptions to the Apache 2.0 License

> As an exception, if, as a result of your compiling your source code, portions
> of this Software are embedded into an Object form of such source code, you
> may redistribute such embedded portions in such Object form without complying
> with the conditions of Sections 4(a), 4(b) and 4(d) of the License.
>
> In addition, if you combine or link compiled forms of this Software with
> software that is licensed under the GPLv2 ("Combined Software") and if a
> court of competent jurisdiction determines that the patent provision (Section
> 3), the indemnity provision (Section 9) or other Section of the License
> conflicts with the conditions of the GPLv2, you may retroactively and
> prospectively choose to deem waived or otherwise exclude such Section(s) of
> the License, but only in their entirety and only with respect to the Combined
> Software.

## BSD License (Zstandard)

The BSD License below applies to the Zstandard component listed above:

```text
BSD License

For Zstandard software

Copyright (c) Meta Platforms, Inc. and affiliates. All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

 * Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

 * Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

 * Neither the name Facebook, nor Meta, nor the names of its contributors may
   be used to endorse or promote products derived from this software without
   specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## BSD 3-Clause License (jsdiff)

```text
BSD 3-Clause License

Copyright (c) 2009-2015, Kevin Decker <kpdecker@gmail.com>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## BSD 3-Clause License (Pandoc templates)

The BSD 3-Clause License below applies to the Pandoc template materials listed above:

```text
Copyright (c) 2014--2024, John MacFarlane
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

    * Redistributions of source code must retain the above copyright
      notice, this list of conditions and the following disclaimer.

    * Redistributions in binary form must reproduce the above
      copyright notice, this list of conditions and the following
      disclaimer in the documentation and/or other materials provided
      with the distribution.

    * Neither the name of John MacFarlane nor the names of other
      contributors may be used to endorse or promote products derived
      from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```
