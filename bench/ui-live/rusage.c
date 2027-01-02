/* Minimal phase-boundary RUSAGE_INFO_V6 probe for bench/ui-live.
 * Sampled only at phase start and end, never per frame.
 * Returns 1 when all five outputs were populated, 0 when unsupported or on error.
 */
#if defined(__APPLE__)
#ifndef _DARWIN_C_SOURCE
#define _DARWIN_C_SOURCE
#endif
#include <libproc.h>
#include <sys/resource.h>
#include <unistd.h>
#endif

#include <stddef.h>
#include <stdint.h>
#include <string.h>

int32_t blood_ui_live_rusage_v6(
    uint64_t *out_instructions,
    uint64_t *out_phys_footprint,
    uint64_t *out_energy_nj,
    uint64_t *out_user_time,
    uint64_t *out_system_time
) {
    if (out_instructions == NULL || out_phys_footprint == NULL ||
        out_energy_nj == NULL || out_user_time == NULL ||
        out_system_time == NULL) {
        return 0;
    }
    *out_instructions = 0u;
    *out_phys_footprint = 0u;
    *out_energy_nj = 0u;
    *out_user_time = 0u;
    *out_system_time = 0u;
#if defined(__APPLE__) && defined(RUSAGE_INFO_V6)
    struct rusage_info_v6 ri;
    memset(&ri, 0, sizeof(ri));
    if (proc_pid_rusage(getpid(), RUSAGE_INFO_V6, (rusage_info_t *)&ri) != 0) {
        return 0;
    }
    *out_instructions = ri.ri_instructions;
    *out_phys_footprint = ri.ri_phys_footprint;
    *out_energy_nj = ri.ri_energy_nj;
    *out_user_time = ri.ri_user_time;
    *out_system_time = ri.ri_system_time;
    return 1;
#else
    return 0;
#endif
}
