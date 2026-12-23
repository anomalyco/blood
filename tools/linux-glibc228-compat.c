/*
 * tools/linux-glibc228-compat.c — glibc 2.28 compatibility for Linux x86_64 and arm64 Blood compiler
 * release link only.
 *
 * The release link passes --wrap=posix_spawn_file_actions_addchdir_np (glibc 2.29+) so
 * std.sys.ProcSys.actions_dir keeps calling it directly on glibc 2.29+ and static musl (where
 * dlsym is a stub returning NULL). getdents64 now invokes syscall(SYS_getdents64) directly in
 * std/os/fd.blood, and posix_spawn_file_actions_addclosefrom_np is resolved via
 * dlsym(RTLD_DEFAULT, ...) in compiler/dev/worker.blood. There are no glibc private fields and no
 * posix_spawnp override, fork or exec path here.
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <errno.h>
#include <spawn.h>
#include <stddef.h>

#if defined(__x86_64__)
/*
 * Rosetta 2 traps with `rosetta error: bss_size overflow` when `ld.lld` emits a
 * post-RELRO `RW` `PT_LOAD` segment with `p_filesz == 0 && p_memsz > 0` at a
 * mid-page virtual address (#955), which occurs when the glibc 2.28 sysroot's
 * GCC `crtbeginS.o` places `__dso_handle` in `.data.rel.ro` and leaves `.data`
 * empty. Retaining 1 byte in `.data` keeps `p_filesz >= 1` even when a pre-fix
 * seed compiler links the release `blood` binary.
 */
__attribute__((used, retain, section(".data.__blood_rosetta")))
static unsigned char blood_rosetta_data_anchor = 1;
#endif

typedef int (*blood_addchdir_fn)(posix_spawn_file_actions_t *, const char *);

int __wrap_posix_spawn_file_actions_addchdir_np(posix_spawn_file_actions_t *actions,
                                                const char *path) {
    blood_addchdir_fn real =
        (blood_addchdir_fn)dlsym(RTLD_DEFAULT, "posix_spawn_file_actions_addchdir_np");
    if (real == NULL) return ENOSYS;
    return real(actions, path);
}
