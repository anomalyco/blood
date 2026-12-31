// The optional WaylandHost extension remains callable on other desktop hosts
// and on Linux builds without the desktop development headers.
#include <stdint.h>
#ifdef __linux__
#include "ui_linux.h"
#endif

#if !defined(UI_LINUX_HAS_SHELL) || !UI_LINUX_HAS_SHELL
void blood_linux_stage_layer(const void *request, uint64_t count) {
    (void)request; (void)count;
}
uint64_t blood_linux_layer_active(uint64_t handle) {
    (void)handle;
    return 0;
}
#ifdef __linux__
uint64_t blood_linux_set_layer(uint64_t handle, const LayerRequest *request, uint64_t count) {
#else
uint64_t blood_linux_set_layer(uint64_t handle, const void *request, uint64_t count) {
#endif
    (void)handle; (void)request; (void)count;
    return 0;
}
#endif
