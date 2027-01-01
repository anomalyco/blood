// Portable no-op GPU power probe for non-macOS builds; GPU Energy is Apple-only.
#include <stdint.h>
#if !defined(_WIN32)
#include <sys/resource.h>
#endif

uint64_t bench_ui_gpu_probe_open(void) { return 0u; }

int32_t bench_ui_gpu_probe_read(uint64_t handle, int64_t *energy, int32_t *unit) {
    (void)handle;
    (void)energy;
    (void)unit;
    return 1;
}

void bench_ui_gpu_probe_close(uint64_t handle) { (void)handle; }

uint64_t bench_ui_cpu_time_ns(void) {
#if defined(_WIN32)
    return 0u;
#else
    struct rusage ru;
    if (getrusage(RUSAGE_SELF, &ru) != 0) return 0u;
    uint64_t user = (uint64_t)ru.ru_utime.tv_sec * 1000000000ull + (uint64_t)ru.ru_utime.tv_usec * 1000ull;
    uint64_t sys = (uint64_t)ru.ru_stime.tv_sec * 1000000000ull + (uint64_t)ru.ru_stime.tv_usec * 1000ull;
    return user + sys;
#endif
}
