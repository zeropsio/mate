// Ends everything that runs in a lent space (`host/lend.ts`), also what left its run on its own.
// `ends <marker>`: a process belongs to the space when macOS holds it and lets it reach the marker, a name
// only that space's profile allows. Kills until a look finds none, and exits 1 where some are left.
#include <errno.h>
#include <libproc.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

// In no header, and in libSystem: Apple's own tools ask the hold with it.
int sandbox_check(pid_t pid, const char *operation, int type, ...);
enum { ANY = 0, GLOBAL_NAME = 2 };

static int ours(pid_t pid, const char *marker) {
  return sandbox_check(pid, NULL, ANY) == 1 &&
         sandbox_check(pid, "mach-lookup", GLOBAL_NAME, marker) == 0;
}

int main(int count, char **words) {
  if (count != 2) return 64;
  int left = 0;
  for (int look = 0; look < 50; look++) {
    pid_t all[8192];
    int found = proc_listpids(PROC_UID_ONLY, getuid(), all, sizeof all) / (int)sizeof *all;
    left = 0;
    for (int i = 0; i < found; i++)
      if (all[i] > 0 && all[i] != getpid() && ours(all[i], words[1]) && !kill(all[i], SIGKILL)) left++;
    if (left == 0) return 0;
    usleep(50000);
  }
  fprintf(stderr, "%d still run\n", left);
  return 1;
}
