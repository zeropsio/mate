// What macOS lets the app that started this program do.
//
// permissions                 prints one line for each: "control yes", "screen no"
// permissions control|screen  asks the person for that one first, which also puts the app in its list
#include <ApplicationServices/ApplicationServices.h>
#include <stdio.h>
#include <string.h>

int main(int argc, char **argv) {
  const char *asked = argc > 1 ? argv[1] : "";
  if (strcmp(asked, "control") == 0) {
    const void *keys[] = {kAXTrustedCheckOptionPrompt};
    const void *values[] = {kCFBooleanTrue};
    CFDictionaryRef options =
        CFDictionaryCreate(NULL, keys, values, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    AXIsProcessTrustedWithOptions(options);
    CFRelease(options);
  } else if (strcmp(asked, "screen") == 0) {
    CGRequestScreenCaptureAccess();
  }
  printf("control %s\n", AXIsProcessTrusted() ? "yes" : "no");
  printf("screen %s\n", CGPreflightScreenCaptureAccess() ? "yes" : "no");
  return 0;
}
