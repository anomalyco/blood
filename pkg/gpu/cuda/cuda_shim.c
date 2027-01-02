/* Minimal C11 shim for pkg/gpu/cuda (process-wide CUDA state, weak embedded-image lookup,
 * and direct CUDA Driver API function-pointer dispatch). Linked via `allow_ffi: true` as
 * trusted native code running with full host process privileges.
 */
#if defined(__linux__)
#define _POSIX_C_SOURCE 200809L
#define _GNU_SOURCE
#endif

#include <errno.h>
#include <stdatomic.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#if defined(__linux__)
#include <dlfcn.h>
#include <fcntl.h>
#include <pthread.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#endif

static _Atomic uint64_t g_blood_cuda_state = 0u;

#if defined(__linux__)
static pthread_mutex_t g_blood_cuda_lock = PTHREAD_MUTEX_INITIALIZER;

void blood_cuda_lock(void) {
    (void)pthread_mutex_lock(&g_blood_cuda_lock);
}

void blood_cuda_unlock(void) {
    (void)pthread_mutex_unlock(&g_blood_cuda_lock);
}
#else
void blood_cuda_lock(void) {}

void blood_cuda_unlock(void) {}
#endif

uint64_t blood_cuda_state_get(void) {
    return atomic_load_explicit(&g_blood_cuda_state, memory_order_acquire);
}

int32_t blood_cuda_state_cas(uint64_t expected, uint64_t desired) {
    return atomic_compare_exchange_strong_explicit(
        &g_blood_cuda_state, &expected, desired, memory_order_acq_rel, memory_order_acquire)
        ? 1 : 0;
}

#if defined(__linux__) || defined(__APPLE__)
extern const void *__blood_gpu_images_ptr(void) __attribute__((weak));
#endif

uint64_t blood_cuda_images_ptr(void) {
#if defined(__linux__) || defined(__APPLE__)
    if (__blood_gpu_images_ptr != NULL) {
        return (uint64_t)(uintptr_t)__blood_gpu_images_ptr();
    }
#endif
    return 0u;
}

uint8_t blood_cuda_load_u8(uint64_t base, uint64_t off) {
    if (base == 0u || off > UINT64_MAX - base) return 0u;
    uint8_t v = 0u;
    memcpy(&v, (const uint8_t *)(uintptr_t)(base + off), 1u);
    return v;
}

uint64_t blood_cuda_load_u64(uint64_t base, uint64_t off) {
    if (base == 0u || off > UINT64_MAX - base) return 0u;
    uint64_t v = 0u;
    memcpy(&v, (const uint8_t *)(uintptr_t)(base + off), 8u);
    return v;
}

void blood_cuda_store_u8(uint64_t base, uint64_t off, uint8_t v) {
    if (base == 0u || off > UINT64_MAX - base) return;
    memcpy((uint8_t *)(uintptr_t)(base + off), &v, 1u);
}

void blood_cuda_store_u64(uint64_t base, uint64_t off, uint64_t v) {
    if (base == 0u || off > UINT64_MAX - base) return;
    memcpy((uint8_t *)(uintptr_t)(base + off), &v, 8u);
}

void blood_cuda_copy_from_addr(uint8_t *dst, uint64_t src_addr, uint64_t n) {
    if (n == 0u || dst == NULL || src_addr == 0u) return;
    memmove(dst, (const void *)(uintptr_t)src_addr, (size_t)n);
}

uint64_t blood_cuda_cstr_len(uint64_t addr, uint64_t max_len) {
    if (addr == 0u) return 0u;
    const uint8_t *p = (const uint8_t *)(uintptr_t)addr;
    uint64_t i = 0u;
    while (i < max_len && p[i] != 0u) i++;
    return i;
}

int64_t blood_cuda_write_fd(int32_t fd, const uint8_t *buf, uint64_t n) {
#if defined(__linux__)
    if (fd < 0) return -1;
    if (n == 0u) return 0;
    if (buf == NULL) return -1;
    ssize_t r;
    do {
        r = write((int)fd, buf, (size_t)n);
    } while (r < 0 && errno == EINTR);
    return (int64_t)r;
#else
    (void)fd; (void)buf; (void)n;
    return -1;
#endif
}

int32_t blood_cuda_close_fd(int32_t fd) {
#if defined(__linux__)
    if (fd < 0) return -1;
    return (int32_t)close((int)fd);
#else
    (void)fd;
    return -1;
#endif
}

/* Copies getenv(name) into out (up to cap bytes); returns total length, or -1 if unset.
 * Callers serialize with blood_cuda_lock(). */
int64_t blood_cuda_getenv(const char *name, uint8_t *out, uint64_t cap) {
#if defined(__linux__)
    if (name == NULL) return -1;
    const char *v = getenv(name);
    if (v == NULL) return -1;
    size_t len = strlen(v);
    if (out != NULL && cap > 0u) {
        size_t copy = len < (size_t)cap ? len : (size_t)cap;
        memcpy(out, v, copy);
    }
    return (int64_t)len;
#else
    (void)name; (void)out; (void)cap;
    return -1;
#endif
}

typedef struct {
    int64_t sec;
    int64_t nsec;
} BloodCudaTimespec;

typedef struct {
    uint32_t id;
    uint32_t pad;
    uint64_t value[8];
} BloodCudaLaunchAttribute;

typedef struct {
    uint32_t gx, gy, gz;
    uint32_t bx, by, bz;
    uint32_t smem;
    uint32_t smem_pad;
    uint64_t stream;
    const BloodCudaLaunchAttribute *attrs;
    uint32_t attr_count;
    uint32_t pad;
} BloodCudaLaunchConfig;

_Static_assert(sizeof(BloodCudaLaunchAttribute) == 72u, "CUlaunchAttribute ABI size");
_Static_assert(offsetof(BloodCudaLaunchAttribute, value) == 8u, "CUlaunchAttribute.value offset");
#if UINTPTR_MAX == UINT64_MAX
_Static_assert(sizeof(BloodCudaLaunchConfig) == 56u, "CUlaunchConfig ABI size");
_Static_assert(offsetof(BloodCudaLaunchConfig, stream) == 32u, "CUlaunchConfig.hStream offset");
_Static_assert(offsetof(BloodCudaLaunchConfig, attrs) == 40u, "CUlaunchConfig.attrs offset");
_Static_assert(offsetof(BloodCudaLaunchConfig, attr_count) == 48u, "CUlaunchConfig.numAttrs offset");
#endif

uint64_t blood_cuda_dlopen(const char *path) {
#if defined(__linux__)
    if (path == NULL) return 0u;
    return (uint64_t)(uintptr_t)dlopen(path, RTLD_NOW | RTLD_LOCAL);
#else
    (void)path; return 0u;
#endif
}

uint64_t blood_cuda_dlsym(uint64_t handle, const char *name) {
#if defined(__linux__)
    if (handle == 0u || name == NULL) return 0u;
    return (uint64_t)(uintptr_t)dlsym((void *)(uintptr_t)handle, name);
#else
    (void)handle; (void)name; return 0u;
#endif
}

uint64_t blood_cuda_dlerror(void) {
#if defined(__linux__)
    return (uint64_t)(uintptr_t)dlerror();
#else
    return 0u;
#endif
}

uint64_t blood_cuda_mmap(uint64_t bytes) {
#if defined(__linux__)
    if (bytes == 0u) return 0u;
    void *p = mmap(NULL, (size_t)bytes, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    return p == MAP_FAILED ? 0u : (uint64_t)(uintptr_t)p;
#else
    (void)bytes; return 0u;
#endif
}

int32_t blood_cuda_munmap(uint64_t addr, uint64_t bytes) {
#if defined(__linux__)
    if (addr == 0u || bytes == 0u) return -1;
    return (int32_t)munmap((void *)(uintptr_t)addr, (size_t)bytes);
#else
    (void)addr; (void)bytes; return -1;
#endif
}

/* Opens a trace output file for append without following symlinks, mode 0600, close-on-exec. */
int32_t blood_cuda_open_path(const char *path) {
#if defined(__linux__)
    if (path == NULL) return -1;
    int fd;
    do {
        fd = open(path, O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC | O_NOFOLLOW, (mode_t)0600);
    } while (fd < 0 && errno == EINTR);
    return (int32_t)fd;
#else
    (void)path; return -1;
#endif
}

int32_t blood_cuda_clock_gettime(BloodCudaTimespec *out) {
#if defined(__linux__)
    struct timespec ts;
    int rc = clock_gettime(CLOCK_MONOTONIC, &ts);
    if (rc == 0 && out != NULL) {
        out->sec = (int64_t)ts.tv_sec;
        out->nsec = (int64_t)ts.tv_nsec;
    }
    return (int32_t)rc;
#else
    (void)out; return -1;
#endif
}

#define BC_FN(ret, sig, fp) ((ret (*) sig)(uintptr_t)(fp))

int32_t blood_cuda_cu_init(uint64_t fp, uint32_t flags) {
    return fp ? BC_FN(int32_t, (uint32_t), fp)(flags) : -1;
}
int32_t blood_cuda_cu_device_get(uint64_t fp, int32_t *out, int32_t ordinal) {
    return fp ? BC_FN(int32_t, (int32_t *, int32_t), fp)(out, ordinal) : -1;
}
int32_t blood_cuda_cu_device_count(uint64_t fp, int32_t *out) {
    return fp ? BC_FN(int32_t, (int32_t *), fp)(out) : -1;
}
int32_t blood_cuda_cu_device_name(uint64_t fp, uint64_t out, int32_t len, int32_t device) {
    return fp ? BC_FN(int32_t, (char *, int32_t, int32_t), fp)((char *)(uintptr_t)out, len, device) : -1;
}
int32_t blood_cuda_cu_device_uuid(uint64_t fp, uint64_t out, int32_t device) {
    return fp ? BC_FN(int32_t, (void *, int32_t), fp)((void *)(uintptr_t)out, device) : -1;
}
int32_t blood_cuda_cu_device_attr(uint64_t fp, int32_t *out, int32_t attr, int32_t device) {
    return fp ? BC_FN(int32_t, (int32_t *, int32_t, int32_t), fp)(out, attr, device) : -1;
}
int32_t blood_cuda_cu_primary_retain(uint64_t fp, uint64_t *out, int32_t device) {
    return fp ? BC_FN(int32_t, (uint64_t *, int32_t), fp)(out, device) : -1;
}
int32_t blood_cuda_cu_primary_release(uint64_t fp, int32_t device) {
    return fp ? BC_FN(int32_t, (int32_t), fp)(device) : -1;
}
int32_t blood_cuda_cu_ctx_set(uint64_t fp, uint64_t ctx) {
    return fp ? BC_FN(int32_t, (uint64_t), fp)(ctx) : -1;
}
int32_t blood_cuda_cu_ctx_sync(uint64_t fp) {
    return fp ? BC_FN(int32_t, (void), fp)() : -1;
}
int32_t blood_cuda_cu_error_name(uint64_t fp, int32_t code, uint64_t *out) {
    return fp ? BC_FN(int32_t, (int32_t, uint64_t *), fp)(code, out) : -1;
}
int32_t blood_cuda_cu_error_string(uint64_t fp, int32_t code, uint64_t *out) {
    return fp ? BC_FN(int32_t, (int32_t, uint64_t *), fp)(code, out) : -1;
}
int32_t blood_cuda_cu_mem_alloc(uint64_t fp, uint64_t *out, uint64_t bytes) {
    return fp ? BC_FN(int32_t, (uint64_t *, uint64_t), fp)(out, bytes) : -1;
}
int32_t blood_cuda_cu_mem_free(uint64_t fp, uint64_t ptr) {
    return fp ? BC_FN(int32_t, (uint64_t), fp)(ptr) : -1;
}
int32_t blood_cuda_cu_memset8(uint64_t fp, uint64_t dst, uint8_t value, uint64_t bytes) {
    return fp ? BC_FN(int32_t, (uint64_t, uint8_t, uint64_t), fp)(dst, value, bytes) : -1;
}
int32_t blood_cuda_cu_memset8_async(uint64_t fp, uint64_t dst, uint8_t value, uint64_t bytes, uint64_t stream) {
    return fp ? BC_FN(int32_t, (uint64_t, uint8_t, uint64_t, uint64_t), fp)(dst, value, bytes, stream) : -1;
}
int32_t blood_cuda_cu_memset32_async(uint64_t fp, uint64_t dst, uint32_t value, uint64_t words, uint64_t stream) {
    return fp ? BC_FN(int32_t, (uint64_t, uint32_t, uint64_t, uint64_t), fp)(dst, value, words, stream) : -1;
}
int32_t blood_cuda_cu_module_load(uint64_t fp, uint64_t *out, uint64_t image) {
    return fp ? BC_FN(int32_t, (uint64_t *, const void *), fp)(out, (const void *)(uintptr_t)image) : -1;
}
int32_t blood_cuda_cu_module_unload(uint64_t fp, uint64_t module) {
    return fp ? BC_FN(int32_t, (uint64_t), fp)(module) : -1;
}
int32_t blood_cuda_cu_module_function(uint64_t fp, uint64_t *out, uint64_t module, const char *name) {
    return fp ? BC_FN(int32_t, (uint64_t *, uint64_t, const char *), fp)(out, module, name) : -1;
}
int32_t blood_cuda_cu_func_set_attr(uint64_t fp, uint64_t func, int32_t attr, int32_t value) {
    return fp ? BC_FN(int32_t, (uint64_t, int32_t, int32_t), fp)(func, attr, value) : -1;
}
int32_t blood_cuda_cu_func_param_info(uint64_t fp, uint64_t func, uint64_t index, uint64_t *offset, uint64_t *size) {
    return fp ? BC_FN(int32_t, (uint64_t, uint64_t, uint64_t *, uint64_t *), fp)(func, index, offset, size) : -1;
}
int32_t blood_cuda_cu_func_attr(uint64_t fp, int32_t *out, int32_t attr, uint64_t func) {
    return fp ? BC_FN(int32_t, (int32_t *, int32_t, uint64_t), fp)(out, attr, func) : -1;
}
int32_t blood_cuda_cu_stream_create(uint64_t fp, uint64_t *out, uint32_t flags) {
    return fp ? BC_FN(int32_t, (uint64_t *, uint32_t), fp)(out, flags) : -1;
}
int32_t blood_cuda_cu_stream_destroy(uint64_t fp, uint64_t stream) {
    return fp ? BC_FN(int32_t, (uint64_t), fp)(stream) : -1;
}
int32_t blood_cuda_cu_stream_sync(uint64_t fp, uint64_t stream) {
    return fp ? BC_FN(int32_t, (uint64_t), fp)(stream) : -1;
}
int32_t blood_cuda_cu_stream_capturing(uint64_t fp, uint64_t stream, uint32_t *out) {
    return fp ? BC_FN(int32_t, (uint64_t, uint32_t *), fp)(stream, out) : -1;
}
int32_t blood_cuda_cu_graph_begin(uint64_t fp, uint64_t stream, uint32_t mode) {
    return fp ? BC_FN(int32_t, (uint64_t, uint32_t), fp)(stream, mode) : -1;
}
int32_t blood_cuda_cu_graph_end(uint64_t fp, uint64_t stream, uint64_t *out) {
    return fp ? BC_FN(int32_t, (uint64_t, uint64_t *), fp)(stream, out) : -1;
}
int32_t blood_cuda_cu_graph_instantiate(uint64_t fp, uint64_t *out, uint64_t graph, uint64_t flags) {
    return fp ? BC_FN(int32_t, (uint64_t *, uint64_t, uint64_t), fp)(out, graph, flags) : -1;
}
int32_t blood_cuda_cu_graph_launch(uint64_t fp, uint64_t exec, uint64_t stream) {
    return fp ? BC_FN(int32_t, (uint64_t, uint64_t), fp)(exec, stream) : -1;
}
int32_t blood_cuda_cu_graph_exec_destroy(uint64_t fp, uint64_t exec) {
    return fp ? BC_FN(int32_t, (uint64_t), fp)(exec) : -1;
}
int32_t blood_cuda_cu_graph_destroy(uint64_t fp, uint64_t graph) {
    return fp ? BC_FN(int32_t, (uint64_t), fp)(graph) : -1;
}
int32_t blood_cuda_cu_graph_nodes(uint64_t fp, uint64_t graph, uint64_t nodes, uint64_t *count) {
    return fp ? BC_FN(int32_t, (uint64_t, uint64_t, uint64_t *), fp)(graph, nodes, count) : -1;
}
int32_t blood_cuda_cu_event_create(uint64_t fp, uint64_t *out, uint32_t flags) {
    return fp ? BC_FN(int32_t, (uint64_t *, uint32_t), fp)(out, flags) : -1;
}
int32_t blood_cuda_cu_event_destroy(uint64_t fp, uint64_t event) {
    return fp ? BC_FN(int32_t, (uint64_t), fp)(event) : -1;
}
int32_t blood_cuda_cu_event_record(uint64_t fp, uint64_t event, uint64_t stream) {
    return fp ? BC_FN(int32_t, (uint64_t, uint64_t), fp)(event, stream) : -1;
}
int32_t blood_cuda_cu_event_sync(uint64_t fp, uint64_t event) {
    return fp ? BC_FN(int32_t, (uint64_t), fp)(event) : -1;
}
int32_t blood_cuda_cu_event_elapsed(uint64_t fp, float *out, uint64_t start, uint64_t end) {
    return fp ? BC_FN(int32_t, (float *, uint64_t, uint64_t), fp)(out, start, end) : -1;
}

int32_t blood_cuda_htod_u8(uint64_t fp, uint64_t dst, const void *src, uint64_t bytes) {
    if (!fp) return -1;
    if (bytes > 0u && src == NULL) return 1;
    return BC_FN(int32_t, (uint64_t, const void *, uint64_t), fp)(dst, src, bytes);
}

int32_t blood_cuda_htod_u8_async(uint64_t fp, uint64_t dst, const void *src, uint64_t bytes, uint64_t stream) {
    if (!fp) return -1;
    if (bytes > 0u && src == NULL) return 1;
    return BC_FN(int32_t, (uint64_t, const void *, uint64_t, uint64_t), fp)(dst, src, bytes, stream);
}

int32_t blood_cuda_dtoh_u8(uint64_t fp, void *dst, uint64_t src, uint64_t bytes) {
    if (!fp) return -1;
    if (bytes > 0u && dst == NULL) return 1;
    return BC_FN(int32_t, (void *, uint64_t, uint64_t), fp)(dst, src, bytes);
}

int32_t blood_cuda_dtoh_u8_async(uint64_t fp, void *dst, uint64_t src, uint64_t bytes, uint64_t stream) {
    if (!fp) return -1;
    if (bytes > 0u && dst == NULL) return 1;
    return BC_FN(int32_t, (void *, uint64_t, uint64_t, uint64_t), fp)(dst, src, bytes, stream);
}

int32_t blood_cuda_launch(
    uint64_t fp,
    uint64_t func,
    uint32_t gx, uint32_t gy, uint32_t gz,
    uint32_t bx, uint32_t by, uint32_t bz,
    uint32_t smem,
    uint64_t stream,
    const uint8_t *data,
    uint64_t data_len,
    const uint64_t *offsets,
    uint64_t n_args,
    const BloodCudaLaunchAttribute *attrs,
    uint32_t n_attrs,
    int32_t use_ex
) {
    if (!fp) return -1;
    if (n_args > 0u && (data == NULL || offsets == NULL)) return 1;
    if (n_attrs > 0u && attrs == NULL) return 1;
    void *stack_params[64];
    void **params = NULL;
    void **heap_params = NULL;
    if (n_args > 0u) {
        if (n_args <= 64u) {
            params = stack_params;
        } else {
            if (n_args > (uint64_t)(SIZE_MAX / sizeof(void *))) return 1;
            heap_params = (void **)malloc((size_t)n_args * sizeof(void *));
            if (heap_params == NULL) return 2;
            params = heap_params;
        }
        for (uint64_t i = 0u; i < n_args; i++) {
            if (offsets[i] > data_len) {
                free(heap_params);
                return 1;
            }
            params[i] = (void *)(uintptr_t)(data + offsets[i]);
        }
    }
    int32_t rc;
    if (use_ex) {
        BloodCudaLaunchConfig cfg;
        memset(&cfg, 0, sizeof(cfg));
        cfg.gx = gx; cfg.gy = gy; cfg.gz = gz;
        cfg.bx = bx; cfg.by = by; cfg.bz = bz;
        cfg.smem = smem;
        cfg.stream = stream;
        cfg.attrs = n_attrs > 0u ? attrs : NULL;
        cfg.attr_count = n_attrs;
        rc = BC_FN(int32_t, (const BloodCudaLaunchConfig *, uint64_t, void **, void **), fp)(
            &cfg, func, params, NULL);
    } else {
        rc = BC_FN(int32_t, (uint64_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t, uint64_t, void **, void **), fp)(
            func, gx, gy, gz, bx, by, bz, smem, stream, params, NULL);
    }
    free(heap_params);
    return rc;
}
