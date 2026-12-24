// Starts a command as itself. macOS asks and answers for the app that started a program, so whatever the
// connector starts could see the screen and press in other apps once the person let the connector do
// so. What the Mate runs is started through this and has none of it: only `computer device` does.
#include <errno.h>
#include <spawn.h>
#include <stdio.h>
#include <string.h>

extern char **environ;
// In no header, and in libSystem since macOS 10.14: browsers start their helpers with it.
int responsibility_spawnattrs_setdisclaim(posix_spawnattr_t *attributes, int disclaim);

int main(int count, char **words) {
  if (count < 2) return 64;
  posix_spawnattr_t attributes;
  int failed = posix_spawnattr_init(&attributes);
  // In place of this program, so the run keeps its number, its group and its pipes.
  if (!failed) failed = posix_spawnattr_setflags(&attributes, POSIX_SPAWN_SETEXEC);
  if (!failed) failed = responsibility_spawnattrs_setdisclaim(&attributes, 1);
  if (!failed) failed = posix_spawn(NULL, words[1], NULL, &attributes, words + 1, environ);
  fprintf(stderr, "%s: %s\n", words[1], strerror(failed));
  return 126;
}
