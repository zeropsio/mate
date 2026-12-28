// SPDX-License-Identifier: GPL-2.0-or-later
// The few SDL calls Chocolate Doom's OPL code makes, for a program with one thread.
#ifndef STUB_SDL_H
#define STUB_SDL_H

#include <stddef.h>
#include <stdint.h>

typedef uint8_t Uint8;
typedef uint16_t Uint16;
typedef uint32_t Uint32;
typedef int SDL_mutex;
typedef int SDL_cond;

#define SDL_INIT_AUDIO 0
#define AUDIO_S16SYS 0x8010

#define SDL_Init(what) 0
#define SDL_QuitSubSystem(what) ((void)0)
#define SDL_PauseAudio(on) ((void)0)
#define SDL_CreateMutex() ((SDL_mutex *)NULL)
#define SDL_DestroyMutex(mutex) ((void)0)
#define SDL_LockMutex(mutex) ((void)0)
#define SDL_UnlockMutex(mutex) ((void)0)
#define SDL_CreateCond() ((SDL_cond *)NULL)
#define SDL_DestroyCond(cond) ((void)0)
#define SDL_CondSignal(cond) ((void)0)
// What it waits for comes from the music's own clock, which moves as music is made.
#define SDL_CondWait(cond, mutex) Platform_AdvanceMusic()

void Platform_AdvanceMusic(void);

#endif
