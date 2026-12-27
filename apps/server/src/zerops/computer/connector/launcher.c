// The program macOS knows as "Zerops Mate Connector": it starts the connector of one project and waits
// for it, so its questions and lists show this app's name and icon instead of `node`.
//
// macOS keeps a person's permissions for every app of this name signed with our certificate (`build.sh`),
// so a change here asks nobody again. Keep what may change in program.mjs all the same.
//
// Whatever this starts can use the person's permission. So it takes a project's id and nothing else, looks
// only in the person's own ~/.zerops-mate, and passes on no variable that could load other code.
#include <errno.h>
#include <pwd.h>
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

#define PATH_ROOM 1024
#define USAGE 64
#define NOT_STARTED 71

static int is_project(const char *id) {
  size_t length = strlen(id);
  return length > 0 && length <= 64 &&
         strspn(id, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-") == length;
}

static int join(char *to, const char *root, const char *name) {
  return snprintf(to, PATH_ROOM, "%s/%s", root, name) < PATH_ROOM;
}

static pid_t child;

static void pass_on(int received) { kill(child, received); }

int main(int argc, char **argv) {
  if (argc != 2 || !is_project(argv[1])) {
    fputs("This is Zerops Mate's program on your computer. Connect it from Mate.\n", stderr);
    return USAGE;
  }
  // The account's own home: a HOME variable could point somewhere else.
  const struct passwd *person = getpwuid(getuid());
  char root[PATH_ROOM], node[PATH_ROOM], program[PATH_ROOM];
  if (person == NULL ||
      snprintf(root, sizeof root, "%s/.zerops-mate/computer/%s", person->pw_dir, argv[1]) >= PATH_ROOM ||
      !join(node, root, "node") || !join(program, root, "program.mjs")) {
    fputs("The folder of this project's connector was not found.\n", stderr);
    return NOT_STARTED;
  }

  char home[PATH_ROOM + 8], user[PATH_ROOM], temp[PATH_ROOM] = "TMPDIR=";
  snprintf(home, sizeof home, "HOME=%s", person->pw_dir);
  snprintf(user, sizeof user, "USER=%s", person->pw_name);
  confstr(_CS_DARWIN_USER_TEMP_DIR, temp + strlen(temp), sizeof temp - strlen(temp));
  char *const environment[] = {home, user, temp, "PATH=/usr/bin:/bin:/usr/sbin:/sbin", NULL};
  // The first keeps SIGUSR1 from opening a debugger in it (`NO_DEBUGGER` in host/confine.ts).
  char *const arguments[] = {node, "--disable-sigusr1", program, "run", root, NULL};

  // Held back until there is a child to pass them to.
  const int ends[] = {SIGTERM, SIGINT, SIGHUP};
  sigset_t held, none;
  sigemptyset(&none);
  sigemptyset(&held);
  for (size_t i = 0; i < sizeof ends / sizeof *ends; i++) sigaddset(&held, ends[i]);
  sigprocmask(SIG_BLOCK, &held, NULL);
  posix_spawnattr_t attributes;
  posix_spawnattr_init(&attributes);
  posix_spawnattr_setsigmask(&attributes, &none);
  posix_spawnattr_setflags(&attributes, POSIX_SPAWN_SETSIGMASK);

  // Not exec: the permission is asked of the process launchd started, which has to stay this app.
  int refused = posix_spawn(&child, node, NULL, &attributes, arguments, environment);
  if (refused != 0) {
    fprintf(stderr, "%s did not start: %s\n", node, strerror(refused));
    return NOT_STARTED;
  }
  for (size_t i = 0; i < sizeof ends / sizeof *ends; i++) signal(ends[i], pass_on);
  sigprocmask(SIG_SETMASK, &none, NULL);

  int status = 0;
  while (waitpid(child, &status, 0) != child) {
    if (errno != EINTR) return NOT_STARTED;
  }
  return WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
}
