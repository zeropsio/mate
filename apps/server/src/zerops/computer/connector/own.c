// Starts a command as itself. macOS asks and answers for the app that started a program, so whatever the
// connector starts could see the screen and press in other apps once the person let the connector do
// so. What the Mate runs is started through this and has none of it: only `computer device` does.
//
// `own --asks <command>` is for a Mate that may use the person's files: macOS keeps their Documents,
// Desktop and Downloads until the person says yes, and never asks for one of its own programs, such as
// the shell. So this stays as who asks, by its own name, and the command runs under it.
#include <errno.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;
// In no header, and in libSystem since macOS 10.14: browsers start their helpers with it.
int responsibility_spawnattrs_setdisclaim(posix_spawnattr_t *attributes, int disclaim);

static int refused(const char *file, int failed) {
  fprintf(stderr, "%s: %s\n", file, strerror(failed));
  return 126;
}

// In place of this program, so the run keeps its number, its group and its pipes.
static int becomes(const char *file, char **words) {
  posix_spawnattr_t attributes;
  int failed = posix_spawnattr_init(&attributes);
  if (!failed) failed = posix_spawnattr_setflags(&attributes, POSIX_SPAWN_SETEXEC);
  if (!failed) failed = responsibility_spawnattrs_setdisclaim(&attributes, 1);
  if (!failed) failed = posix_spawn(NULL, file, NULL, &attributes, words, environ);
  return refused(file, failed);
}

// What ends the command's group reaches this too: it goes when the command has, and says how it went.
static int stands(char **words) {
  const int asked[] = {SIGTERM, SIGINT, SIGHUP, SIGQUIT};
  sigset_t set;
  sigemptyset(&set);
  for (size_t i = 0; i < sizeof asked / sizeof *asked; i++) {
    sigaddset(&set, asked[i]);
    signal(asked[i], SIG_IGN);
  }
  posix_spawnattr_t attributes;
  pid_t child;
  int failed = posix_spawnattr_init(&attributes);
  if (!failed) failed = posix_spawnattr_setsigdefault(&attributes, &set);
  if (!failed) failed = posix_spawnattr_setflags(&attributes, POSIX_SPAWN_SETSIGDEF);
  if (!failed) failed = posix_spawn(&child, words[0], NULL, &attributes, words, environ);
  if (failed) return refused(words[0], failed);
  // The pipes are the command's: one it closes is closed.
  for (int pipe = 0; pipe < 3; pipe++) close(pipe);
  int state;
  while (waitpid(child, &state, 0) < 0)
    if (errno != EINTR) return 126;
  if (!WIFSIGNALED(state)) return WEXITSTATUS(state);
  const struct rlimit none = {0, 0};
  setrlimit(RLIMIT_CORE, &none);
  signal(WTERMSIG(state), SIG_DFL);
  raise(WTERMSIG(state));
  return 128 + WTERMSIG(state);
}

int main(int count, char **words) {
  if (count > 2 && !strcmp(words[1], "--stands")) return stands(words + 2);
  if (count > 2 && !strcmp(words[1], "--asks")) {
    words[1] = "--stands";
    return becomes(words[0], words);
  }
  return count < 2 ? 64 : becomes(words[1], words + 1);
}
