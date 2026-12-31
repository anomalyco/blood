# xz

Pure-Blood, zero-`unsafe` XZ stream codec with no capabilities and no FFI.

## Decoder

```blood
let bytes: Vec<u8> = xz.decompress(input, max_out)?
```

- `decompress(input: [u8], max_out: u64) -> Vec<u8> fails { Error }` — one-shot decode; `max_out` is a hard cap on decoded bytes appended (`0` admits only empty output). Default caps: `DEFAULT_MAX_OUT = 64 MiB`, `DEFAULT_MAX_DICT = 64 MiB`, `DEFAULT_MAX_BLOCKS = 65_536`.
- `decompress_with(input, options: Options) -> Vec<u8> fails { Error }` — explicit `max_out`, `max_dict`, `max_blocks`.
- `decompress_into(input, options: Options, mut out: Vec<u8>) -> u64 fails { Error }` — appends to `out` and returns bytes appended; `max_out` bounds only the new bytes, and `out` is restored to its prior length on error.
- `Options.default()` — default limits above.

Decoding is in-memory and bounded: memory is proportional to decoded output plus a fixed LZMA probability model, and no allocation is made from declared sizes. History for LZMA matches lives in the output buffer, so `max_dict` is a policy cap on the filter's declared LZMA2 dictionary size; `xz -9` (64 MiB dictionary) fits the default.

### Supported XZ subset

- Stream header/footer magic, flags, header CRC32, footer CRC32, Backward Size, index CRC32, and footer/header stream-flag agreement.
- Single or concatenated XZ streams with optional four-byte-aligned zero stream padding between/after streams; trailing garbage and misaligned padding fail `TrailingData`.
- Multi-block streams and multi-record indexes: block header CRC32, optional compressed/uncompressed sizes, zero padding, index record validation `unpadded_size = header + compressed + check`, LZMA2 filter `0x21` with property validation (dictionary property 0..40, `lc + lp <= 4`, `pb <= 4`), and block bounds.
- LZMA2 stored chunks (`0x01` dictionary reset, `0x02` continuation) and LZMA compressed chunks (all reset modes 0..3, new/continued state, probabilities, and dictionary history, multiple chunks per block), with distance/dictionary/output bounds and strict range-coder completion.
- Integrity checks: `None` (0), `CRC32` (1), `CRC64` (4, CRC-64/XZ), and `SHA-256` (10).

Refused explicitly with named `Error` variants: unknown check IDs (`UnsupportedCheck`), filter chains with anything other than one LZMA2 filter such as Delta or BCJ (`UnsupportedFilter`), dictionary caps (`DictionaryTooLarge`), output caps (`OutputTooLarge`), block caps (`TooManyBlocks`), declared/actual size mismatches (`SizeMismatch`), index/footer agreement (`IndexMismatch`, `FooterMismatch`), header/block/index/footer CRCs, block/buffer truncation (`Truncated`), malformed framing/VLIs (`Malformed`), corrupt LZMA2 streams (`Corrupt`), integrity mismatches (`ChecksumMismatch`), bad magic (`BadMagic`, `BadFooterMagic`), and trailing bytes/padding (`TrailingData`).

Not supported: streaming decode (input must be in memory), building filter chains (Delta/BCJ), XZ streams larger than the caller's limits, or LZMA1 (`.lzma`) containers.

## Encoder

```blood
let archive: Vec<u8> = xz.compress(input)
let archive_crc32: Vec<u8> = xz.compress_with(input, xz.EncodeOptions { check: xz.Check.Crc32 })
```

`compress` / `compress_with(input, options: EncodeOptions)` emit valid XZ streams with real LZMA2 compression and stored fallback. All four checks are available via `EncodeOptions.check` (default `CRC64`), in a single block with index, footer, and block padding. They use XZ Utils 5.8.4 preset 0 (256 KiB dictionary, HC3 match finder, fast mode, nice length 128, `lc=3, lp=0, pb=2`), matching the previous 256 KiB dictionary window and speed tier. `LzmaOptions {}` itself defaults to preset 6 (8 MiB dictionary, BT4 match finder, normal mode, nice length 64) for raw encoding calls.

```blood
let opts: xz.LzmaOptions = xz.preset(6u64)?
let fast: xz.LzmaOptions = xz.preset(3u64, .Extreme)?
let raw: Vec<u8> = xz.encode_lzma2_raw(input, opts)?
let raw1: Vec<u8> = xz.encode_lzma1_raw(input, opts)?
let alone: Vec<u8> = xz.encode_lzma_alone(input, opts)?
```

- `preset(level: u64, mode: PresetMode = .Normal)` returns the XZ Utils 5.8.4 preset table for levels `0..9`; `PresetMode.Extreme` selects the `0e..9e` variants. `LzmaOptions` defaults to preset 6 and fields are `dict_size` (4 KiB..1.5 GiB), `lc`/`lp`/`pb` (`0..4`, `lc + lp <= 4`), `nice_len` (`2..273`), `depth: Option<u32>` (`.None` selects the automatic XZ Utils depth for `match_finder` and `nice_len`; `.Some(1..=4294967295)` sets an explicit depth), `mode: LzmaMode` (`Fast`/`Normal`), and `match_finder: MatchFinder` (`Hc3`, `Hc4`, `Bt2`, `Bt3`, `Bt4`). Invalid fields and presets fail `LzmaOptions.Error` (`InvalidPreset`, `InvalidDictionary`, `InvalidLc`, `InvalidLp`, `InvalidPb`, `InvalidLcLpSum`, `InvalidNiceLen`, `InvalidDepth`; `.Some(0)` is invalid); `LzmaOptions.validate` checks the ranges.
- `encode_lzma2_raw`, `encode_lzma1_raw` (with end-of-payload marker), and `encode_lzma_alone` (13-byte unknown-size header plus LZMA1 end marker) accept `options: LzmaOptions = LzmaOptions {}` (preset 6 defaults); inputs above 4,294,967,295 bytes fail `LzmaOptions.Error.InputTooLarge`.
- The encoder uses adaptive LZMA2 chunks with dictionary/state/probability continuity, stored-run coalescing, and stored fallback when compression is not smaller. Inputs of 1–8 bytes and inputs above 4 GiB in `compress` emit stored chunks directly; all other inputs use the configured match finder and parser.
- Symbols are literals (normal and matched), new matches, long rep-distance matches (`rep0`..`rep3`), and short 1-byte `rep0` matches. Fast mode uses bounded greedy/lazy parsing with a one-position read-only lookahead cache; normal mode uses a bounded optimal parser. No allocations depend on untrusted size claims, and every output stream is standard XZ verified with XZ Utils `xz -t` and `xz -dc`.

## Checks and helpers

`crc64`, `crc64_from` (takes a seeded finalized CRC-64/XZ and input bytes, returns the finalized CRC-64/XZ, so `crc64(d) == crc64_from(0, d)`), `crc32`, `Check.{size,id}`, `lzma2_dict_size`, and `lzma2_dict_prop` are exported.

## Tests

`pkg/xz/xz_tests.blood` embeds real XZ Utils 5.8.4 fixtures: empty and stored streams, CRC64/CRC32/None/SHA-256, compressed LZMA2, multi-chunk state continuation over 3 MB output, 3-block indexes, non-default `lc=0, lp=2, pb=1`, malformed/truncated/limit cases, encoder compression/fallback roundtrips across chunk boundaries and checks, dictionary-continuity and rep-distance/reset-after-stored-chunk tests, and a byte truncation plus single-bit-flip sweep. `pkg/xz/preset_tests.blood` covers the preset table, option validation, dictionary rounding, and raw LZMA2/LZMA1/LZMA_Alone roundtrips across presets, match finders, contexts, dictionary sizes, and adaptive chunking. External verification also covered 70 KiB–3 MB raw/compressed/mixed streams, 46-block files, all checks, and `xz -t` / `xz -dc` on encoder output for repeated text, prose, binary runs, patterned/mixed data, chunk-boundary sizes, and random fallback.

```sh
blood check pkg/xz/
blood test pkg/xz/
blood lint pkg/xz/
```
