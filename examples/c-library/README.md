# Call a C library

A small program that calls C code, and that the C code calls back. The C side is one file, `stats.c`.

```sh
cd examples/c-library
blood test
blood run
```

It prints `mean 5.0, with 1 of 3 above it`.

| File | What it shows |
|---|---|
| `package.blood` | `symbols` lists the C functions the program may call, and `c_sources` compiles `stats.c` into it |
| `main.blood` | An `extern service` that declares them, a slice passed as a pointer and a length, and a callback with its own context |
| `stats.c` | The two C functions |

**To use an installed library,** list its functions in `symbols` and write `libs` instead of `c_sources`, such as `libs: ["z"]` for zlib. If the linker can't find the library, add its folder with `ld_flags`, such as `["-L/opt/homebrew/lib"]`.

`blood guide ffi` covers the rest: strings, `errno`, functions that C can call by name, and building a library for C.
