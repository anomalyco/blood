// Minimal macOS destructor dylib recording exact process-wide hardware
// instruction and cycle counts via proc_pid_rusage (RUSAGE_INFO_V6 when
// available, falling back to RUSAGE_INFO_V4).
// Build: clang -dynamiclib -O2 tools/bbtool/native/ri_mac.c -o build/libbb_ri.dylib
// Usage: BB_RI_OUT=/path/to/out DYLD_INSERT_LIBRARIES=build/libbb_ri.dylib ./prog
#ifdef __APPLE__
#include <fcntl.h>
#include <libproc.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

__attribute__((destructor)) static void bb_dump_rusage_info(void) {
  const char *path = getenv("BB_RI_OUT");
  if (!path || !path[0]) return;
  char buf[160];
  int n = 0;
#ifdef RUSAGE_INFO_V6
  struct rusage_info_v6 ri6 = {0};
  if (proc_pid_rusage(getpid(), RUSAGE_INFO_V6, (rusage_info_t *)&ri6) == 0) {
    n = snprintf(buf, sizeof(buf), "%llu %llu %llu %llu %llu\n",
                 (unsigned long long)ri6.ri_instructions,
                 (unsigned long long)ri6.ri_cycles,
                 (unsigned long long)ri6.ri_user_ptime,
                 (unsigned long long)ri6.ri_pinstructions,
                 (unsigned long long)ri6.ri_pcycles);
  } else {
    struct rusage_info_v4 ri4 = {0};
    if (proc_pid_rusage(getpid(), RUSAGE_INFO_V4, (rusage_info_t *)&ri4) != 0) return;
    n = snprintf(buf, sizeof(buf), "%llu %llu\n",
                 (unsigned long long)ri4.ri_instructions,
                 (unsigned long long)ri4.ri_cycles);
  }
#else
  struct rusage_info_v4 ri = {0};
  if (proc_pid_rusage(getpid(), RUSAGE_INFO_V4, (rusage_info_t *)&ri) != 0) return;
  n = snprintf(buf, sizeof(buf), "%llu %llu\n",
               (unsigned long long)ri.ri_instructions,
               (unsigned long long)ri.ri_cycles);
#endif
  if (n <= 0 || n >= (int)sizeof(buf)) return;
  int fd = open(path, O_WRONLY | O_CREAT | O_TRUNC, 0644);
  if (fd < 0) return;
  ssize_t ignored = write(fd, buf, (size_t)n);
  (void)ignored;
  close(fd);
}
#endif
