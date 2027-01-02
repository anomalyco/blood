// Lazy macOS GPU energy probe over IOReport's Energy Model "GPU Energy" channel.
// Compiled only for macOS via bench/ui-live `ffi.macos`; all IOReport symbols are
// resolved with dlopen/dlsym so no SDK header or direct link library is required.
#include <TargetConditionals.h>
#if defined(__APPLE__) && TARGET_OS_OSX
#include <CoreFoundation/CoreFoundation.h>
#include <dlfcn.h>
#include <pthread.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct IOReportSubscriptionRef_s *IOReportSubscriptionRef;
typedef CFDictionaryRef (*CopyChannelsInGroupFn)(CFStringRef, CFStringRef, uint64_t, uint64_t, uint64_t);
typedef IOReportSubscriptionRef (*CreateSubscriptionFn)(void *, CFMutableDictionaryRef, CFMutableDictionaryRef *, uint64_t, CFTypeRef);
typedef CFDictionaryRef (*CreateSamplesFn)(IOReportSubscriptionRef, CFMutableDictionaryRef, CFTypeRef);
typedef int64_t (*SimpleGetIntegerValueFn)(CFDictionaryRef, int32_t);
typedef CFStringRef (*ChannelGetChannelNameFn)(CFDictionaryRef);
typedef CFStringRef (*ChannelGetUnitLabelFn)(CFDictionaryRef);
typedef int (*IterateFn)(CFDictionaryRef, int (^)(CFDictionaryRef));

typedef struct {
    void *dl;
    CopyChannelsInGroupFn copy_channels;
    CreateSubscriptionFn create_subscription;
    CreateSamplesFn create_samples;
    SimpleGetIntegerValueFn simple_value;
    ChannelGetChannelNameFn channel_name;
    ChannelGetUnitLabelFn channel_unit;
    IterateFn iterate;
    CFMutableDictionaryRef channels;
    CFMutableDictionaryRef subscribed;
    IOReportSubscriptionRef subscription;
    uint64_t token;
    bool active;
} GpuProbe;

static pthread_mutex_t g_lock = PTHREAD_MUTEX_INITIALIZER;
static GpuProbe g_probe;
static uint64_t g_next_token = 0;

#define LOAD_FIELD(field, symbol) \
    do { \
        void *sym__ = dlsym(dl, symbol); \
        if (!sym__) { dlclose(dl); return false; } \
        memcpy(&p->field, &sym__, sizeof(sym__)); \
    } while (0)

static bool probe_load(GpuProbe *p) {
    if (p->dl) return true;
    void *dl = dlopen("/usr/lib/libIOReport.dylib", RTLD_LAZY | RTLD_LOCAL);
    if (!dl) return false;
    LOAD_FIELD(copy_channels, "IOReportCopyChannelsInGroup");
    LOAD_FIELD(create_subscription, "IOReportCreateSubscription");
    LOAD_FIELD(create_samples, "IOReportCreateSamples");
    LOAD_FIELD(simple_value, "IOReportSimpleGetIntegerValue");
    LOAD_FIELD(channel_name, "IOReportChannelGetChannelName");
    LOAD_FIELD(channel_unit, "IOReportChannelGetUnitLabel");
    LOAD_FIELD(iterate, "IOReportIterate");
    p->dl = dl;
    return true;
}

static int32_t probe_unit_for(CFDictionaryRef item) {
    CFStringRef label = g_probe.channel_unit(item);
    char buf[16];
    if (!label || !CFStringGetCString(label, buf, sizeof(buf), kCFStringEncodingUTF8)) return -1;
    if (strcmp(buf, "nJ") == 0) return 0;
    if (strcmp(buf, "uJ") == 0) return 1;
    if (strcmp(buf, "mJ") == 0) return 2;
    if (strcmp(buf, "J") == 0) return 3;
    return -1;
}

static int32_t probe_sample(int64_t *out_energy, int32_t *out_unit) {
    CFDictionaryRef samples = g_probe.create_samples(g_probe.subscription, g_probe.subscribed, NULL);
    if (!samples) return 1;
    __block int found = 0;
    __block int64_t energy = 0;
    __block int32_t unit = -1;
    g_probe.iterate(samples, ^int(CFDictionaryRef item) {
        if (found) return 0;
        CFStringRef name = g_probe.channel_name(item);
        char buf[32];
        if (!name || !CFStringGetCString(name, buf, sizeof(buf), kCFStringEncodingUTF8)) return 0;
        if (strcmp(buf, "GPU Energy") != 0) return 0;
        int32_t unit_code = probe_unit_for(item);
        if (unit_code < 0) return 0;
        energy = g_probe.simple_value(item, 0);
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

static void probe_release(GpuProbe *p) {
    if (p->subscription) { CFRelease(p->subscription); p->subscription = NULL; }
    if (p->subscribed) { CFRelease(p->subscribed); p->subscribed = NULL; }
    if (p->channels) { CFRelease(p->channels); p->channels = NULL; }
    p->active = false;
    p->token = 0;
}

uint64_t bench_ui_live_gpu_probe_open(void) {
    pthread_mutex_lock(&g_lock);
    if (g_probe.active || !probe_load(&g_probe)) {
        pthread_mutex_unlock(&g_lock);
        return 0u;
    }
    CFDictionaryRef base = g_probe.copy_channels(CFSTR("Energy Model"), NULL, 0, 0, 0);
    if (!base) { pthread_mutex_unlock(&g_lock); return 0u; }
    g_probe.channels = CFDictionaryCreateMutableCopy(NULL, 0, base);
    CFRelease(base);
    if (!g_probe.channels) { pthread_mutex_unlock(&g_lock); return 0u; }
    g_probe.subscription = g_probe.create_subscription(NULL, g_probe.channels, &g_probe.subscribed, 0, NULL);
    int64_t energy = 0;
    int32_t unit = -1;
    if (!g_probe.subscription || !g_probe.subscribed || probe_sample(&energy, &unit) != 0) {
        probe_release(&g_probe);
        pthread_mutex_unlock(&g_lock);
        return 0u;
    }
    g_next_token += 1u;
    if (g_next_token == 0u) g_next_token = 1u;
    g_probe.token = g_next_token;
    g_probe.active = true;
    uint64_t token = g_probe.token;
    pthread_mutex_unlock(&g_lock);
    return token;
}

int32_t bench_ui_live_gpu_probe_read(uint64_t token, int64_t *energy, int32_t *unit) {
    if (!energy || !unit) return 1;
    pthread_mutex_lock(&g_lock);
    int32_t rc = 1;
    if (g_probe.active && token != 0u && token == g_probe.token) {
        rc = probe_sample(energy, unit);
    }
    pthread_mutex_unlock(&g_lock);
    return rc;
}

void bench_ui_live_gpu_probe_close(uint64_t token) {
    pthread_mutex_lock(&g_lock);
    if (g_probe.active && token != 0u && token == g_probe.token) probe_release(&g_probe);
    pthread_mutex_unlock(&g_lock);
}

#else

#include <stdint.h>

uint64_t bench_ui_live_gpu_probe_open(void) { return 0u; }

int32_t bench_ui_live_gpu_probe_read(uint64_t token, int64_t *energy, int32_t *unit) {
    (void)token;
    (void)energy;
    (void)unit;
    return 1;
}

void bench_ui_live_gpu_probe_close(uint64_t token) { (void)token; }

#endif
