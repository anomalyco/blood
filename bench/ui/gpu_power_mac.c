// Opt-in macOS GPU power probe over IOReport's Energy Model "GPU Energy" channel.
// Compiled only on macOS via bench/ui `ffi.macos`; returns unavailable (0/error) when
// IOReport or the channel is absent instead of reporting a fabricated power reading.
#include <CoreFoundation/CoreFoundation.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>

typedef struct IOReportSubscriptionRef_s *IOReportSubscriptionRef;
extern CFDictionaryRef IOReportCopyChannelsInGroup(CFStringRef, CFStringRef, uint64_t, uint64_t, uint64_t);
extern IOReportSubscriptionRef IOReportCreateSubscription(void *, CFMutableDictionaryRef, CFMutableDictionaryRef *, uint64_t, CFTypeRef);
extern CFDictionaryRef IOReportCreateSamples(IOReportSubscriptionRef, CFMutableDictionaryRef, CFTypeRef);
extern int64_t IOReportSimpleGetIntegerValue(CFDictionaryRef, int32_t);
extern CFStringRef IOReportChannelGetChannelName(CFDictionaryRef);
extern CFStringRef IOReportChannelGetUnitLabel(CFDictionaryRef);
extern int IOReportIterate(CFDictionaryRef, int (^)(CFDictionaryRef));

typedef struct {
    CFMutableDictionaryRef channels;
    CFMutableDictionaryRef subscribed;
    IOReportSubscriptionRef subscription;
} Probe;

// Unit codes match bench/ui/gpu_power.blood: 0 nJ, 1 uJ, 2 mJ, 3 J.
static int32_t probe_unit_for(CFDictionaryRef item) {
    CFStringRef label = IOReportChannelGetUnitLabel(item);
    char buf[16];
    if (!label || !CFStringGetCString(label, buf, sizeof(buf), kCFStringEncodingUTF8)) return -1;
    if (strcmp(buf, "nJ") == 0) return 0;
    if (strcmp(buf, "uJ") == 0) return 1;
    if (strcmp(buf, "mJ") == 0) return 2;
    if (strcmp(buf, "J") == 0) return 3;
    return -1;
}

static int probe_sample(Probe *p, int64_t *out_energy, int32_t *out_unit) {
    CFDictionaryRef samples = IOReportCreateSamples(p->subscription, p->subscribed, NULL);
    if (!samples) return 1;
    __block int found = 0;
    __block int64_t energy = 0;
    __block int32_t unit = -1;
    IOReportIterate(samples, ^int(CFDictionaryRef item) {
        if (found) return 0;
        CFStringRef name = IOReportChannelGetChannelName(item);
        char buf[32];
        if (!name || !CFStringGetCString(name, buf, sizeof(buf), kCFStringEncodingUTF8)) return 0;
        if (strcmp(buf, "GPU Energy") != 0) return 0;
        int32_t unit_code = probe_unit_for(item);
        if (unit_code < 0) return 0;
        energy = IOReportSimpleGetIntegerValue(item, 0);
        unit = unit_code;
        found = 1;
        return 0;
    });
    CFRelease(samples);
    if (!found || energy < 0 || unit < 0) return 1;
    *out_energy = energy;
    *out_unit = unit;
    return 0;
}

uint64_t bench_ui_gpu_probe_open(void) {
    Probe *p = calloc(1, sizeof(*p));
    if (!p) return 0;
    CFDictionaryRef base = IOReportCopyChannelsInGroup(CFSTR("Energy Model"), NULL, 0, 0, 0);
    if (!base) { free(p); return 0; }
    p->channels = CFDictionaryCreateMutableCopy(NULL, 0, base);
    CFRelease(base);
    if (!p->channels) { free(p); return 0; }
    p->subscription = IOReportCreateSubscription(NULL, p->channels, &p->subscribed, 0, NULL);
    int64_t energy = 0;
    int32_t unit = -1;
    if (!p->subscription || !p->subscribed || probe_sample(p, &energy, &unit) != 0) {
        if (p->subscription) CFRelease(p->subscription);
        if (p->subscribed) CFRelease(p->subscribed);
        CFRelease(p->channels);
        free(p);
        return 0;
    }
    return (uint64_t)(uintptr_t)p;
}

int32_t bench_ui_gpu_probe_read(uint64_t handle, int64_t *energy, int32_t *unit) {
    Probe *p = (Probe *)(uintptr_t)handle;
    if (!p || !energy || !unit) return 1;
    return probe_sample(p, energy, unit);
}

void bench_ui_gpu_probe_close(uint64_t handle) {
    Probe *p = (Probe *)(uintptr_t)handle;
    if (!p) return;
    CFRelease(p->subscription);
    if (p->subscribed) CFRelease(p->subscribed);
    CFRelease(p->channels);
    free(p);
}

uint64_t bench_ui_cpu_time_ns(void) {
    struct rusage ru;
    if (getrusage(RUSAGE_SELF, &ru) != 0) return 0;
    uint64_t user = (uint64_t)ru.ru_utime.tv_sec * 1000000000ull + (uint64_t)ru.ru_utime.tv_usec * 1000ull;
    uint64_t sys = (uint64_t)ru.ru_stime.tv_sec * 1000000000ull + (uint64_t)ru.ru_stime.tv_usec * 1000ull;
    return user + sys;
}
