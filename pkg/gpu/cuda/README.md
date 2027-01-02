# gpu.cuda

Linux CUDA Driver API host runtime and embedded-cubin (`BLDGPU01`) loader (`namespace gpu.cuda`),
backed by a minimal C11 shim (`cuda_shim.c`).

Device-only NVPTX64 intrinsics and `Ptr<T>`/`Smem<T>` live in `std.nvptx`. The parent
[`pkg/gpu`](../) package remains pure (`caps: []`, zero FFI).

## Usage

Opt in explicitly in `package.blood`:

```blood
deps: [Dep { name: "gpu.cuda", allow_ffi: true }]
ffi: Ffi { gpu: true } // only required when declaring @kernel, @device, = @ptx(...), or calling .launch()
```

Wire `provide { gpu.cuda.Sys }` at an authorized root (`main` or `test`).

## Trust boundary

`cuda_shim.c` holds process-wide driver lock/state and dispatches `dlopen`/`dlsym`-resolved
`libcuda.so.1` entry points directly on Linux (returning unavailable/error on other OSes). Native
code executes with full host process privileges; Blood does not sandbox foreign libraries. Opting in
with `allow_ffi: true` treats `cuda_shim.c` and `libcuda.so.1` as trusted native code.
